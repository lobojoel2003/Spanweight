/**
 * A* routing on a region graph between two snapped points, with partial edges
 * at both ends so a route can start at a field gate in the middle of a mile.
 */
import { haversine, sliceLine, type LngLat } from './geo.js';
import type { RegionEdge, RegionGraph, SnapPoint } from './region.js';

/** Travel along one edge from offset `from` to offset `to` (metres). */
export interface Traversal {
  edge: number;
  from: number;
  to: number;
}

export interface Route {
  traversals: Traversal[];
  distanceM: number;
  /** Driving time at the machine's speed, seconds (penalties excluded). */
  durationS: number;
  coordinates: LngLat[];
}

export interface Costing {
  /** Machine top speed, km/h. */
  maxSpeedKmh: number;
  /** Return false to forbid a traversal. */
  allowed?(edge: number, from: number, to: number): boolean;
  /** Extra cost in seconds for a traversal (e.g. crossing a caution bridge). */
  penaltyS?(edge: number, from: number, to: number): number;
}

const CLASS_SPEED: Record<RegionEdge['c'], number> = {
  trunk: 90,
  primary: 88,
  secondary: 80,
  tertiary: 72,
  unclassified: 64,
  residential: 40,
  service: 24,
  track: 20,
};
const SURFACE_CAP: Record<NonNullable<RegionEdge['s']>, number> = {
  paved: 200,
  gravel: 56,
  dirt: 32,
};

/** Travel speed on an edge, km/h: road class, surface, speed limit and the machine's top speed. */
export function edgeSpeedKmh(edge: RegionEdge, machineMaxKmh: number): number {
  let v = CLASS_SPEED[edge.c] ?? 50;
  if (edge.s) v = Math.min(v, SURFACE_CAP[edge.s]);
  if (edge.sp && edge.sp > 0) v = Math.min(v, edge.sp);
  return Math.max(5, Math.min(v, machineMaxKmh));
}

function directionAllowed(edge: RegionEdge, from: number, to: number): boolean {
  if (edge.o === 1) return to >= from;
  if (edge.o === -1) return to <= from;
  return true;
}

class MinHeap {
  private keys: number[] = [];
  private vals: number[] = [];
  get size() {
    return this.keys.length;
  }
  push(val: number, key: number) {
    this.keys.push(key);
    this.vals.push(val);
    let i = this.keys.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if ((this.keys[p] ?? 0) <= key) break;
      this.swap(i, p);
      i = p;
    }
  }
  peekKey(): number {
    return this.keys[0] ?? Infinity;
  }
  pop(): number {
    const top = this.vals[0] ?? -1;
    const lastKey = this.keys.pop() ?? 0;
    const lastVal = this.vals.pop() ?? 0;
    if (this.keys.length) {
      this.keys[0] = lastKey;
      this.vals[0] = lastVal;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < this.keys.length && (this.keys[l] ?? 0) < (this.keys[m] ?? 0)) m = l;
        if (r < this.keys.length && (this.keys[r] ?? 0) < (this.keys[m] ?? 0)) m = r;
        if (m === i) break;
        this.swap(i, m);
        i = m;
      }
    }
    return top;
  }
  private swap(i: number, j: number) {
    const k = this.keys[i] ?? 0;
    this.keys[i] = this.keys[j] ?? 0;
    this.keys[j] = k;
    const v = this.vals[i] ?? 0;
    this.vals[i] = this.vals[j] ?? 0;
    this.vals[j] = v;
  }
}

/** Build the output geometry and totals for a list of traversals. */
export function buildRoute(
  graph: RegionGraph,
  traversals: Traversal[],
  maxSpeedKmh: number,
): Route {
  const coordinates: LngLat[] = [];
  let distanceM = 0;
  let durationS = 0;
  for (const t of traversals) {
    const len = Math.abs(t.to - t.from);
    distanceM += len;
    durationS += len / (edgeSpeedKmh(graph.edge(t.edge), maxSpeedKmh) / 3.6);
    const part = sliceLine(graph.geometry[t.edge] ?? [], graph.cum[t.edge] ?? [], t.from, t.to);
    for (const p of part) {
      const last = coordinates[coordinates.length - 1];
      if (!last || Math.abs(last[0] - p[0]) > 1e-9 || Math.abs(last[1] - p[1]) > 1e-9)
        coordinates.push(p);
    }
  }
  return { traversals, distanceM, durationS, coordinates };
}

/**
 * Least-cost route between two snapped points, or null when none exists under
 * the costing's restrictions.
 */
