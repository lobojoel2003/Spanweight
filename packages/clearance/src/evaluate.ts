/**
 * The clearance check: can this machine, in this configuration and at this
 * load, cross this structure?
 */
import { HS20_TONNES, machineEffects, referenceEffects } from './loadEffects.js';
import {
  axleGroups,
  resolveMachine,
  type LoadLevel,
  type MachineProfile,
  type ResolvedMachine,
} from './machine.js';
import { GENERIC_RULES, type RuleSet } from './rules.js';
import { STATUS_LABELS, type Structure } from './structure.js';
import { NBI_POSTING_EVALUATION } from './nbi.js';
import { formatLength, formatMass, tonnesToKg, type UnitSystem } from './units.js';

export type Verdict = 'pass' | 'caution' | 'fail';

export type CheckId =
  | 'status'
  | 'posted-gross'
  | 'posted-axle'
  | 'posted-tandem'
  | 'legal-gross'
  | 'legal-axle'
  | 'rating'
  | 'rating-missing'
  | 'posting-evaluation'
  | 'width'
  | 'height'
  | 'notice';

export interface Check {
  id: CheckId;
  label: string;
  verdict: Verdict;
  /** One sentence a driver can act on. */
  message: string;
  /** What `demand` and `capacity` measure: kilograms, metres, or a rating factor. */
  quantity?: 'mass' | 'length' | 'factor';
  demand?: number;
  capacity?: number;
  /** capacity ÷ demand; below 1 fails. */
  ratio?: number;
  /** Span length the governing rating comparison used, metres. */
  spanM?: number;
  source?: string;
}

export interface Evaluation {
  structureId: string;
  verdict: Verdict;
  checks: Check[];
  /** The check that decided the verdict. */
  governing?: Check;
  /** Smallest capacity ÷ demand across the load checks. */
  ratio?: number;
  summary: string;
}

export interface EvaluateOptions {
  rules?: RuleSet;
  units?: UnitSystem;
  /** Spans (m) to screen when a structure's span length is unknown. */
  screeningSpansM?: readonly number[];
}

/** Spans screened when the span length is unknown; the worst result governs. */
export const DEFAULT_SCREENING_SPANS_M: readonly number[] = [
  4, 6, 8, 10, 12, 15, 18, 21, 25, 30, 36, 45,
];

const SEVERITY: Record<Verdict, number> = { pass: 0, caution: 1, fail: 2 };

export function worstVerdict(verdicts: Iterable<Verdict>): Verdict {
  let worst: Verdict = 'pass';
  for (const v of verdicts) if (SEVERITY[v] > SEVERITY[worst]) worst = v;
  return worst;
}

function capacityCheck(
  id: CheckId,
  label: string,
  demand: number,
  capacity: number,
  quantity: 'mass' | 'length',
  message: (fails: boolean) => string,
  cautionRatio: number,
  source?: string,
): Check {
  const ratio = demand > 0 ? capacity / demand : Number.POSITIVE_INFINITY;
  const verdict: Verdict = ratio < 1 ? 'fail' : ratio < cautionRatio ? 'caution' : 'pass';
  const check: Check = {
    id,
    label,
    verdict,
    message: message(verdict === 'fail'),
    quantity,
    demand,
    capacity,
    ratio,
  };
  if (source) check.source = source;
  return check;
}

function statusCheck(structure: Structure): Check | undefined {
  const status = structure.status ?? 'unknown';
  const label = 'Status';
  switch (status) {
    case 'closed':
      return { id: 'status', label, verdict: 'fail', message: 'Closed to all traffic.' };
    case 'not-open':
      return { id: 'status', label, verdict: 'fail', message: 'Not yet open to traffic.' };
    case 'shored':
      return {
        id: 'status',
        label,
        verdict: 'caution',
        message: 'Open only because of temporary shoring; check with the county before crossing.',
      };
    case 'temporary':
      return {
        id: 'status',
        label,
        verdict: 'caution',
        message: 'Temporary structure; limits may change.',
      };
    case 'posting-recommended':
      return {
        id: 'status',
        label,
        verdict: 'caution',
        message: 'A load posting is recommended but not in force; treat it as posted.',
      };
    case 'restricted':
      return {
        id: 'status',
        label,
        verdict: 'caution',
        message: 'Restricted (speed or one vehicle at a time); read the sign before crossing.',
      };
    case 'posted':
      return {
        id: 'status',
        label,
        verdict: 'pass',
        message: STATUS_LABELS.posted + '.',
      };
    default:
      return undefined;
  }
}

