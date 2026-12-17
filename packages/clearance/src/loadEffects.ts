/**
 * Live-load effects on a simply supported span.
 *
 * A bridge load rating says how many times a reference vehicle (HS20 / MS18 or
 * HL-93) the span can carry. To screen a farm machine we compare the machine's
 * own load effects (maximum bending moment and end shear) on the same span with
 * the reference vehicle's. Both are computed exactly for moving point loads.
 */
import { kgToKn } from './units.js';
import type { ResolvedMachine } from './machine.js';

export interface PointLoad {
  /** Distance behind the leading load, metres. */
  positionM: number;
  forceKn: number;
}

export interface LoadEffects {
  /** Maximum bending moment, kN·m. */
  momentKnM: number;
  /** Maximum end shear (support reaction), kN. */
  shearKn: number;
}

/** Reference rating vehicles used by the National Bridge Inventory. */
export type RatingVehicle = 'HS20' | 'HL93';

interface Normalized {
  p: number[];
  f: number[];
}

function normalize(loads: readonly PointLoad[]): Normalized {
  const sorted = loads
    .filter((l) => l.forceKn > 0 && Number.isFinite(l.positionM))
    .sort((a, b) => a.positionM - b.positionM);
  const first = sorted[0]?.positionM ?? 0;
  return { p: sorted.map((l) => l.positionM - first), f: sorted.map((l) => l.forceKn) };
}

/** Breakpoints of the leading-load position s where a load enters or leaves the span. */
function breakpoints(p: number[], L: number): number[] {
  const set = new Set<number>();
  for (const pi of p) {
    set.add(pi);
    set.add(L + pi);
  }
  return [...set].sort((a, b) => a - b);
}

/** Indices of loads on the span while the leading load is strictly inside (a, b). */
function onSpan(p: number[], L: number, a: number, b: number): number[] {
  const mid = (a + b) / 2;
  const idx: number[] = [];
  for (let i = 0; i < p.length; i++) {
    const pi = p[i] ?? 0;
    if (mid >= pi && mid <= L + pi) idx.push(i);
  }
  return idx;
}

/** Bending moment under load j with the leading load at s and loads `set` on the span. */
function momentUnder(n: Normalized, L: number, set: number[], j: number, s: number): number {
  const a = s - (n.p[j] ?? 0);
  if (a <= 0 || a >= L) return 0;
  let m = 0;
  for (const i of set) {
    const x = s - (n.p[i] ?? 0);
    const fi = n.f[i] ?? 0;
    m += x <= a ? (fi * x * (L - a)) / L : (fi * a * (L - x)) / L;
  }
  return m;
}

/**
 * Absolute maximum bending moment (kN·m) produced by a train of point loads
 * crossing a simple span of length L (m). Exact: within each interval where the
 * set of loads on the span is constant, the moment under a load is a quadratic
 * in the train position, maximised where midspan bisects that load and the
 * resultant (the classical rule), or at an interval end.
 */
export function maxMomentSimpleSpan(loads: readonly PointLoad[], spanM: number): number {
  if (!(spanM > 0) || loads.length === 0) return 0;
  const n = normalize(loads);
  if (n.p.length === 0) return 0;
  const bps = breakpoints(n.p, spanM);
  let best = 0;
  for (let k = 0; k < bps.length - 1; k++) {
    const a = bps[k] ?? 0;
    const b = bps[k + 1] ?? 0;
    if (b - a < 1e-9) continue;
    const set = onSpan(n.p, spanM, a, b);
    if (set.length === 0) continue;
    let R = 0;
    let Rp = 0;
    for (const i of set) {
      R += n.f[i] ?? 0;
      Rp += (n.f[i] ?? 0) * (n.p[i] ?? 0);
    }
    const pbar = Rp / R;
    for (const j of set) {
      const sStar = (spanM + pbar + (n.p[j] ?? 0)) / 2;
      for (const s of [a, b, Math.min(b, Math.max(a, sStar))]) {
        const m = momentUnder(n, spanM, set, j, s);
        if (m > best) best = m;
      }
    }
  }
  return best;
}

/**
 * Maximum end shear (largest support reaction, kN) from a train of point loads
 * crossing a simple span. Reactions are linear in train position between
 * breakpoints, so the maximum sits at a breakpoint.
 */
export function maxShearSimpleSpan(loads: readonly PointLoad[], spanM: number): number {
  if (!(spanM > 0) || loads.length === 0) return 0;
  const n = normalize(loads);
  if (n.p.length === 0) return 0;
  const bps = breakpoints(n.p, spanM);
  let best = 0;
  for (let k = 0; k < bps.length - 1; k++) {
    const a = bps[k] ?? 0;
    const b = bps[k + 1] ?? 0;
    if (b - a < 1e-9) continue;
    const set = onSpan(n.p, spanM, a, b);
    for (const s of [a, b]) {
      let left = 0;
      let right = 0;
      for (const i of set) {
        const x = Math.min(spanM, Math.max(0, s - (n.p[i] ?? 0)));
        const fi = n.f[i] ?? 0;
        left += (fi * (spanM - x)) / spanM;
        right += (fi * x) / spanM;
      }
      best = Math.max(best, left, right);
    }
  }
  return best;
}

