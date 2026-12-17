/**
 * OpenStreetMap ingestion: tag parsing and road-graph construction from
 * Overpass API JSON.
 */
import { lbToKg, shortTonsToKg, tonnesToKg } from '@spanweight/clearance';
import { lineLength, ringCentroid, type LngLat } from './geo.js';
import { encodePolyline } from './polyline.js';
import type {
  EdgeLimits,
  PlaceKind,
  RegionEdge,
  RegionPlace,
  RegionRail,
  RegionWater,
  RoadClass,
  Surface,
} from './region.js';

export type OsmTags = Record<string, string>;

export interface OsmNode {
  type: 'node';
  id: number;
  lat: number;
  lon: number;
  tags?: OsmTags;
}
export interface OsmWay {
  type: 'way';
  id: number;
  nodes: number[];
  tags?: OsmTags;
  center?: { lat: number; lon: number };
}
export interface OsmRelation {
  type: 'relation';
  id: number;
  tags?: OsmTags;
  center?: { lat: number; lon: number };
}
export type OsmElement = OsmNode | OsmWay | OsmRelation;
export interface OsmData {
  elements: OsmElement[];
}

const firstValue = (v: string | undefined) => v?.split(';')[0]?.trim();

/**
 * Parse an OSM weight (maxweight, maxaxleload) to kilograms. Bare numbers are
 * metric tonnes, per OSM convention; "st" and "tons" are US short tons.
 */
export function parseWeightKg(value: string | undefined): number | undefined {
  const v = firstValue(value)?.toLowerCase();
  if (!v || v.includes('@')) return undefined;
  const m =
    /^(\d+(?:\.\d+)?)\s*(t|tonnes?|metric tons?|st|short tons?|tons?|lt|long tons?|lbs?|pounds?|kg)?$/.exec(
      v,
    );
  if (!m?.[1]) return undefined;
  const n = Number.parseFloat(m[1]);
  if (!(n > 0)) return undefined;
  const unit = m[2] ?? 't';
  if (unit === 't' || unit.startsWith('tonne') || unit.startsWith('metric')) return tonnesToKg(n);
  if (unit === 'st' || unit.startsWith('short') || unit.startsWith('ton')) return shortTonsToKg(n);
  if (unit === 'lt' || unit.startsWith('long')) return lbToKg(n * 2240);
  if (unit.startsWith('lb') || unit.startsWith('pound')) return lbToKg(n);
  if (unit === 'kg') return n;
  return undefined;
}

