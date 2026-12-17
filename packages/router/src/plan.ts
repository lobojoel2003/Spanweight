/**
 * Trip planning: the route that clears every structure for this machine, the
 * shortest route and why it fails, and how much load would open a better one.
 */
import {
  evaluateCrossing,
  resolveMachine,
  worstVerdict,
  loadFractionOf,
  type LoadLevel,
  type MachineProfile,
  type Payload,
  type ResolvedMachine,
  type Verdict,
} from '@spanweight/clearance';
import {
  assessNetwork,
  type AssessOptions,
  type EdgeFinding,
  type NetworkAssessment,
} from './assess.js';
import { pointAt, type LngLat } from './geo.js';
import type { RegionGraph, SnapPoint } from './region.js';
import { findRoute, type Costing, type Route } from './route.js';

export interface MachineState {
  profile: MachineProfile;
  configurationId?: string;
  load: LoadLevel;
}

export interface PlanOptions extends AssessOptions {
  /** Treat caution crossings as blocked rather than just penalised. */
  avoidCaution?: boolean;
  /** Extra seconds charged for each caution crossing (default 240). */
  cautionPenaltyS?: number;
  /** Work out load advice (default true). */
  adviseLoad?: boolean;
  /**
   * A network assessment already computed for exactly this machine state and
   * these options, to avoid evaluating every structure twice.
   */
  assessment?: NetworkAssessment;
}

export interface Crossing {
  finding: EdgeFinding;
  edge: number;
  /** Distance from the start of the route, metres. */
  atM: number;
  point: LngLat;
}

export interface RouteReport extends Route {
  verdict: Verdict;
  /** Every structure, restriction and advisory met along the route, in order. */
  crossings: Crossing[];
}

export interface LoadAdvice {
  /** Why: no clear route at the current load, or a shorter route opens at a lighter load. */
  purpose: 'any-route' | 'shortest-route';
  /** Largest load fraction (0–1) that opens the route. */
  fraction: number;
  /** Same as fraction, in the profile's payload unit (e.g. bushels), when defined. */
  payloadAmount?: number;
  payloadUnit?: Payload['unit'];
  route: RouteReport;
}

export interface TripPlan {
  machine: ResolvedMachine;
  assessment: NetworkAssessment;
  start: SnapPoint;
  end: SnapPoint;
  /** The shortest route ignoring bridges (what a car GPS would draw). */
  shortest: RouteReport | null;
  /** The best route that does not fail anywhere. */
  safe: RouteReport | null;
  /** True when the shortest route clears too. */
  shortestIsSafe: boolean;
  advice: LoadAdvice[];
}

