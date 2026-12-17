/** Small geodesy helpers. Coordinates are [lon, lat] in degrees. */

export type LngLat = [number, number];

const R = 6371008.8; // mean Earth radius, m
const toRad = (d: number) => (d * Math.PI) / 180;
const toDeg = (r: number) => (r * 180) / Math.PI;

/** Great-circle distance in metres. */
export function haversine(a: LngLat, b: LngLat): number {
  const dLat = toRad(b[1] - a[1]);
  const dLon = toRad(b[0] - a[0]);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

/** Initial bearing from a to b, degrees clockwise from north (0–360). */
export function bearing(a: LngLat, b: LngLat): number {
  const φ1 = toRad(a[1]);
  const φ2 = toRad(b[1]);
  const Δλ = toRad(b[0] - a[0]);
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

/** Signed smallest difference b − a between two bearings, −180..180. */
export function bearingDelta(a: number, b: number): number {
  let d = (b - a) % 360;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return d;
}

/** Total length of a line in metres. */
export function lineLength(coords: readonly LngLat[]): number {
  let len = 0;
  for (let i = 1; i < coords.length; i++)
    len += haversine(coords[i - 1] as LngLat, coords[i] as LngLat);
  return len;
}

/** Cumulative distance along a line at each vertex, metres. */
export function cumulative(coords: readonly LngLat[]): number[] {
  const out = [0];
  for (let i = 1; i < coords.length; i++)
    out.push((out[i - 1] ?? 0) + haversine(coords[i - 1] as LngLat, coords[i] as LngLat));
  return out;
}

export interface Projection {
  /** Distance from the query point to the line, metres. */
  distanceM: number;
  /** Distance along the line to the nearest point, metres. */
  offsetM: number;
  point: LngLat;
}

/**
 * Nearest point on a line to p, using a local equirectangular projection
 * (accurate to well under a metre at county scale).
 */
export function projectOnLine(p: LngLat, coords: readonly LngLat[], cum?: number[]): Projection {
  const c = cum ?? cumulative(coords);
  const kx = Math.cos(toRad(p[1])) * 111320;
  const ky = 110574;
  let best: Projection = { distanceM: Number.POSITIVE_INFINITY, offsetM: 0, point: p };
  if (coords.length === 1) {
    const only = coords[0] as LngLat;
    return { distanceM: haversine(p, only), offsetM: 0, point: only };
  }
  for (let i = 1; i < coords.length; i++) {
    const a = coords[i - 1] as LngLat;
    const b = coords[i] as LngLat;
    const ax = (a[0] - p[0]) * kx;
    const ay = (a[1] - p[1]) * ky;
    const bx = (b[0] - p[0]) * kx;
    const by = (b[1] - p[1]) * ky;
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let t = len2 > 0 ? -(ax * dx + ay * dy) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    const x = ax + t * dx;
    const y = ay + t * dy;
    const d = Math.hypot(x, y);
    if (d < best.distanceM) {
      const segLen = (c[i] ?? 0) - (c[i - 1] ?? 0);
      best = {
        distanceM: d,
        offsetM: (c[i - 1] ?? 0) + t * segLen,
        point: [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])],
      };
    }
  }
  return best;
}

/** Point at a distance along a line. */
export function pointAt(
  coords: readonly LngLat[],
  cum: readonly number[],
  offsetM: number,
): LngLat {
  if (coords.length === 0) return [0, 0];
  if (offsetM <= 0) return coords[0] as LngLat;
  const total = cum[cum.length - 1] ?? 0;
  if (offsetM >= total) return coords[coords.length - 1] as LngLat;
  for (let i = 1; i < coords.length; i++) {
    const c1 = cum[i] ?? 0;
    if (c1 >= offsetM) {
      const c0 = cum[i - 1] ?? 0;
      const t = c1 > c0 ? (offsetM - c0) / (c1 - c0) : 0;
      const a = coords[i - 1] as LngLat;
      const b = coords[i] as LngLat;
      return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
    }
  }
  return coords[coords.length - 1] as LngLat;
}

/**
 * The part of a line between two offsets. When `from > to` the slice runs
 * backwards (useful for traversing an edge against its stored direction).
 */
export function sliceLine(
  coords: readonly LngLat[],
  cum: readonly number[],
  from: number,
  to: number,
): LngLat[] {
  const reverse = from > to;
  const lo = Math.min(from, to);
  const hi = Math.max(from, to);
  const out: LngLat[] = [pointAt(coords, cum, lo)];
  for (let i = 0; i < coords.length; i++) {
    const c = cum[i] ?? 0;
    if (c > lo && c < hi) out.push(coords[i] as LngLat);
  }
  out.push(pointAt(coords, cum, hi));
  return reverse ? out.reverse() : out;
}

/** Bounding box [west, south, east, north] of points. */
export function bboxOf(points: Iterable<LngLat>): [number, number, number, number] {
  let w = Infinity;
  let s = Infinity;
  let e = -Infinity;
  let n = -Infinity;
  for (const [x, y] of points) {
    if (x < w) w = x;
    if (x > e) e = x;
    if (y < s) s = y;
    if (y > n) n = y;
  }
  return [w, s, e, n];
}

/** Ray-casting point-in-polygon test (outer ring only). */
export function pointInPolygon(p: LngLat, ring: readonly LngLat[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i] as LngLat;
    const b = ring[j] as LngLat;
    if (
      a[1] > p[1] !== b[1] > p[1] &&
      p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]
    )
      inside = !inside;
  }
  return inside;
}

/** Area-weighted centroid of a ring (falls back to the vertex mean). */
export function ringCentroid(ring: readonly LngLat[]): LngLat {
  let a = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const p = ring[i] as LngLat;
    const q = ring[j] as LngLat;
    const f = q[0] * p[1] - p[0] * q[1];
    a += f;
    cx += (q[0] + p[0]) * f;
    cy += (q[1] + p[1]) * f;
  }
  if (Math.abs(a) < 1e-12) {
    const n = ring.length || 1;
    return [ring.reduce((s, p) => s + p[0], 0) / n, ring.reduce((s, p) => s + p[1], 0) / n];
  }
  return [cx / (3 * a), cy / (3 * a)];
}
