/**
 * Region files: a compact, self-contained road graph for one area (a county,
 * say) with its bridges and places. Built once from OpenStreetMap and the
 * National Bridge Inventory; loaded in the browser and routed on offline.
 */
import type { NbiFields, Posting } from '@spanweight/clearance';
import type { Advisory } from './advisories.js';
import { cumulative, haversine, projectOnLine, type LngLat } from './geo.js';
import { decodePolyline } from './polyline.js';

export const REGION_FORMAT = 'spanweight-region';
export const REGION_VERSION = 1;

export type RoadClass =
  | 'trunk'
  | 'primary'
  | 'secondary'
  | 'tertiary'
  | 'unclassified'
  | 'residential'
  | 'service'
  | 'track';

export type Surface = 'paved' | 'gravel' | 'dirt';

/** Restrictions tagged on a road segment (not a specific structure). Kilograms and metres. */
export interface EdgeLimits {
  /** Gross weight limit. */
  wt?: number;
  /** Axle load limit. */
  ax?: number;
  /** Width limit. */
  w?: number;
  /** Height limit. */
  h?: number;
  /** Where the limit came from. */
  src?: string;
}

export interface RegionEdge {
  /** Start node index. */
  a: number;
  /** End node index. */
  b: number;
  /** Geometry, encoded polyline (precision 6), from node a to node b. */
  g: string;
  /** Length, metres. */
  len: number;
  /** Road class. */
  c: RoadClass;
  /** Surface. */
  s?: Surface;
  /** Name. */
  n?: string;
  /** Route number / reference. */
  r?: string;
  /** One-way: 1 = only a→b, -1 = only b→a. */
  o?: 1 | -1;
  /** Tagged as a bridge in OpenStreetMap. */
  br?: 1;
  /** Legal speed limit, km/h. */
  sp?: number;
  lim?: EdgeLimits;
  /** OpenStreetMap way id. */
  w?: number;
}

export interface RegionStructure {
  /** NBI structure number, or "osm-<way id>" for bridges found only in OpenStreetMap. */
  id: string;
  lon: number;
  lat: number;
  /** Edge the structure carries, or -1 when it could not be matched to the road graph. */
  edge: number;
  /** Distance along that edge, metres. */
  offset: number;
  /** How the structure was joined to the road graph. */
  match?: { method: 'bridge-way' | 'name' | 'nearest' | 'osm-only'; distanceM: number };
  /** Decoded NBI record. */
  nbi?: NbiFields;
  /** Posted limits from signs (e.g. OpenStreetMap maxweight) or a county list. */
  posting?: Posting;
  /** Width limit tagged in OpenStreetMap, metres. */
  maxWidthM?: number;
  /** Height limit tagged in OpenStreetMap, metres. */
  maxHeightM?: number;
  /** Display name when there is no NBI record. */
  label?: string;
}

export type PlaceKind = 'field' | 'bin' | 'elevator' | 'farmstead' | 'town' | 'other';

export interface RegionPlace {
  id: string;
  kind: PlaceKind;
  name: string;
  lon: number;
  lat: number;
  /** Outline (fields), encoded polyline precision 6. */
  outline?: string;
  /** Where machines enter and leave, if different from lon/lat (a field gate). */
  access?: LngLat;
}

export interface RegionWater {
  name?: string;
  kind: 'river' | 'stream' | 'canal' | 'lake';
  /** Encoded polyline (line for rivers, ring for lakes). */
  g: string;
}

/** Display-only land cover (crop fields, woods, towns). */
export interface RegionLandcover {
  kind: 'crop' | 'pasture' | 'woods' | 'town' | 'farmyard';
  /** Outer ring, encoded polyline precision 6. */
  g: string;
}

export interface RegionRail {
  name?: string;
  g: string;
}

export interface RegionSource {
  name: string;
  url?: string;
  license?: string;
  note?: string;
}

