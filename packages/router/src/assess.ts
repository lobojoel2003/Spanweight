/**
 * Assess a whole region for one machine: evaluate every structure, road
 * restriction and advisory, and record what each edge means for routing.
 */
import {
  GENERIC_RULES,
  evaluateCrossing,
  structureFromNbi,
  worstVerdict,
  type Evaluation,
  type ResolvedMachine,
  type RuleSet,
  type Structure,
  type UnitSystem,
  type Verdict,
} from '@spanweight/clearance';
import { applyAdvisories, isAdvisoryActive, type Advisory } from './advisories.js';
import type { RegionGraph, RegionEdge, RegionStructure } from './region.js';

export interface AssessOptions {
  rules?: RuleSet;
  units?: UnitSystem;
  /** Extra advisories (the region's own published advisories always apply). */
  advisories?: readonly Advisory[];
  /** Day used to decide which advisories are in force (default: today). */
  date?: Date;
}

export type FindingKind = 'structure' | 'restriction' | 'advisory';

export interface EdgeFinding {
  kind: FindingKind;
  /** Structure id, or a synthetic id for restrictions and advisories. */
  id: string;
  /** Position along the edge, metres; null when it applies to the whole edge. */
  offsetM: number | null;
  /** The structure as evaluated (after advisories). */
  structure: Structure;
  evaluation: Evaluation;
}

/** Convert a region structure into the clearance library's structure model. */
export function toStructure(rs: RegionStructure): Structure {
  const s: Structure = rs.nbi
    ? structureFromNbi(rs.nbi)
    : { id: rs.id, kind: 'bridge', status: 'unknown' };
  s.id = rs.id;
  if (!s.name && rs.label) s.name = rs.label;
  if (rs.posting) {
    const merged = { ...(s.posting ?? {}) };
    for (const key of ['grossKg', 'singleUnitKg', 'combinationKg', 'axleKg', 'tandemKg'] as const) {
      const v = rs.posting[key];
      if (typeof v === 'number' && v > 0) merged[key] = Math.min(merged[key] ?? Infinity, v);
    }
    merged.source = rs.posting.source ?? merged.source ?? 'Posted limit';
    if (rs.posting.note) merged.note = rs.posting.note;
    s.posting = merged;
    if (s.status === 'open' || s.status === 'unknown') s.status = 'posted';
  }
  if (rs.maxWidthM && rs.maxWidthM > 0)
    s.roadwayWidthM = Math.min(s.roadwayWidthM ?? Infinity, rs.maxWidthM);
  if (rs.maxHeightM && rs.maxHeightM > 0)
    s.verticalClearanceM = Math.min(s.verticalClearanceM ?? Infinity, rs.maxHeightM);
  return s;
}

/** A road restriction (maxweight / maxwidth ... on the road itself) as a structure, if any. */
export function edgeRestriction(edge: RegionEdge, index: number): Structure | null {
  const lim = edge.lim;
  if (!lim) return null;
  const s: Structure = {
    id: `road-${index}`,
    kind: 'road',
    status: 'open',
    name: 'Road restriction',
  };
  if (lim.wt || lim.ax) {
    s.posting = { source: lim.src ?? 'Road sign (OpenStreetMap)' };
    if (lim.wt) s.posting.grossKg = lim.wt;
    if (lim.ax) s.posting.axleKg = lim.ax;
  }
  if (lim.w) s.roadwayWidthM = lim.w;
  if (lim.h) s.verticalClearanceM = lim.h;
  return s;
}

const VERDICT_CODE: Record<Verdict, number> = { pass: 0, caution: 1, fail: 2 };
const CODE_VERDICT: Verdict[] = ['pass', 'caution', 'fail'];

export class NetworkAssessment {
  readonly graph: RegionGraph;
  readonly machine: ResolvedMachine;
  readonly rules: RuleSet;
  /** Every structure's evaluation, keyed by structure id. */
  readonly structures = new Map<string, EdgeFinding>();
  /** Findings per edge, ordered along the edge (whole-edge findings first). */
  readonly edgeFindings = new Map<number, EdgeFinding[]>();
  /** Worst verdict per edge: 0 pass, 1 caution, 2 fail. */
  readonly edgeVerdict: Uint8Array;

  constructor(graph: RegionGraph, machine: ResolvedMachine, rules: RuleSet) {
    this.graph = graph;
    this.machine = machine;
    this.rules = rules;
    this.edgeVerdict = new Uint8Array(graph.edgeCount);
  }