function postingChecks(
  machine: ResolvedMachine,
  structure: Structure,
  rules: RuleSet,
  units: UnitSystem,
): Check[] {
  const p = structure.posting;
  const checks: Check[] = [];
  const source = p?.source ?? 'Posted limit';
  if (p) {
    const grossLimits = [p.grossKg, p.singleUnitKg, p.combinationKg].filter(
      (v): v is number => typeof v === 'number' && v > 0,
    );
    if (grossLimits.length) {
      const limit = Math.min(...grossLimits);
      checks.push(
        capacityCheck(
          'posted-gross',
          'Posted gross limit',
          machine.grossKg,
          limit,
          'mass',
          (fails) =>
            fails
              ? `Weighs ${formatMass(machine.grossKg, units)}; posted limit is ${formatMass(limit, units)}.`
              : `Posted ${formatMass(limit, units)}; machine weighs ${formatMass(machine.grossKg, units)}.`,
          rules.cautionRatio,
          source,
        ),
      );
    }
    if (p.axleKg && p.axleKg > 0) {
      const limit = p.axleKg;
      checks.push(
        capacityCheck(
          'posted-axle',
          'Posted axle limit',
          machine.maxAxleKg,
          limit,
          'mass',
          (fails) =>
            fails
              ? `Heaviest axle carries ${formatMass(machine.maxAxleKg, units)}; posted axle limit is ${formatMass(limit, units)}.`
              : `Heaviest axle ${formatMass(machine.maxAxleKg, units)} is within the ${formatMass(limit, units)} axle limit.`,
          rules.cautionRatio,
          source,
        ),
      );
    }
    if (p.tandemKg && p.tandemKg > 0) {
      const limit = p.tandemKg;
      const heaviest = Math.max(
        ...axleGroups(machine).map((g) => g.reduce((s, a) => s + a.massKg, 0)),
      );
      checks.push(
        capacityCheck(
          'posted-tandem',
          'Posted tandem limit',
          heaviest,
          limit,
          'mass',
          (fails) =>
            fails
              ? `Heaviest axle group carries ${formatMass(heaviest, units)}; posted tandem limit is ${formatMass(limit, units)}.`
              : `Heaviest axle group ${formatMass(heaviest, units)} is within the ${formatMass(limit, units)} tandem limit.`,
          rules.cautionRatio,
          source,
        ),
      );
    }
  }
  if (structure.status === 'posted' && checks.length === 0) {
    checks.push({
      id: 'posted-gross',
      label: 'Posted gross limit',
      verdict: 'caution',
      message: 'Posted for load, but the posted limit is not on file. Read the sign.',
      source: 'Bridge status',
    });
  }
  return checks;
}

function legalChecks(machine: ResolvedMachine, rules: RuleSet, units: UnitSystem): Check[] {
  const ioh = rules.implementOfHusbandry;
  if (!ioh || machine.class !== 'implement') return [];
  const checks: Check[] = [];
  const source = rules.source?.title ?? rules.name;
  if (ioh.maxGrossKg) {
    const limit = ioh.maxGrossKg;
    checks.push(
      capacityCheck(
        'legal-gross',
        'Implement gross limit on bridges',
        machine.grossKg,
        limit,
        'mass',
        (fails) =>
          fails
            ? `${rules.name}: at most ${formatMass(limit, units)} gross on a bridge; machine weighs ${formatMass(machine.grossKg, units)}.`
            : `Within the ${formatMass(limit, units)} implement gross limit.`,
        1,
        source,
      ),
    );
  }
  if (ioh.maxAxleKg) {
    const limit = ioh.maxAxleKg;
    checks.push(
      capacityCheck(
        'legal-axle',
        'Implement axle limit on bridges',
        machine.maxAxleKg,
        limit,
        'mass',
        (fails) =>
          fails
            ? `${rules.name}: at most ${formatMass(limit, units)} per axle on a bridge; heaviest axle carries ${formatMass(machine.maxAxleKg, units)}.`
            : `Every axle within the ${formatMass(limit, units)} implement axle limit.`,
        1,
        source,
      ),
    );
  }
  return checks;
}