export interface RegionFile {
  format: typeof REGION_FORMAT;
  version: number;
  id: string;
  name: string;
  description?: string;
  /** True for made-up demonstration data. */
  fictional?: boolean;
  /** ISO 3166-2 code such as "US-IA", used to suggest a rule set. */
  jurisdiction?: string;
  bbox: [number, number, number, number];
  center?: LngLat;
  zoom?: number;
  /** Whether an online basemap matches the data (false for fictional regions). */
  basemap?: boolean;
  builtAt: string;
  sources: RegionSource[];
  /** Node coordinates, flattened [lon0, lat0, lon1, lat1, ...]. */
  nodes: number[];
  edges: RegionEdge[];
  structures: RegionStructure[];
  places: RegionPlace[];
  water?: RegionWater[];
  rail?: RegionRail[];
  landcover?: RegionLandcover[];
  /** Closures and embargoes published with the region (e.g. a county list). */
  advisories?: Advisory[];
}

export class RegionFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RegionFormatError';
  }
}

/** Check that unknown JSON is a region file this version can read. */
export function validateRegionFile(data: unknown): RegionFile {
  if (!data || typeof data !== 'object')
    throw new RegionFormatError('Region file is not an object.');
  const r = data as Partial<RegionFile>;
  if (r.format !== REGION_FORMAT) throw new RegionFormatError('Not a Spanweight region file.');
  if (typeof r.version !== 'number' || r.version > REGION_VERSION)
    throw new RegionFormatError(
      `Region file version ${String(r.version)} needs a newer Spanweight (this one reads up to ${REGION_VERSION}).`,
    );
  if (!r.id || !r.name) throw new RegionFormatError('Region file needs an id and a name.');
  if (!Array.isArray(r.nodes) || r.nodes.length % 2 !== 0)
    throw new RegionFormatError('Region nodes must be a flat [lon, lat, ...] array.');
  if (!Array.isArray(r.edges)) throw new RegionFormatError('Region edges missing.');
  const nodeCount = r.nodes.length / 2;
  for (const [i, e] of r.edges.entries()) {
    if (!(e.a >= 0 && e.a < nodeCount && e.b >= 0 && e.b < nodeCount))
      throw new RegionFormatError(`Edge ${i} refers to a missing node.`);
  }
  if (!Array.isArray(r.bbox) || r.bbox.length !== 4)
    throw new RegionFormatError('Region bbox missing.');
  return {
    ...r,
    structures: r.structures ?? [],
    places: r.places ?? [],
    sources: r.sources ?? [],
  } as RegionFile;
}

const CELL_DEG = 0.01;

/**
 * An in-memory road graph built from a region file, with adjacency lists,
 * decoded geometry and a spatial index for snapping.
 */
export class RegionGraph {
  readonly file: RegionFile;
  readonly nodeCount: number;
  readonly edgeCount: number;
  readonly lon: Float64Array;
  readonly lat: Float64Array;
  readonly edgeA: Int32Array;
  readonly edgeB: Int32Array;
  readonly edgeLen: Float64Array;
  readonly geometry: LngLat[][];
  readonly cum: number[][];
  /** CSR adjacency: edges touching node n are adjEdges[adjStart[n] .. adjStart[n+1]). */
  readonly adjStart: Int32Array;
  readonly adjEdges: Int32Array;
  /** Structures by id. */
  readonly structures: Map<string, RegionStructure>;
  /** Structure ids on each edge, sorted by offset. */
  readonly edgeStructures: string[][];
  private readonly grid = new Map<string, number[]>();