/** Parse an OSM length (maxwidth, maxheight): metres, feet-and-inches, or "12 ft". */
export function parseLengthM(value: string | undefined): number | undefined {
  const v = firstValue(value)?.toLowerCase().replace(/[’′]/g, "'").replace(/[”″]/g, '"');
  if (!v) return undefined;
  let m = /^(\d+(?:\.\d+)?)\s*(m|metres?|meters?)?$/.exec(v);
  if (m?.[1]) return Number.parseFloat(m[1]);
  m = /^(\d+(?:\.\d+)?)\s*'\s*(?:(\d+(?:\.\d+)?)\s*"?)?$/.exec(v);
  if (m?.[1]) return Number.parseFloat(m[1]) * 0.3048 + Number.parseFloat(m[2] ?? '0') * 0.0254;
  m = /^(\d+(?:\.\d+)?)\s*(ft|feet|foot)(?:\s*(\d+(?:\.\d+)?)\s*(in|inch|inches|"))?$/.exec(v);
  if (m?.[1]) return Number.parseFloat(m[1]) * 0.3048 + Number.parseFloat(m[3] ?? '0') * 0.0254;
  return undefined;
}

/** Parse maxspeed to km/h. */
export function parseSpeedKmh(value: string | undefined): number | undefined {
  const v = firstValue(value)?.toLowerCase();
  if (!v) return undefined;
  const m = /^(\d+(?:\.\d+)?)\s*(mph|km\/h|kmh|kph)?$/.exec(v);
  if (!m?.[1]) return undefined;
  const n = Number.parseFloat(m[1]);
  return m[2] === 'mph' ? n * 1.609344 : n;
}

const HIGHWAY_CLASS: Record<string, RoadClass> = {
  trunk: 'trunk',
  trunk_link: 'trunk',
  primary: 'primary',
  primary_link: 'primary',
  secondary: 'secondary',
  secondary_link: 'secondary',
  tertiary: 'tertiary',
  tertiary_link: 'tertiary',
  unclassified: 'unclassified',
  road: 'unclassified',
  residential: 'residential',
  living_street: 'residential',
  service: 'service',
  track: 'track',
};

/** Road class for farm machinery, or null when the way is not usable at all. */
export function roadClassOf(tags: OsmTags): RoadClass | null {
  const cls = HIGHWAY_CLASS[tags.highway ?? ''];
  if (!cls) return null;
  if (tags.area === 'yes') return null;
  if (cls === 'service' && ['parking_aisle', 'drive-through'].includes(tags.service ?? ''))
    return null;
  return cls;
}

const YES = new Set(['yes', 'designated', 'permissive', 'destination', 'agricultural', 'official']);

/** Whether agricultural machinery may use a way. */
export function isAccessible(tags: OsmTags): boolean {
  if (tags.agricultural && YES.has(tags.agricultural)) return true;
  if (tags.agricultural === 'no') return false;
  if (tags.motorroad === 'yes') return false;
  for (const key of ['motor_vehicle', 'vehicle', 'access']) {
    const v = tags[key];
    if (v === undefined) continue;
    if (v === 'agricultural' || v === 'agricultural;forestry') return true;
    return v !== 'no';
  }
  return true;
}

const PAVED = new Set([
  'paved',
  'asphalt',
  'concrete',
  'concrete:plates',
  'chipseal',
  'paving_stones',
  'sett',
  'concrete:lanes',
  'metal',
  'wood',
]);
const GRAVEL = new Set(['gravel', 'fine_gravel', 'compacted', 'unpaved', 'pebblestone', 'rock']);
const DIRT = new Set(['dirt', 'ground', 'earth', 'grass', 'mud', 'sand', 'soil', 'clay']);

export function surfaceOf(tags: OsmTags): Surface | undefined {
  const s = tags.surface;
  if (s) {
    if (PAVED.has(s)) return 'paved';
    if (GRAVEL.has(s)) return 'gravel';
    if (DIRT.has(s)) return 'dirt';
  }
  if (tags.highway === 'track') {
    return tags.tracktype === 'grade1' ? 'paved' : tags.tracktype === 'grade2' ? 'gravel' : 'dirt';
  }
  return undefined;
}

export function limitsOf(tags: OsmTags): EdgeLimits | undefined {
  const lim: EdgeLimits = {};
  const wt = parseWeightKg(tags.maxweight ?? tags['maxweight:signed']);
  const ax = parseWeightKg(tags.maxaxleload);
  const widths = [parseLengthM(tags.maxwidth), parseLengthM(tags['maxwidth:physical'])].filter(
    (v): v is number => v !== undefined,
  );
  const heights = [parseLengthM(tags.maxheight), parseLengthM(tags['maxheight:physical'])].filter(
    (v): v is number => v !== undefined,
  );
  if (wt) lim.wt = Math.round(wt);
  if (ax) lim.ax = Math.round(ax);
  if (widths.length) lim.w = Math.round(Math.min(...widths) * 100) / 100;
  if (heights.length) lim.h = Math.round(Math.min(...heights) * 100) / 100;
  if (!Object.keys(lim).length) return undefined;
  lim.src = 'OpenStreetMap sign tags';
  return lim;
}

export function isBridge(tags: OsmTags): boolean {
  return !!tags.bridge && tags.bridge !== 'no';
}

function onewayOf(tags: OsmTags): 1 | -1 | undefined {
  const v = tags.oneway;
  if (v === 'yes' || v === '1' || v === 'true') return 1;
  if (v === '-1' || v === 'reverse') return -1;
  if (tags.junction === 'roundabout' && v !== 'no') return 1;
  return undefined;
}

export interface RoadGraph {
  nodes: LngLat[];
  edges: RegionEdge[];
  stats: { ways: number; edges: number; nodes: number; droppedEdges: number };
}

const round6 = (v: number) => Math.round(v * 1e6) / 1e6;

/**
 * Build a routable road graph from Overpass JSON: ways are split at every
 * node they share, and only the largest connected network is kept (so a
 * point never snaps onto an island).
 */
export function buildRoadGraph(
  osm: OsmData,
  options: { keepLargestComponent?: boolean } = {},
): RoadGraph {
  const coords = new Map<number, LngLat>();
  for (const el of osm.elements) if (el.type === 'node') coords.set(el.id, [el.lon, el.lat]);
  const ways = osm.elements.filter(
    (el): el is OsmWay =>
      el.type === 'way' &&
      Array.isArray(el.nodes) &&
      el.nodes.length >= 2 &&
      !!el.tags &&
      roadClassOf(el.tags) !== null &&
      isAccessible(el.tags),
  );
  const uses = new Map<number, number>();
  for (const w of ways) {
    w.nodes.forEach((id, i) => {
      const end = i === 0 || i === w.nodes.length - 1 ? 2 : 1;
      uses.set(id, (uses.get(id) ?? 0) + end);
    });
  }
  const nodeIndex = new Map<number, number>();
  const nodes: LngLat[] = [];
  const indexOf = (id: number) => {
    let idx = nodeIndex.get(id);
    if (idx === undefined) {
      const c = coords.get(id) as LngLat;
      idx = nodes.length;
      nodes.push([round6(c[0]), round6(c[1])]);
      nodeIndex.set(id, idx);
    }
    return idx;
  };
  let edges: RegionEdge[] = [];
  for (const w of ways) {
    const tags = w.tags as OsmTags;
    const cls = roadClassOf(tags) as RoadClass;
    const ids = w.nodes.filter((id) => coords.has(id));
    if (ids.length < 2) continue;
    let startId = ids[0] as number;
    let line: LngLat[] = [coords.get(startId) as LngLat];
    for (let i = 1; i < ids.length; i++) {
      const id = ids[i] as number;
      line.push(coords.get(id) as LngLat);
      const isGraphNode = (uses.get(id) ?? 0) >= 2 || i === ids.length - 1;
      if (!isGraphNode) continue;
      const len = lineLength(line);
      if (len > 0.5 || startId !== id) {
        const edge: RegionEdge = {
          a: indexOf(startId),
          b: indexOf(id),
          g: encodePolyline(line),
          len: Math.round(len * 10) / 10,
          c: cls,
        };
        const surface = surfaceOf(tags);
        if (surface) edge.s = surface;
        if (tags.name) edge.n = tags.name;
        if (tags.ref) edge.r = tags.ref;
        const oneway = onewayOf(tags);
        if (oneway) edge.o = oneway;
        if (isBridge(tags)) edge.br = 1;
        const sp = parseSpeedKmh(tags.maxspeed);
        if (sp) edge.sp = Math.round(sp);
        const lim = limitsOf(tags);
        if (lim) edge.lim = lim;
        edge.w = w.id;
        edges.push(edge);
      }
      startId = id;
      line = [coords.get(id) as LngLat];
    }
  }

  let droppedEdges = 0;
  let finalNodes = nodes;
  if (options.keepLargestComponent !== false && edges.length) {
    const parent = nodes.map((_, i) => i);
    const find = (x: number): number => {
      while (parent[x] !== x) {
        parent[x] = parent[parent[x] as number] as number;
        x = parent[x] as number;
      }
      return x;
    };
    for (const e of edges) {
      const ra = find(e.a);
      const rb = find(e.b);
      if (ra !== rb) parent[ra] = rb;
    }
    const size = new Map<number, number>();
    for (const e of edges) size.set(find(e.a), (size.get(find(e.a)) ?? 0) + e.len);
    let bestRoot = -1;
    let bestSize = -1;
    for (const [root, s] of size) if (s > bestSize) [bestRoot, bestSize] = [root, s];
    const kept = edges.filter((e) => find(e.a) === bestRoot);
    droppedEdges = edges.length - kept.length;
    const remap = new Map<number, number>();
    finalNodes = [];
    const map = (i: number) => {
      let j = remap.get(i);
      if (j === undefined) {
        j = finalNodes.length;
        finalNodes.push(nodes[i] as LngLat);
        remap.set(i, j);
      }
      return j;
    };
    edges = kept.map((e) => ({ ...e, a: map(e.a), b: map(e.b) }));
  }
  return {
    nodes: finalNodes,
    edges,
    stats: { ways: ways.length, edges: edges.length, nodes: finalNodes.length, droppedEdges },
  };
}

/** Points of interest for trips: grain elevators, farmsteads, towns. */
export function placesFromOsm(osm: OsmData): RegionPlace[] {
  const coords = new Map<number, LngLat>();
  for (const el of osm.elements) if (el.type === 'node') coords.set(el.id, [el.lon, el.lat]);
  const places: RegionPlace[] = [];
  for (const el of osm.elements) {
    const tags = el.tags;
    if (!tags) continue;
    let kind: PlaceKind | null = null;
    const label = `${tags.name ?? ''} ${tags.operator ?? ''}`;
    if (['town', 'village', 'hamlet', 'city'].includes(tags.place ?? '') && el.type === 'node')
      kind = 'town';
    else if (
      tags.man_made === 'silo' ||
      tags.building === 'silo' ||
      tags.building === 'grain_silo'
    ) {
      kind = /co-?op|elevator|grain|cooperative|ag |agri|farmers/i.test(label) ? 'elevator' : 'bin';
    } else if (tags.landuse === 'farmyard' && tags.name) kind = 'farmstead';
    if (!kind) continue;
    let point: LngLat | undefined;
    if (el.type === 'node') point = [el.lon, el.lat];
    else if (el.center) point = [el.center.lon, el.center.lat];
    else if (el.type === 'way') {
      const ring = el.nodes.map((id) => coords.get(id)).filter((c): c is LngLat => !!c);
      if (ring.length) point = ringCentroid(ring);
    }
    if (!point) continue;
    const name =
      tags.name ??
      (kind === 'elevator'
        ? (tags.operator ?? 'Grain elevator')
        : kind === 'bin'
          ? 'Grain bins'
          : 'Farmstead');
    places.push({
      id: `osm-${el.type}-${el.id}`,
      kind,
      name,
      lon: round6(point[0]),
      lat: round6(point[1]),
    });
  }
  // Bins without a name are numerous: keep named ones and elevators, plus towns and farmsteads.
  return places.filter((p) => p.kind !== 'bin' || !p.name.startsWith('Grain bins'));
}

/** Rivers and streams for map context. */
export function waterFromOsm(osm: OsmData): RegionWater[] {
  const coords = new Map<number, LngLat>();
  for (const el of osm.elements) if (el.type === 'node') coords.set(el.id, [el.lon, el.lat]);
  const out: RegionWater[] = [];
  for (const el of osm.elements) {
    if (el.type !== 'way' || !el.tags) continue;
    const kind = el.tags.waterway as RegionWater['kind'] | undefined;
    const isLake = el.tags.natural === 'water';
    if (!isLake && !['river', 'stream', 'canal'].includes(kind ?? '')) continue;
    const line = el.nodes.map((id) => coords.get(id)).filter((c): c is LngLat => !!c);
    if (line.length < 2) continue;
    const w: RegionWater = {
      kind: isLake ? 'lake' : (kind as RegionWater['kind']),
      g: encodePolyline(line),
    };
    if (el.tags.name) w.name = el.tags.name;
    out.push(w);
  }
  return out;
}

/** Railway lines for map context. */
export function railFromOsm(osm: OsmData): RegionRail[] {
  const coords = new Map<number, LngLat>();
  for (const el of osm.elements) if (el.type === 'node') coords.set(el.id, [el.lon, el.lat]);
  const out: RegionRail[] = [];
  for (const el of osm.elements) {
    if (el.type !== 'way' || el.tags?.railway !== 'rail') continue;
    const line = el.nodes.map((id) => coords.get(id)).filter((c): c is LngLat => !!c);
    if (line.length < 2) continue;
    const r: RegionRail = { g: encodePolyline(line) };
    if (el.tags.name) r.name = el.tags.name;
    out.push(r);
  }
  return out;
}