export function loadEffects(loads: readonly PointLoad[], spanM: number): LoadEffects {
  return {
    momentKnM: maxMomentSimpleSpan(loads, spanM),
    shearKn: maxShearSimpleSpan(loads, spanM),
  };
}

// --- Reference vehicles -----------------------------------------------------

const KIP = 4.4482216; // kN
const FT = 0.3048; // m

/** AASHTO HS20-44 truck (metric MS18): 8, 32, 32 kip at 14 ft spacing (minimum rear spacing). */
export const HS20_TRUCK: readonly PointLoad[] = [
  { positionM: 0, forceKn: 8 * KIP },
  { positionM: 14 * FT, forceKn: 32 * KIP },
  { positionM: 28 * FT, forceKn: 32 * KIP },
];
/** HS20 lane load: 0.64 kip/ft uniform plus 18 kip (moment) or 26 kip (shear). */
export const HS20_LANE = {
  uniformKnPerM: (0.64 * KIP) / FT,
  momentPointKn: 18 * KIP,
  shearPointKn: 26 * KIP,
};
/** Gross mass of the HS20 / MS18 rating truck, metric tonnes, as used for NBI ratings. */
export const HS20_TONNES = 32.4;

/** HL-93 design truck (35, 145, 145 kN at 4.3 m) and design tandem (2 × 110 kN at 1.2 m). */
export const HL93_TRUCK: readonly PointLoad[] = [
  { positionM: 0, forceKn: 35 },
  { positionM: 4.3, forceKn: 145 },
  { positionM: 8.6, forceKn: 145 },
];
export const HL93_TANDEM: readonly PointLoad[] = [
  { positionM: 0, forceKn: 110 },
  { positionM: 1.2, forceKn: 110 },
];
export const HL93_LANE_KN_PER_M = 9.3;

/**
 * Dynamic load allowance applied to concentrated (truck) loads.
 * HS20: AASHTO Standard Specifications impact I = 50 / (L + 125) ≤ 0.30, L in feet.
 * HL-93: IM = 0.33.
 */
export function dynamicAllowance(vehicle: RatingVehicle, spanM: number): number {
  if (vehicle === 'HL93') return 0.33;
  return Math.min(0.3, 50 / (spanM / FT + 125));
}

/** Load effects of the reference rating vehicle (including dynamic allowance) on a span. */
export function referenceEffects(vehicle: RatingVehicle, spanM: number): LoadEffects {
  const im = dynamicAllowance(vehicle, spanM);
  if (vehicle === 'HL93') {
    const truck = loadEffects(HL93_TRUCK, spanM);
    const tandem = loadEffects(HL93_TANDEM, spanM);
    const w = HL93_LANE_KN_PER_M;
    return {
      momentKnM: Math.max(truck.momentKnM, tandem.momentKnM) * (1 + im) + (w * spanM * spanM) / 8,
      shearKn: Math.max(truck.shearKn, tandem.shearKn) * (1 + im) + (w * spanM) / 2,
    };
  }
  const truck = loadEffects(HS20_TRUCK, spanM);
  const w = HS20_LANE.uniformKnPerM;
  const laneMoment = (w * spanM * spanM) / 8 + (HS20_LANE.momentPointKn * spanM) / 4;
  const laneShear = (w * spanM) / 2 + HS20_LANE.shearPointKn;
  return {
    momentKnM: Math.max(truck.momentKnM, laneMoment) * (1 + im),
    shearKn: Math.max(truck.shearKn, laneShear) * (1 + im),
  };
}

/** Axle loads of a resolved machine as point loads in kN. */
export function machineLoads(machine: Pick<ResolvedMachine, 'axles'>): PointLoad[] {
  return machine.axles.map((a) => ({ positionM: a.positionM, forceKn: kgToKn(a.massKg) }));
}

/**
 * Load effects of a machine on a span, with the same dynamic allowance the
 * reference vehicle's concentrated loads receive (the comparison stays like
 * for like; no credit is taken for crawl speed).
 */
export function machineEffects(
  machine: Pick<ResolvedMachine, 'axles'>,
  spanM: number,
  vehicle: RatingVehicle,
  applyDynamicAllowance = true,
): LoadEffects {
  const base = loadEffects(machineLoads(machine), spanM);
  const im = applyDynamicAllowance ? dynamicAllowance(vehicle, spanM) : 0;
  return { momentKnM: base.momentKnM * (1 + im), shearKn: base.shearKn * (1 + im) };
}