  addFinding(edge: number, finding: EdgeFinding) {
    if (edge < 0 || edge >= this.graph.edgeCount) return;
    let list = this.edgeFindings.get(edge);
    if (!list) this.edgeFindings.set(edge, (list = []));
    list.push(finding);
    const code = VERDICT_CODE[finding.evaluation.verdict];
    if (code > (this.edgeVerdict[edge] ?? 0)) this.edgeVerdict[edge] = code;
  }

  verdictOf(edge: number): Verdict {
    return CODE_VERDICT[this.edgeVerdict[edge] ?? 0] ?? 'pass';
  }

  /** Findings met when travelling along `edge` from offset `from` to offset `to`. */
  findingsOn(edge: number, from: number, to: number): EdgeFinding[] {
    const list = this.edgeFindings.get(edge);
    if (!list) return [];
    const lo = Math.min(from, to);
    const hi = Math.max(from, to);
    const hits = list.filter(
      (f) => f.offsetM === null || (f.offsetM >= lo - 1e-6 && f.offsetM <= hi + 1e-6),
    );
    return from <= to
      ? hits.sort((x, y) => (x.offsetM ?? -1) - (y.offsetM ?? -1))
      : hits.sort((x, y) => (y.offsetM ?? Infinity) - (x.offsetM ?? Infinity));
  }

  /** Worst verdict met when travelling part (or all) of an edge. */
  traversalVerdict(edge: number, from: number, to: number): Verdict {
    const code = this.edgeVerdict[edge] ?? 0;
    if (code === 0) return 'pass';
    return worstVerdict(this.findingsOn(edge, from, to).map((f) => f.evaluation.verdict));
  }

  /** Counts of structures by verdict. */
  summary(): Record<Verdict, number> {
    const out: Record<Verdict, number> = { pass: 0, caution: 0, fail: 0 };
    for (const f of this.structures.values()) out[f.evaluation.verdict]++;
    return out;
  }
}

/** Evaluate every structure, restriction and advisory in a region for one machine. */
export function assessNetwork(
  graph: RegionGraph,
  machine: ResolvedMachine,
  options: AssessOptions = {},
): NetworkAssessment {
  const rules = options.rules ?? GENERIC_RULES;
  const evalOptions = { rules, units: options.units ?? 'imperial' };
  const date = options.date ?? new Date();
  const active = [...(graph.file.advisories ?? []), ...(options.advisories ?? [])].filter(
    (a) => isAdvisoryActive(a, date) && (!a.regionId || a.regionId === graph.file.id),
  );
  const byStructure = new Map<string, Advisory[]>();
  const byEdge = new Map<number, Advisory[]>();
  for (const a of active) {
    if (a.target.kind === 'structure') {
      const list = byStructure.get(a.target.id) ?? [];
      list.push(a);
      byStructure.set(a.target.id, list);
    } else {
      const list = byEdge.get(a.target.edge) ?? [];
      list.push(a);
      byEdge.set(a.target.edge, list);
    }
  }

  const result = new NetworkAssessment(graph, machine, rules);

  for (const rs of graph.file.structures) {
    const structure = applyAdvisories(toStructure(rs), byStructure.get(rs.id) ?? []);
    const finding: EdgeFinding = {
      kind: 'structure',
      id: rs.id,
      offsetM: rs.offset,
      structure,
      evaluation: evaluateCrossing(machine, structure, evalOptions),
    };
    result.structures.set(rs.id, finding);
    if (rs.edge >= 0) result.addFinding(rs.edge, finding);
  }

  graph.file.edges.forEach((edge, i) => {
    const restriction = edgeRestriction(edge, i);
    if (restriction) {
      result.addFinding(i, {
        kind: 'restriction',
        id: restriction.id,
        offsetM: null,
        structure: restriction,
        evaluation: evaluateCrossing(machine, restriction, evalOptions),
      });
    }
  });

  for (const [edge, advisories] of byEdge) {
    if (edge < 0 || edge >= graph.edgeCount) continue;
    const base: Structure = {
      id: `advisory-${edge}`,
      kind: 'road',
      status: 'open',
      name: graph.edgeName(edge),
    };
    const structure = applyAdvisories(base, advisories);
    result.addFinding(edge, {
      kind: 'advisory',
      id: base.id,
      offsetM: null,
      structure,
      evaluation: evaluateCrossing(machine, structure, evalOptions),
    });
  }

  return result;
}