function ratingChecks(
  machine: ResolvedMachine,
  structure: Structure,
  rules: RuleSet,
  units: UnitSystem,
  spans: readonly number[],
): Check[] {
  const r = structure.rating;
  const label = 'Load rating';
  if (r?.noLiveLoadLimit) {
    return [
      {
        id: 'rating',
        label,
        verdict: 'pass',
        message: 'Under deep fill: live load does not govern.',
        source: r.source ?? 'Load rating',
      },
    ];
  }
  const op = r?.operatingFactor;
  if (!r || op === undefined) {
    const hasPosting =
      !!structure.posting && Object.values(structure.posting).some((v) => typeof v === 'number');
    if (structure.kind === 'road' || hasPosting) return [];
    return [
      {
        id: 'rating-missing',
        label,
        verdict: rules.unknownCapacity === 'fail' ? 'fail' : 'caution',
        message: 'No load rating on file; capacity unknown.',
      },
    ];
  }
  if (op <= 0) {
    return [
      {
        id: 'rating',
        label,
        verdict: 'fail',
        message: 'Load rating on file is zero.',
        quantity: 'factor',
        demand: 1,
        capacity: 0,
        ratio: 0,
        source: r.source ?? 'Load rating',
      },
    ];
  }
  const spanList = structure.spanM ? [structure.spanM] : spans;
  let need = 0;
  let governingSpan = spanList[0] ?? 10;
  for (const L of spanList) {
    const ref = referenceEffects(r.vehicle, L);
    const dem = machineEffects(machine, L, r.vehicle, rules.dynamicAllowance);
    const required = Math.max(dem.momentKnM / ref.momentKnM, dem.shearKn / ref.shearKn);
    if (required > need) {
      need = required;
      governingSpan = L;
    }
  }
  const ratio = need > 0 ? op / need : Number.POSITIVE_INFINITY;
  const inv = r.inventoryFactor;
  const invRatio = inv !== undefined && need > 0 ? inv / need : undefined;
  let verdict: Verdict;
  if (ratio < 1) verdict = 'fail';
  else if (invRatio !== undefined && invRatio < 1) verdict = 'caution';
  else if (ratio < rules.cautionRatio) verdict = 'caution';
  else verdict = 'pass';

  const spanText = structure.spanM
    ? `this ${formatLength(governingSpan, units)} span`
    : `spans up to ${formatLength(spanList[spanList.length - 1] ?? governingSpan, units)} (span length unknown)`;
  let message: string;
  if (r.vehicle === 'HS20') {
    const demandMass = formatMass(tonnesToKg(need * HS20_TONNES), units);
    const capMass = formatMass(tonnesToKg(op * HS20_TONNES), units);
    message =
      verdict !== 'fail' && invRatio !== undefined && invRatio < 1 && inv !== undefined
        ? `Loads the span like an HS20 truck of ${demandMass}: within the ${capMass} operating rating (occasional crossings), above the ${formatMass(tonnesToKg(inv * HS20_TONNES), units)} inventory rating.`
        : `Loads ${spanText} like an HS20 truck of ${demandMass}; operating rating is ${capMass}.`;
  } else {
    message = `Needs an HL-93 rating factor of ${need.toFixed(2)} on ${spanText}; operating rating factor is ${op.toFixed(2)}.`;
  }
  return [
    {
      id: 'rating',
      label,
      verdict,
      message,
      quantity: 'factor',
      demand: need,
      capacity: op,
      ratio,
      spanM: governingSpan,
      source: [r.source, r.method].filter(Boolean).join(' · ') || 'Load rating',
    },
  ];
}

function postingEvaluationCheck(structure: Structure): Check | undefined {
  const pe = structure.postingEvaluation;
  if (pe === undefined || pe >= 5) return undefined;
  if (['posted', 'closed', 'restricted', 'not-open'].includes(structure.status ?? ''))
    return undefined;
  return {
    id: 'posting-evaluation',
    label: 'Posting evaluation',
    verdict: 'caution',
    message: `Inventory says capacity is ${NBI_POSTING_EVALUATION[pe]?.toLowerCase() ?? 'below legal loads'}, but no posting is on file.`,
    source: 'NBI item 70',
  };
}

