/**
 * Turn-by-turn directions with the structures crossed on each leg.
 */
import { bearing, bearingDelta, sliceLine, type LngLat } from './geo.js';
import type { Crossing, RouteReport } from './plan.js';
import type { RegionGraph } from './region.js';

export type TurnModifier =
  | 'straight'
  | 'slight left'
  | 'slight right'
  | 'left'
  | 'right'
  | 'sharp left'
  | 'sharp right'
  | 'u-turn';

export interface Step {
  kind: 'depart' | 'turn' | 'continue' | 'arrive';
  instruction: string;
  road: string;
  modifier?: TurnModifier;
  /** Distance driven on this step, metres. */
  distanceM: number;
  /** Distance from the start of the route where the step begins, metres. */
  atM: number;
  point: LngLat;
  crossings: Crossing[];
}

const COMPASS = [
  'north',
  'northeast',
  'east',
  'southeast',
  'south',
  'southwest',
  'west',
  'northwest',
];

export function compass(deg: number): string {
  return COMPASS[Math.round(((deg % 360) + 360) / 45) % 8] ?? 'north';
}

export function turnModifier(delta: number): TurnModifier {
  const a = Math.abs(delta);
  if (a < 20) return 'straight';
  if (a > 165) return 'u-turn';
  const side = delta < 0 ? 'left' : 'right';
  if (a < 50) return `slight ${side}`;
  if (a < 125) return side;
  return `sharp ${side}`;
}

/** Build directions for a reported route. */
export function buildDirections(graph: RegionGraph, report: RouteReport): Step[] {
  const steps: Step[] = [];
  let at = 0;
  let prevEndBearing: number | null = null;
  for (const t of report.traversals) {
    const line = sliceLine(graph.geometry[t.edge] ?? [], graph.cum[t.edge] ?? [], t.from, t.to);
    const len = Math.abs(t.to - t.from);
    const road = graph.edgeName(t.edge);
    if (line.length < 2 || len < 0.5) {
      at += len;
      continue;
    }
    const startBearing = bearing(line[0] as LngLat, line[1] as LngLat);
    const endBearing = bearing(line[line.length - 2] as LngLat, line[line.length - 1] as LngLat);
    const current = steps[steps.length - 1];
    if (!current) {
      steps.push({
        kind: 'depart',
        instruction: `Head ${compass(startBearing)} on ${road}`,
        road,
        distanceM: len,
        atM: 0,
        point: line[0] as LngLat,
        crossings: [],
      });
    } else {
      const delta = bearingDelta(prevEndBearing ?? startBearing, startBearing);
      const modifier = turnModifier(delta);
      if (road === current.road && Math.abs(delta) < 50) {
        current.distanceM += len;
      } else {
        const verb =
          modifier === 'straight'
            ? `Continue onto ${road}`
            : modifier === 'u-turn'
              ? `Make a U-turn onto ${road}`
              : `Turn ${modifier} onto ${road}`;
        steps.push({
          kind: modifier === 'straight' ? 'continue' : 'turn',
          instruction: verb,
          road,
          modifier,
          distanceM: len,
          atM: at,
          point: line[0] as LngLat,
          crossings: [],
        });
      }
    }
    prevEndBearing = endBearing;
    at += len;
  }
  // Attach crossings to the step they fall in.
  for (const c of report.crossings) {
    let target = steps[0];
    for (const s of steps) if (s.atM <= c.atM + 1e-6) target = s;
    target?.crossings.push(c);
  }
  const last = report.coordinates[report.coordinates.length - 1];
  if (last) {
    steps.push({
      kind: 'arrive',
      instruction: 'Arrive at destination',
      road: '',
      distanceM: 0,
      atM: report.distanceM,
      point: last,
      crossings: [],
    });
  }
  return steps;
}