export function findRoute(
  graph: RegionGraph,
  start: SnapPoint,
  end: SnapPoint,
  costing: Costing,
): Route | null {
  const vmax = Math.max(1, costing.maxSpeedKmh) / 3.6;
  const allowed = (e: number, from: number, to: number) =>
    directionAllowed(graph.edge(e), from, to) && (costing.allowed?.(e, from, to) ?? true);
  const cost = (e: number, from: number, to: number) =>
    Math.abs(to - from) / (edgeSpeedKmh(graph.edge(e), costing.maxSpeedKmh) / 3.6) +
    (costing.penaltyS?.(e, from, to) ?? 0);

  const target = end.point;
  const h = (n: number) => haversine(graph.node(n), target) / vmax;

  // Direct travel when both points lie on the same edge.
  let best = Infinity;
  let bestEnd: { node: number; traversal: Traversal } | null = null;
  let direct: Traversal | null = null;
  if (start.edge === end.edge && allowed(start.edge, start.offsetM, end.offsetM)) {
    direct = { edge: start.edge, from: start.offsetM, to: end.offsetM };
    best = cost(start.edge, start.offsetM, end.offsetM);
  }

  const n = graph.nodeCount;
  const g = new Float64Array(n).fill(Infinity);
  const prevEdge = new Int32Array(n).fill(-1);
  const prevNode = new Int32Array(n).fill(-1);
  const closed = new Uint8Array(n);
  const heap = new MinHeap();

  const se = start.edge;
  const startLen = graph.edgeLen[se] ?? 0;
  for (const [node, to] of [
    [graph.edgeA[se] ?? 0, 0],
    [graph.edgeB[se] ?? 0, startLen],
  ] as const) {
    if (!allowed(se, start.offsetM, to)) continue;
    const c = cost(se, start.offsetM, to);
    if (c < (g[node] ?? Infinity)) {
      g[node] = c;
      prevEdge[node] = -2; // reached from the start point
      heap.push(node, c + h(node));
    }
  }

  const te = end.edge;
  const endLen = graph.edgeLen[te] ?? 0;
  const endA = graph.edgeA[te] ?? 0;
  const endB = graph.edgeB[te] ?? 0;

  while (heap.size) {
    if (heap.peekKey() >= best) break;
    const u = heap.pop();
    if (closed[u]) continue;
    closed[u] = 1;
    const gu = g[u] ?? Infinity;
    // Can we finish from here?
    for (const [node, from] of [
      [endA, 0],
      [endB, endLen],
    ] as const) {
      if (node !== u || !allowed(te, from, end.offsetM)) continue;
      const total = gu + cost(te, from, end.offsetM);
      if (total < best) {
        best = total;
        bestEnd = { node: u, traversal: { edge: te, from, to: end.offsetM } };
      }
    }
    const s0 = graph.adjStart[u] ?? 0;
    const s1 = graph.adjStart[u + 1] ?? 0;
    for (let k = s0; k < s1; k++) {
      const e = graph.adjEdges[k] ?? 0;
      const a = graph.edgeA[e] ?? 0;
      const len = graph.edgeLen[e] ?? 0;
      const forward = a === u;
      const v = forward ? (graph.edgeB[e] ?? 0) : a;
      if (closed[v]) continue;
      const from = forward ? 0 : len;
      const to = forward ? len : 0;
      if (!allowed(e, from, to)) continue;
      const ng = gu + cost(e, from, to);
      if (ng < (g[v] ?? Infinity)) {
        g[v] = ng;
        prevEdge[v] = e;
        prevNode[v] = u;
        heap.push(v, ng + h(v));
      }
    }
  }

  if (!bestEnd) {
    return direct ? buildRoute(graph, [direct], costing.maxSpeedKmh) : null;
  }

  const traversals: Traversal[] = [bestEnd.traversal];
  let node = bestEnd.node;
  for (let guard = 0; guard <= n; guard++) {
    const e = prevEdge[node] ?? -1;
    if (e === -2) {
      const offset = graph.edgeA[se] === node ? 0 : startLen;
      traversals.push({ edge: se, from: start.offsetM, to: offset });
      break;
    }
    if (e < 0) break;
    const forward = (graph.edgeB[e] ?? -1) === node && (graph.edgeA[e] ?? -1) === prevNode[node];
    const len = graph.edgeLen[e] ?? 0;
    traversals.push({ edge: e, from: forward ? 0 : len, to: forward ? len : 0 });
    node = prevNode[node] ?? -1;
    if (node < 0) break;
  }
  traversals.reverse();
  // Drop zero-length partials at the ends (start or end exactly at a node).
  const trimmed = traversals.filter(
    (t, i) => Math.abs(t.to - t.from) > 1e-6 || (i !== 0 && i !== traversals.length - 1),
  );
  return buildRoute(graph, trimmed.length ? trimmed : traversals, costing.maxSpeedKmh);
}