function geometryChecks(
  machine: ResolvedMachine,
  structure: Structure,
  rules: RuleSet,
  units: UnitSystem,
): Check[] {
  const checks: Check[] = [];
  const W = structure.roadwayWidthM;
  if (W !== undefined && W > 0) {
    const spare = W - machine.widthM;
    const verdict: Verdict = spare < 0 ? 'fail' : spare < rules.widthMarginM ? 'caution' : 'pass';
    checks.push({
      id: 'width',
      label: 'Width',
      verdict,
      quantity: 'length',
      demand: machine.widthM,
      capacity: W,
      ratio: W / machine.widthM,
      message:
        verdict === 'fail'
          ? `Machine is ${formatLength(machine.widthM, units)} wide; roadway is ${formatLength(W, units)}.`
          : verdict === 'caution'
            ? `Only ${formatLength(spare, units)} to spare; roadway is ${formatLength(W, units)}.`
            : `${formatLength(spare, units)} to spare; roadway is ${formatLength(W, units)}.`,
      source: 'Roadway width',
    });
  }
  const H = structure.verticalClearanceM;
  if (H !== undefined && H > 0 && machine.heightM !== undefined) {
    const spare = H - machine.heightM;
    const verdict: Verdict = spare < 0 ? 'fail' : spare < rules.heightMarginM ? 'caution' : 'pass';
    checks.push({
      id: 'height',
      label: 'Height',
      verdict,
      quantity: 'length',
      demand: machine.heightM,
      capacity: H,
      ratio: H / machine.heightM,
      message:
        verdict === 'fail'
          ? `Machine is ${formatLength(machine.heightM, units)} tall; clearance is ${formatLength(H, units)}.`
          : `${formatLength(spare, units)} of headroom; clearance is ${formatLength(H, units)}.`,
      source: 'Vertical clearance',
    });
  }
  return checks;
}

function governingCheck(checks: Check[], verdict: Verdict): Check | undefined {
  const candidates = checks.filter((c) => c.verdict === verdict);
  if (!candidates.length) return undefined;
  return candidates.reduce((best, c) =>
    (c.ratio ?? Number.POSITIVE_INFINITY) < (best.ratio ?? Number.POSITIVE_INFINITY) ? c : best,
  );
}

/**
 * Evaluate one machine (already resolved to a configuration and load) against
 * one structure.
 */
export function evaluateCrossing(
  machine: ResolvedMachine,
  structure: Structure,
  options: EvaluateOptions = {},
): Evaluation {
  const rules = options.rules ?? GENERIC_RULES;
  const units = options.units ?? 'imperial';
  const spans = options.screeningSpansM ?? DEFAULT_SCREENING_SPANS_M;
  const checks: Check[] = [];
  const status = statusCheck(structure);
  if (status) checks.push(status);
  const closed = status?.verdict === 'fail';
  if (!closed) {
    checks.push(...postingChecks(machine, structure, rules, units));
    if (structure.kind !== 'road') checks.push(...legalChecks(machine, rules, units));
    checks.push(...ratingChecks(machine, structure, rules, units, spans));
    const pe = postingEvaluationCheck(structure);
    if (pe) checks.push(pe);
  }
  checks.push(...geometryChecks(machine, structure, rules, units));
  for (const notice of structure.notices ?? []) {
    checks.push({ id: 'notice', label: 'Notice', verdict: 'caution', message: notice });
  }

  const verdict = worstVerdict(checks.map((c) => c.verdict));
  const loadRatios = checks
    .filter((c) => c.quantity !== 'length' && c.ratio !== undefined)
    .map((c) => c.ratio as number);
  const ratio = loadRatios.length ? Math.min(...loadRatios) : undefined;
  const governing =
    governingCheck(checks, verdict) ??
    checks.reduce<Check | undefined>(
      (best, c) =>
        c.ratio !== undefined && (best?.ratio === undefined || c.ratio < best.ratio) ? c : best,
      undefined,
    );

  let summary: string;
  if (verdict !== 'pass' && governing) summary = governing.message;
  else if (ratio !== undefined && Number.isFinite(ratio))
    summary = `Clears with ${ratio.toFixed(2)}× capacity to spare.`;
  else if (checks.length) summary = 'No restriction found for this machine.';
  else summary = 'No restriction on file.';

  const evaluation: Evaluation = { structureId: structure.id, verdict, checks, summary };
  if (governing) evaluation.governing = governing;
  if (ratio !== undefined) evaluation.ratio = ratio;
  return evaluation;
}

/** Convenience: resolve a profile and evaluate it in one call. */
export function checkMachine(
  profile: MachineProfile,
  state: { configurationId?: string; load?: LoadLevel },
  structure: Structure,
  options: EvaluateOptions = {},
): Evaluation {
  return evaluateCrossing(
    resolveMachine(profile, state.configurationId, state.load),
    structure,
    options,
  );
}

/**
 * The largest load fraction (0–1) at which the machine does not fail on the
 * structure, or `null` when it fails even empty (closed, too wide...).
 */
export function maxLoadFraction(
  profile: MachineProfile,
  configurationId: string | undefined,
  structure: Structure,
  options: EvaluateOptions = {},
): number | null {
  const fails = (f: number) =>
    evaluateCrossing(resolveMachine(profile, configurationId, f), structure, options).verdict ===
    'fail';
  if (fails(0)) return null;
  if (!fails(1)) return 1;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (fails(mid)) hi = mid;
    else lo = mid;
  }
  return lo;
}