  constructor(file: RegionFile) {
    this.file = file;
    this.nodeCount = file.nodes.length / 2;
    this.edgeCount = file.edges.length;
    this.lon = new Float64Array(this.nodeCount);
    this.lat = new Float64Array(this.nodeCount);
    for (let i = 0; i < this.nodeCount; i++) {
      this.lon[i] = file.nodes[2 * i] ?? 0;
      this.lat[i] = file.nodes[2 * i + 1] ?? 0;
    }
    this.edgeA = new Int32Array(this.edgeCount);
    this.edgeB = new Int32Array(this.edgeCount);
    this.edgeLen = new Float64Array(this.edgeCount);
    this.geometry = new Array(this.edgeCount);
    this.cum = new Array(this.edgeCount);
    const degree = new Int32Array(this.nodeCount + 1);
    file.edges.forEach((e, i) => {
      this.edgeA[i] = e.a;
      this.edgeB[i] = e.b;
      let coords = decodePolyline(e.g);
      if (coords.length < 2) coords = [this.node(e.a), this.node(e.b)];
      this.geometry[i] = coords;
      const c = cumulative(coords);
      // Scale cumulative distances so they agree with the stored length.
      const total = c[c.length - 1] ?? 0;
      const k = total > 0 && e.len > 0 ? e.len / total : 1;
      this.cum[i] = c.map((d) => d * k);
      this.edgeLen[i] = e.len > 0 ? e.len : total;
      if (e.a !== e.b) {
        degree[e.a] = (degree[e.a] ?? 0) + 1;
        degree[e.b] = (degree[e.b] ?? 0) + 1;
      }
      this.index(i, coords);
    });
    this.adjStart = new Int32Array(this.nodeCount + 1);
    for (let n = 0; n < this.nodeCount; n++)
      this.adjStart[n + 1] = (this.adjStart[n] ?? 0) + (degree[n] ?? 0);
    this.adjEdges = new Int32Array(this.adjStart[this.nodeCount] ?? 0);
    const fill = new Int32Array(this.nodeCount);
    file.edges.forEach((e, i) => {
      if (e.a === e.b) return;
      for (const n of [e.a, e.b]) {
        this.adjEdges[(this.adjStart[n] ?? 0) + (fill[n] ?? 0)] = i;
        fill[n] = (fill[n] ?? 0) + 1;
      }
    });
    this.structures = new Map(file.structures.map((s) => [s.id, s]));
    this.edgeStructures = Array.from({ length: this.edgeCount }, () => [] as string[]);
    const byEdge = [...file.structures]
      .filter((s) => s.edge >= 0 && s.edge < this.edgeCount)
      .sort((x, y) => x.offset - y.offset);
    for (const s of byEdge) this.edgeStructures[s.edge]?.push(s.id);
  }

  static fromJSON(data: unknown): RegionGraph {
    return new RegionGraph(validateRegionFile(data));
  }

  node(n: number): LngLat {
    return [this.lon[n] ?? 0, this.lat[n] ?? 0];
  }

  edge(e: number): RegionEdge {
    const edge = this.file.edges[e];
    if (!edge) throw new RangeError(`No edge ${e}`);
    return edge;
  }

  /** Display name of an edge: name, else ref, else a description of its class. */
  edgeName(e: number): string {
    const edge = this.edge(e);
    if (edge.n && edge.r && !edge.n.includes(edge.r)) return `${edge.n} (${edge.r})`;
    return edge.n ?? edge.r ?? UNNAMED[edge.c];
  }

  private index(e: number, coords: LngLat[]) {
    const seen = new Set<string>();
    for (let i = 0; i < coords.length; i++) {
      const p = coords[i] as LngLat;
      const q = (coords[i + 1] ?? p) as LngLat;
      const x0 = Math.floor(Math.min(p[0], q[0]) / CELL_DEG);
      const x1 = Math.floor(Math.max(p[0], q[0]) / CELL_DEG);
      const y0 = Math.floor(Math.min(p[1], q[1]) / CELL_DEG);
      const y1 = Math.floor(Math.max(p[1], q[1]) / CELL_DEG);
      for (let x = x0; x <= x1; x++)
        for (let y = y0; y <= y1; y++) {
          const key = `${x}:${y}`;
          if (seen.has(key)) continue;
          seen.add(key);
          let list = this.grid.get(key);
          if (!list) this.grid.set(key, (list = []));
          list.push(e);
        }
    }
  }