/** Attach findings (crossings) and an overall verdict to a route. */
export function reportRoute(
  graph: RegionGraph,
  route: Route,
  assessment: NetworkAssessment,
): RouteReport {
  const crossings: Crossing[] = [];
  const seen = new Set<string>();
  let at = 0;
  for (const t of route.traversals) {
    for (const finding of assessment.findingsOn(t.edge, t.from, t.to)) {
      const key = `${finding.kind}:${finding.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const offset = finding.offsetM ?? t.from;
      crossings.push({
        finding,
        edge: t.edge,
        atM: at + Math.abs(offset - t.from),
        point: pointAt(graph.geometry[t.edge] ?? [], graph.cum[t.edge] ?? [], offset),
      });
    }
    at += Math.abs(t.to - t.from);
  }
  return {
    ...route,
    verdict: worstVerdict(crossings.map((c) => c.finding.evaluation.verdict)),
    crossings,
  };
}

function safeCosting(
  assessment: NetworkAssessment,
  maxSpeedKmh: number,
  options: PlanOptions,
): Costing {
  const penalty = options.cautionPenaltyS ?? 240;
  return {
    maxSpeedKmh,
    allowed(edge, from, to) {
      const v = assessment.traversalVerdict(edge, from, to);
      return v === 'pass' || (v === 'caution' && !options.avoidCaution);
    },
    penaltyS(edge, from, to) {
      if ((assessment.edgeVerdict[edge] ?? 0) === 0) return 0;
      return (
        assessment.findingsOn(edge, from, to).filter((f) => f.evaluation.verdict === 'caution')
          .length * penalty
      );
    },
  };
}

function roundPayload(profile: MachineProfile, fraction: number): number {
  const p = profile.payload;
  if (!p) return Math.floor(fraction * 20) / 20;
  const step = p.capacity >= 500 ? 25 : p.capacity >= 100 ? 5 : 1;
  const amount = Math.floor((fraction * p.capacity) / step) * step;
  return amount / p.capacity;
}

function advice(
  profile: MachineProfile,
  purpose: LoadAdvice['purpose'],
  fraction: number,
  route: RouteReport,
): LoadAdvice {
  const a: LoadAdvice = { purpose, fraction, route };
  if (profile.payload) {
    a.payloadAmount = Math.round(fraction * profile.payload.capacity);
    a.payloadUnit = profile.payload.unit;
  }
  return a;
}

/** Plan a trip for one machine state between two snapped points. */
export function planTrip(
  graph: RegionGraph,
  state: MachineState,
  start: SnapPoint,
  end: SnapPoint,
  options: PlanOptions = {},
): TripPlan {
  const machine = resolveMachine(state.profile, state.configurationId, state.load);
  const maxSpeedKmh = state.profile.maxSpeedKmh ?? 40;
  const assessment =
    options.assessment &&
    options.assessment.graph === graph &&
    options.assessment.machine.profileId === machine.profileId &&
    options.assessment.machine.configurationId === machine.configurationId &&
    options.assessment.machine.loadFraction === machine.loadFraction
      ? options.assessment
      : assessNetwork(graph, machine, options);

  const shortestRoute = findRoute(graph, start, end, { maxSpeedKmh });
  const shortest = shortestRoute ? reportRoute(graph, shortestRoute, assessment) : null;
  const safeRoute = findRoute(graph, start, end, safeCosting(assessment, maxSpeedKmh, options));
  const safe = safeRoute ? reportRoute(graph, safeRoute, assessment) : null;
  const shortestIsSafe = !!shortest && shortest.verdict !== 'fail' && !!safe;

  const plan: TripPlan = {
    machine,
    assessment,
    start,
    end,
    shortest,
    safe,
    shortestIsSafe,
    advice: [],
  };
  const current = loadFractionOf(state.load);
  if (options.adviseLoad === false || current <= 0) return plan;

  const evalOptions = { rules: assessment.rules, units: options.units ?? 'imperial' };

  // 1. No clear route at all: find the heaviest load that has one.
  if (!safe) {
    const routeAt = (f: number) => {
      const m = resolveMachine(state.profile, state.configurationId, f);
      const a = assessNetwork(graph, m, options);
      const r = findRoute(graph, start, end, safeCosting(a, maxSpeedKmh, options));
      return r ? reportRoute(graph, r, a) : null;
    };
    if (routeAt(0)) {
      let lo = 0;
      let hi = current;
      for (let i = 0; i < 12; i++) {
        const mid = (lo + hi) / 2;
        if (routeAt(mid)) lo = mid;
        else hi = mid;
      }
      const f = roundPayload(state.profile, lo);
      const route = routeAt(f);
      if (f > 0 && route) plan.advice.push(advice(state.profile, 'any-route', f, route));
    }
    return plan;
  }

  // 2. A clear route exists, but the shortest fails only on load: how light to take it?
  if (shortest && !shortestIsSafe && shortest.distanceM < safe.distanceM - 50) {
    const failing = shortest.crossings.filter((c) => c.finding.evaluation.verdict === 'fail');
    const loadOnly = failing.every((c) =>
      c.finding.evaluation.checks
        .filter((k) => k.verdict === 'fail')
        .every((k) => k.quantity === 'mass' || k.quantity === 'factor'),
    );
    if (failing.length && loadOnly) {
      const clearsAt = (f: number) => {
        const m = resolveMachine(state.profile, state.configurationId, f);
        return failing.every(
          (c) => evaluateCrossing(m, c.finding.structure, evalOptions).verdict !== 'fail',
        );
      };
      if (clearsAt(0)) {
        let lo = 0;
        let hi = current;
        for (let i = 0; i < 16; i++) {
          const mid = (lo + hi) / 2;
          if (clearsAt(mid)) lo = mid;
          else hi = mid;
        }
        const f = roundPayload(state.profile, lo);
        if (f > 0 && shortestRoute) {
          const m = resolveMachine(state.profile, state.configurationId, f);
          const report = reportRoute(graph, shortestRoute, assessNetwork(graph, m, options));
          if (report.verdict !== 'fail') {
            plan.advice.push(advice(state.profile, 'shortest-route', f, report));
          }
        }
      }
    }
  }
  return plan;
}