  /**
   * Snap a point to the nearest road, within `maxDistanceM`. Pass `accept` to
   * skip edges (e.g. service roads).
   */
  snap(p: LngLat, maxDistanceM = 2000, accept?: (edge: number) => boolean): SnapPoint | null {
    const cx = Math.floor(p[0] / CELL_DEG);
    const cy = Math.floor(p[1] / CELL_DEG);
    const ringsNeeded =
      Math.ceil(maxDistanceM / (CELL_DEG * 111320 * Math.cos((p[1] * Math.PI) / 180))) + 1;
    let best = null as SnapPoint | null;
    const tried = new Set<number>();
    for (let ring = 0; ring <= ringsNeeded; ring++) {
      for (let x = cx - ring; x <= cx + ring; x++)
        for (let y = cy - ring; y <= cy + ring; y++) {
          if (Math.max(Math.abs(x - cx), Math.abs(y - cy)) !== ring) continue;
          for (const e of this.grid.get(`${x}:${y}`) ?? []) {
            if (tried.has(e)) continue;
            tried.add(e);
            if (accept && !accept(e)) continue;
            const proj = projectOnLine(p, this.geometry[e] ?? [], this.cum[e]);
            if (proj.distanceM <= maxDistanceM && (!best || proj.distanceM < best.distanceM)) {
              best = {
                edge: e,
                offsetM: proj.offsetM,
                point: proj.point,
                distanceM: proj.distanceM,
              };
            }
          }
        }
      // Once something is found, one more ring guarantees nothing closer was missed.
      if (best && ring * CELL_DEG * 111320 * Math.cos((p[1] * Math.PI) / 180) > best.distanceM + 1)
        break;
    }
    return best;
  }

  /** Every edge within `radiusM` of a point, nearest first, with the projected position. */
  nearbyEdges(p: LngLat, radiusM: number): SnapPoint[] {
    const kx = CELL_DEG * 111320 * Math.cos((p[1] * Math.PI) / 180);
    const rx = Math.ceil(radiusM / kx);
    const ry = Math.ceil(radiusM / (CELL_DEG * 110574));
    const cx = Math.floor(p[0] / CELL_DEG);
    const cy = Math.floor(p[1] / CELL_DEG);
    const seen = new Set<number>();
    const out: SnapPoint[] = [];
    for (let x = cx - rx; x <= cx + rx; x++)
      for (let y = cy - ry; y <= cy + ry; y++)
        for (const e of this.grid.get(`${x}:${y}`) ?? []) {
          if (seen.has(e)) continue;
          seen.add(e);
          const proj = projectOnLine(p, this.geometry[e] ?? [], this.cum[e]);
          if (proj.distanceM <= radiusM)
            out.push({
              edge: e,
              offsetM: proj.offsetM,
              point: proj.point,
              distanceM: proj.distanceM,
            });
        }
    return out.sort((a, b) => a.distanceM - b.distanceM);
  }

  /** Snap point at a graph node (useful in tests and for places stored as nodes). */
  snapNode(n: number): SnapPoint | null {
    const start = this.adjStart[n] ?? 0;
    const end = this.adjStart[n + 1] ?? 0;
    if (end <= start) return null;
    const e = this.adjEdges[start] ?? 0;
    const atA = this.edgeA[e] === n;
    return {
      edge: e,
      offsetM: atA ? 0 : (this.edgeLen[e] ?? 0),
      point: this.node(n),
      distanceM: 0,
    };
  }

  /** Straight-line distance between two nodes, metres. */
  nodeDistance(a: number, b: number): number {
    return haversine(this.node(a), this.node(b));
  }
}

/** A position on the road network. */
export interface SnapPoint {
  edge: number;
  offsetM: number;
  point: LngLat;
  /** How far the original point was from the road. */
  distanceM: number;
}

const UNNAMED: Record<RoadClass, string> = {
  trunk: 'highway',
  primary: 'highway',
  secondary: 'paved road',
  tertiary: 'paved road',
  unclassified: 'unnamed road',
  residential: 'street',
  service: 'service road',
  track: 'field road',
};
