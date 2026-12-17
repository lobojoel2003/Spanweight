/**
 * Prairie Bend County: a fictional, deterministic demonstration region.
 *
 * Everything here is made up — roads, creeks, bridges, farms and their
 * inspection records. It is generated as OpenStreetMap-style elements and
 * NBI-format rows, then fed through exactly the same pipeline as real data
 * (parseNbiRecord → buildRegion), so the demo exercises the real code path.
 */
import { NBI_COLUMNS, parseNbiRecord, shortTonsToKg, type NbiFields } from '@spanweight/clearance';
import {
  buildRegion,
  encodePolyline,
  type Advisory,
  type LngLat,
  type OsmElement,
  type OsmTags,
  type RegionFile,
  type RegionLandcover,
  type RegionPlace,
  type RegionWater,
} from '@spanweight/router';

// --- Deterministic randomness -----------------------------------------------

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// --- Grid ---------------------------------------------------------------------

/** One survey mile in degrees at this latitude. */
const LON0 = -94.985;
const LAT0 = 41.735;
const MILE_LAT = 1609.344 / 110574;
const MILE_LON = 1609.344 / (111320 * Math.cos((LAT0 * Math.PI) / 180));
const COLS = 9; // north–south avenues
const ROWS = 7; // east–west streets

/** Grid units (i east, j south, in miles) to [lon, lat]. */
const P = (i: number, j: number): LngLat => [
  Math.round((LON0 + i * MILE_LON) * 1e6) / 1e6,
  Math.round((LAT0 - j * MILE_LAT) * 1e6) / 1e6,
];

const AVENUES = [
  'Juniper',
  'Kestrel',
  'Lark',
  'Meadow',
  'Nighthawk',
  'Oriole',
  'Pheasant',
  'Quail',
  'Raven',
];
const STREETS = ['170th', '180th', '190th', '200th', '210th', '220th', '230th'];

type Surface = 'gravel' | 'asphalt' | 'dirt';
interface RoadSpec {
  name: string;
  highway: string;
  surface: Surface;
  ref?: string;
  maxspeed?: string;
}

function avenue(i: number): RoadSpec {
  const name = `${AVENUES[i]} Avenue`;
  if (i === 3)
    return { name, highway: 'tertiary', surface: 'asphalt', ref: 'N16', maxspeed: '55 mph' };
  if (i === 6)
    return {
      name: 'Highway 410',
      highway: 'primary',
      surface: 'asphalt',
      ref: 'IA 410',
      maxspeed: '55 mph',
    };
  return { name, highway: 'unclassified', surface: 'gravel' };
}

function street(j: number): RoadSpec {
  const name = `${STREETS[j]} Street`;
  if (j === 3)
    return { name, highway: 'tertiary', surface: 'asphalt', ref: 'F32', maxspeed: '55 mph' };
  return { name, highway: 'unclassified', surface: 'gravel' };
}

/** Grid segments with no road, or a minimum-maintenance dirt road. */
const MISSING = new Set(['v:0:1', 'h:1:7', 'v:8:2', 'h:5:0']);
const LEVEL_B = new Set(['v:8:4', 'h:6:2', 'v:2:5']);

// --- Creeks -------------------------------------------------------------------

interface Creek {
  name: string;
  kind: RegionWater['kind'];
  line: LngLat[];
}

function meander(points: [number, number][], rand: () => number, amp: number): LngLat[] {
  const out: LngLat[] = [];
  for (let k = 0; k < points.length - 1; k++) {
    const [x0, y0] = points[k] as [number, number];
    const [x1, y1] = points[k + 1] as [number, number];
    const len = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.max(4, Math.round(len / 0.05));
    const nx = -(y1 - y0) / len;
    const ny = (x1 - x0) / len;
    const phase = rand() * Math.PI * 2;
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const wobble =
        Math.sin(t * Math.PI * 2 * (1 + len) + phase) * amp * Math.sin(t * Math.PI + 0.3);
      out.push(P(x0 + (x1 - x0) * t + nx * wobble, y0 + (y1 - y0) * t + ny * wobble));
    }
  }
  const last = points[points.length - 1] as [number, number];
  out.push(P(last[0], last[1]));
  return out;
}

function creeks(rand: () => number): Creek[] {
  return [
    {
      name: 'Willow Creek',
      kind: 'river',
      line: meander(
        [
          [0.55, -0.35],
          [1.45, 1.25],
          [2.55, 1.95],
          [3.5, 2.65],
          [4.6, 2.55],
          [5.45, 3.05],
          [6.55, 3.55],
          [7.3, 4.85],
          [8.45, 6.4],
        ],
        rand,
        0.07,
      ),
    },
    {
      name: 'Elk Run',
      kind: 'stream',
      line: meander(
        [
          [7.85, -0.35],
          [7.35, 0.8],
          [6.75, 1.75],
          [6.45, 2.45],
          [5.9, 2.85],
          [5.45, 3.05],
        ],
        rand,
        0.05,
      ),
    },
    {
      name: 'Mud Branch',
      kind: 'stream',
      line: meander(
        [
          [0.2, 6.35],
          [1.1, 5.45],
          [2.2, 4.6],
          [3.2, 4.25],
        ],
        rand,
        0.04,
      ),
    },
  ];
}

/** Intersection of segment ab with cd as fraction t along ab, or null. */
function intersect(a: LngLat, b: LngLat, c: LngLat, d: LngLat): number | null {
  const r = [b[0] - a[0], b[1] - a[1]];
  const s = [d[0] - c[0], d[1] - c[1]];
  const den = (r[0] as number) * (s[1] as number) - (r[1] as number) * (s[0] as number);
  if (Math.abs(den) < 1e-15) return null;
  const qp = [c[0] - a[0], c[1] - a[1]];
  const t = ((qp[0] as number) * (s[1] as number) - (qp[1] as number) * (s[0] as number)) / den;
  const u = ((qp[0] as number) * (r[1] as number) - (qp[1] as number) * (r[0] as number)) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null;
}

// --- Bridge catalogue ------------------------------------------------------------

interface BridgeType {
  label: string;
  /** Item 41. */
  status: string;
  kind: string;
  type: string;
  year: number;
  rebuilt?: number;
  spanM: number;
  spans: number;
  widthM: number;
  /** Operating / inventory rating, metric tonnes (MS18). */
  op: number;
  inv: number;
  method?: string;
  postingEval: number;
  deck: string;
  sup: string;
  sub: string;
  /** Posted limit on the sign, short tons (tagged as maxweight). */
  postedTons?: number;
  vertClearM?: number;
  bridgeLengthM: number;
}

const MODERN: BridgeType = {
  label: 'prestressed concrete beam',
  status: 'A',
  kind: '5',
  type: '02',
  year: 2009,
  spanM: 24.4,
  spans: 3,
  widthM: 10.4,
  op: 72.5,
  inv: 50.2,
  method: '1',
  postingEval: 5,
  deck: '8',
  sup: '8',
  sub: '7',
  bridgeLengthM: 70,
};

/** Bridges on named crossings tell the demo's story; the rest come from FALLBACK. */
const STORY: Record<string, BridgeType> = {
  // The shortest way from Creek Bottom to the home bins: an old pony truss.
  'Nighthawk Avenue|Willow Creek': {
    label: 'steel pony truss',
    status: 'P',
    kind: '3',
    type: '10',
    year: 1928,
    spanM: 27.4,
    spans: 1,
    widthM: 4.9,
    op: 11.8,
    inv: 7.1,
    method: '2',
    postingEval: 0,
    deck: '5',
    sup: '4',
    sub: '5',
    postedTons: 10,
    bridgeLengthM: 30,
  },
  // A timber bridge the county embargoed after its last inspection (advisory).
  'Oriole Avenue|Willow Creek': {
    label: 'timber stringer',
    status: 'P',
    kind: '7',
    type: '02',
    year: 1956,
    spanM: 7.6,
    spans: 4,
    widthM: 6.1,
    op: 20.9,
    inv: 12.6,
    method: '2',
    postingEval: 1,
    deck: '5',
    sup: '5',
    sub: '4',
    postedTons: 18,
    bridgeLengthM: 32,
  },
  // Closed: a thru truss waiting on replacement.
  'Kestrel Avenue|Willow Creek': {
    label: 'steel thru truss',
    status: 'K',
    kind: '3',
    type: '10',
    year: 1912,
    spanM: 36.6,
    spans: 1,
    widthM: 4.3,
    op: 0,
    inv: 0,
    method: '0',
    postingEval: 0,
    deck: '3',
    sup: '2',
    sub: '4',
    vertClearM: 4.3,
    bridgeLengthM: 38,
  },
  // Narrow but strong: fine for a grain cart, too tight for a combine on its header cart.
  'Raven Avenue|Willow Creek': {
    label: 'concrete slab',
    status: 'A',
    kind: '1',
    type: '01',
    year: 1961,
    spanM: 9.1,
    spans: 3,
    widthM: 4.1,
    op: 49.8,
    inv: 32.4,
    method: '1',
    postingEval: 5,
    deck: '6',
    sup: '6',
    sub: '6',
    bridgeLengthM: 28,
  },
  '190th Street|Elk Run': {
    label: 'steel stringer',
    status: 'P',
    kind: '3',
    type: '02',
    year: 1949,
    spanM: 12.2,
    spans: 2,
    widthM: 6.4,
    op: 24.1,
    inv: 14.5,
    method: '2',
    postingEval: 2,
    deck: '5',
    sup: '5',
    sub: '6',
    postedTons: 20,
    bridgeLengthM: 26,
  },
};

const FALLBACK: BridgeType[] = [
  {
    label: 'concrete slab',
    status: 'A',
    kind: '1',
    type: '01',
    year: 1972,
    spanM: 10.4,
    spans: 3,
    widthM: 7.9,
    op: 44.6,
    inv: 27.2,
    method: '1',
    postingEval: 5,
    deck: '6',
    sup: '6',
    sub: '6',
    bridgeLengthM: 32,
  },
  {
    label: 'precast concrete slab',
    status: 'A',
    kind: '5',
    type: '01',
    year: 2016,
    spanM: 15.2,
    spans: 2,
    widthM: 9.1,
    op: 63.1,
    inv: 44.4,
    method: '1',
    postingEval: 5,
    deck: '8',
    sup: '8',
    sub: '8',
    bridgeLengthM: 31,
  },
  {
    label: 'steel stringer',
    status: 'A',
    kind: '3',
    type: '02',
    year: 1964,
    rebuilt: 1994,
    spanM: 13.7,
    spans: 3,
    widthM: 7.3,
    op: 41.2,
    inv: 24.7,
    method: '2',
    postingEval: 5,
    deck: '6',
    sup: '5',
    sub: '6',
    bridgeLengthM: 42,
  },
];

// --- Generation -------------------------------------------------------------------

export interface DemoOutput {
  region: RegionFile;
  /** The same bridges as NBI-format rows (handy for testing the parser). */
  nbiRows: Record<string, string>[];
}

export function buildDemoRegion(builtAt = '2026-12-01T00:00:00Z'): DemoOutput {
  const rand = mulberry32(20260917);
  const elements: OsmElement[] = [];
  let nextId = 1;
  const nodeAt = new Map<string, number>();
  const node = (p: LngLat): number => {
    const key = `${p[0].toFixed(6)},${p[1].toFixed(6)}`;
    let id = nodeAt.get(key);
    if (id === undefined) {
      id = nextId++;
      nodeAt.set(key, id);
      elements.push({ type: 'node', id, lon: p[0], lat: p[1] });
    }
    return id;
  };
  const way = (nodes: number[], tags: OsmTags) => {
    elements.push({ type: 'way', id: nextId++, nodes, tags });
  };

  const water = creeks(rand);
  const nbiRows: Record<string, string>[] = [];
  let fallbackIndex = 0;
  let structureCount = 0;

  const addRoadSegment = (a: LngLat, b: LngLat, spec: RoadSpec, extra: OsmTags = {}) => {
    const tags: OsmTags = {
      highway: spec.highway,
      name: spec.name,
      surface: spec.surface,
      ...extra,
    };
    if (spec.ref) tags.ref = spec.ref;
    if (spec.maxspeed) tags.maxspeed = spec.maxspeed;
    // Find creek crossings along this segment.
    const crossings: { t: number; creek: Creek }[] = [];
    for (const creek of water) {
      for (let k = 0; k < creek.line.length - 1; k++) {
        const t = intersect(a, b, creek.line[k] as LngLat, creek.line[k + 1] as LngLat);
        if (t !== null) crossings.push({ t, creek });
      }
    }
    crossings.sort((x, y) => x.t - y.t);
    const segLenM = Math.hypot(
      (b[0] - a[0]) * 111320 * Math.cos((LAT0 * Math.PI) / 180),
      (b[1] - a[1]) * 110574,
    );
    let fromId = node(a);
    for (const c of crossings) {
      const key = `${spec.name}|${c.creek.name}`;
      const paved = spec.surface === 'asphalt';
      const type =
        STORY[key] ??
        (paved ? MODERN : (FALLBACK[fallbackIndex++ % FALLBACK.length] as BridgeType));
      const half = type.bridgeLengthM / 2 / segLenM;
      const t0 = Math.max(0.001, c.t - half);
      const t1 = Math.min(0.999, c.t + half);
      const p0: LngLat = [a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0];
      const p1: LngLat = [a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1];
      const id0 = node(p0);
      const id1 = node(p1);
      way([fromId, id0], tags);
      const bridgeTags: OsmTags = { ...tags, bridge: 'yes', layer: '1' };
      if (type.postedTons) bridgeTags.maxweight = `${type.postedTons} st`;
      way([id0, id1], bridgeTags);
      structureCount++;
      const mid: LngLat = [a[0] + (b[0] - a[0]) * c.t, a[1] + (b[1] - a[1]) * c.t];
      // NBI points are rarely exactly on the road: offset by a few metres.
      const jitter = () => (rand() - 0.5) * 0.00025;
      nbiRows.push(
        nbiRow(
          structureCount,
          type,
          spec,
          c.creek.name,
          [mid[0] + jitter(), mid[1] + jitter()],
          rand,
        ),
      );
      fromId = id1;
    }
    way([fromId, node(b)], tags);
  };

  // Grid roads.
  for (let i = 0; i < COLS; i++) {
    for (let j = 0; j < ROWS - 1; j++) {
      const key = `v:${i}:${j}`;
      if (MISSING.has(key)) continue;
      const spec = avenue(i);
      if (LEVEL_B.has(key)) {
        addRoadSegment(
          P(i, j),
          P(i, j + 1),
          { ...spec, surface: 'dirt' },
          { note: 'Level B road' },
        );
      } else addRoadSegment(P(i, j), P(i, j + 1), spec);
    }
  }
  for (let j = 0; j < ROWS; j++) {
    for (let i = 0; i < COLS - 1; i++) {
      const key = `h:${j}:${i}`;
      if (MISSING.has(key)) continue;
      const spec = street(j);
      if (LEVEL_B.has(key)) {
        addRoadSegment(
          P(i, j),
          P(i + 1, j),
          { ...spec, surface: 'dirt' },
          { note: 'Level B road' },
        );
      } else addRoadSegment(P(i, j), P(i + 1, j), spec);
    }
  }

  // The town of Oxbow: a few blocks west of the highway, south of 210th Street.
  const townX = [5.55, 5.78, 6];
  const townY = [4, 4.25, 4.45, 4.65, 4.85];
  const town: OsmTags = { highway: 'residential', surface: 'asphalt', maxspeed: '25 mph' };
  for (const [k, y] of townY.slice(1, 4).entries()) {
    way(
      townX.map((x) => node(P(x, y))),
      { ...town, name: `${['1st', '2nd', '3rd'][k]} Street` },
    );
  }
  for (const [k, x] of townX.slice(0, 2).entries()) {
    way(
      townY.map((y) => node(P(x, y))),
      { ...town, name: ['Elm Street', 'Main Street'][k] as string },
    );
  }
  splitWaysAt(elements, [P(6, 4.25), P(6, 4.45), P(6, 4.65), P(5.55, 4), P(5.78, 4)], node);

  // Farm lanes.
  way([node(P(4.62, 1)), node(P(4.62, 1.18)), node(P(4.7, 1.26))], {
    highway: 'service',
    name: 'Lindqvist Lane',
    surface: 'gravel',
  });
  splitWaysAt(elements, [P(4.62, 1)], node);
  way([node(P(2, 3.62)), node(P(2.2, 3.62))], {
    highway: 'service',
    name: 'Hoffmann Lane',
    surface: 'gravel',
  });
  splitWaysAt(elements, [P(2, 3.62)], node);
  // A gated field drive with narrow gate posts (a pinch point that is not a bridge).
  way([node(P(7, 2.55)), node(P(7.25, 2.55))], {
    highway: 'track',
    name: 'Bauer field drive',
    tracktype: 'grade2',
    maxwidth: "13'",
  });
  splitWaysAt(elements, [P(7, 2.55)], node);

  // Railroad on an embankment, over Raven Avenue with limited headroom.
  const railLine: LngLat[] = [P(-0.2, 4.15), P(5.5, 4.15), P(6.2, 4.12), P(8.4, 3.95), P(9.2, 3.9)];
  elements.push({
    type: 'way',
    id: nextId++,
    nodes: railLine.map((p) => node(p)),
    tags: { railway: 'rail', name: 'Prairie Central Railroad' },
  });
  const ravenUnderpass: OsmTags = {
    highway: 'unclassified',
    name: 'Raven Avenue',
    surface: 'gravel',
    maxheight: '13\'6"',
  };
  replaceSegment(elements, P(8, 3.92), P(8, 3.97), ravenUnderpass, node, [nextId++, nextId++]);

  // Culverts under fill (NBI structures that are not on a creek line).
  const culverts: [number, number, string][] = [
    [1, 2.35, 'Kestrel Avenue'],
    [2.4, 5, '220th Street'],
    [4, 5.6, 'Nighthawk Avenue'],
    [7, 0.3, 'Quail Avenue'],
  ];
  for (const [i, j, road] of culverts) {
    structureCount++;
    nbiRows.push(culvertRow(structureCount, road, P(i, j), rand, structureCount % 2 === 0));
  }

  const osm = { elements };
  const nbi: NbiFields[] = nbiRows.map((r) => parseNbiRecord(r));

  const { region } = buildRegion({
    id: 'demo',
    name: 'Prairie Bend County (demo)',
    description:
      'A made-up Iowa-style county for trying Spanweight. Roads, creeks, farms and every bridge record are fictional.',
    fictional: true,
    basemap: false,
    osm,
    nbi,
    places: places(),
    water: water.map((c) => ({ name: c.name, kind: c.kind, g: encodePolyline(c.line) })),
    includeOsmWater: false,
    sources: [
      {
        name: 'Fictional demonstration data',
        note: 'Generated by tools/data/src/demoRegion.ts. Not real roads, bridges or inspection records.',
      },
    ],
    builtAt,
  });
  region.zoom = 12.4;
  region.landcover = landcover(rand, water);
  region.advisories = advisories(region);
  return { region, nbiRows };
}

/** Insert nodes into existing road ways where they pass through given points. */
function splitWaysAt(elements: OsmElement[], points: LngLat[], node: (p: LngLat) => number) {
  for (const p of points) {
    const id = node(p);
    for (const el of elements) {
      if (el.type !== 'way' || !el.tags?.highway || el.nodes.includes(id)) continue;
      for (let k = 0; k < el.nodes.length - 1; k++) {
        const a = coordOf(elements, el.nodes[k] as number);
        const b = coordOf(elements, el.nodes[k + 1] as number);
        if (!a || !b) continue;
        if (onSegment(p, a, b)) {
          el.nodes.splice(k + 1, 0, id);
          break;
        }
      }
    }
  }
}

function replaceSegment(
  elements: OsmElement[],
  p0: LngLat,
  p1: LngLat,
  tags: OsmTags,
  node: (p: LngLat) => number,
  ids: [number, number],
) {
  const id0 = node(p0);
  const id1 = node(p1);
  splitWaysAt(elements, [p0, p1], node);
  // Split the containing way into before / restricted / after.
  for (const el of elements) {
    if (el.type !== 'way' || !el.tags?.highway) continue;
    const i0 = el.nodes.indexOf(id0);
    const i1 = el.nodes.indexOf(id1);
    if (i0 < 0 || i1 < 0) continue;
    const lo = Math.min(i0, i1);
    const hi = Math.max(i0, i1);
    const after = el.nodes.slice(hi);
    elements.push({ type: 'way', id: ids[0], nodes: el.nodes.slice(lo, hi + 1), tags });
    elements.push({ type: 'way', id: ids[1], nodes: after, tags: { ...el.tags } });
    el.nodes = el.nodes.slice(0, lo + 1);
    break;
  }
}

function coordOf(elements: OsmElement[], id: number): LngLat | null {
  for (const el of elements) if (el.type === 'node' && el.id === id) return [el.lon, el.lat];
  return null;
}

function onSegment(p: LngLat, a: LngLat, b: LngLat): boolean {
  const cross = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  if (Math.abs(cross) > 1e-10) return false;
  const dot = (p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1]);
  const len2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2;
  return dot > 1e-14 && dot < len2 - 1e-14;
}

const pad = (n: number, width: number) => String(n).padStart(width, '0');

/** Degrees to NBI DDMMSSss / DDDMMSSss. */
function nbiCoord(deg: number, width: number): string {
  const d = Math.abs(deg);
  const dd = Math.floor(d);
  const mm = Math.floor((d - dd) * 60);
  const ss = Math.round(((d - dd) * 60 - mm) * 6000);
  return `${pad(dd, width - 6)}${pad(mm, 2)}${pad(ss, 4)}`;
}

function nbiRow(
  n: number,
  t: BridgeType,
  road: RoadSpec,
  creek: string,
  at: LngLat,
  rand: () => number,
): Record<string, string> {
  const C = NBI_COLUMNS;
  const month = 1 + Math.floor(rand() * 12);
  const year = t.status === 'K' ? 25 : 24 + Math.floor(rand() * 2);
  const facility =
    road.ref && road.highway === 'primary'
      ? road.ref
      : road.name.toUpperCase().replace('STREET', 'ST').replace('AVENUE', 'AVE');
  return {
    [C.stateCode]: '19',
    [C.structureNumber]: `PB${pad(n, 4)}`,
    [C.recordType]: '1',
    [C.countyCode]: '999',
    [C.featuresIntersected]: creek.toUpperCase(),
    [C.facilityCarried]: facility,
    [C.location]: `${(0.4 + rand() * 2).toFixed(1)} MI FROM OXBOW`,
    [C.latitude]: nbiCoord(at[1], 8),
    [C.longitude]: nbiCoord(at[0], 9),
    [C.owner]: road.highway === 'primary' ? '01' : '02',
    [C.yearBuilt]: String(t.year),
    [C.yearReconstructed]: t.rebuilt ? String(t.rebuilt) : '0000',
    [C.averageDailyTraffic]: String(
      road.highway === 'primary'
        ? 1850
        : road.surface === 'asphalt'
          ? 420
          : 25 + Math.floor(rand() * 60),
    ),
    [C.designLoad]: t.year > 2000 ? '6' : t.year > 1960 ? '5' : '0',
    [C.approachWidthM]: (t.widthM + 0.6).toFixed(1),
    [C.statusCode]: t.status,
    [C.structureKind]: t.kind,
    [C.structureType]: t.type,
    [C.mainSpans]: pad(t.spans, 3),
    [C.maxSpanM]: t.spanM.toFixed(1),
    [C.structureLengthM]: t.bridgeLengthM.toFixed(1),
    [C.roadwayWidthM]: t.widthM.toFixed(1),
    [C.deckWidthM]: (t.widthM + 0.8).toFixed(1),
    [C.minVerticalClearanceM]: (t.vertClearM ?? 99.99).toFixed(2),
    [C.deckCondition]: t.deck,
    [C.superstructureCondition]: t.sup,
    [C.substructureCondition]: t.sub,
    [C.culvertCondition]: 'N',
    [C.operatingMethod]: t.method ?? '1',
    [C.operatingRating]: t.op.toFixed(1),
    [C.inventoryMethod]: t.method ?? '1',
    [C.inventoryRating]: t.inv.toFixed(1),
    [C.postingEvaluation]: String(t.postingEval),
    [C.inspectionDate]: `${pad(month, 2)}${pad(year, 2)}`,
  };
}

function culvertRow(
  n: number,
  road: string,
  at: LngLat,
  rand: () => number,
  shallow: boolean,
): Record<string, string> {
  const C = NBI_COLUMNS;
  return {
    [C.stateCode]: '19',
    [C.structureNumber]: `PB${pad(n, 4)}`,
    [C.recordType]: '1',
    [C.countyCode]: '999',
    [C.featuresIntersected]: 'DRAINAGE',
    [C.facilityCarried]: road.toUpperCase().replace('STREET', 'ST').replace('AVENUE', 'AVE'),
    [C.location]: 'RURAL',
    [C.latitude]: nbiCoord(at[1] + (rand() - 0.5) * 0.0002, 8),
    [C.longitude]: nbiCoord(at[0] + (rand() - 0.5) * 0.0002, 9),
    [C.owner]: '02',
    [C.yearBuilt]: String(1966 + Math.floor(rand() * 40)),
    [C.yearReconstructed]: '0000',
    [C.averageDailyTraffic]: String(30 + Math.floor(rand() * 50)),
    [C.statusCode]: 'A',
    [C.structureKind]: '1',
    [C.structureType]: '19',
    [C.mainSpans]: '002',
    [C.maxSpanM]: '3.0',
    [C.structureLengthM]: '7.3',
    [C.roadwayWidthM]: '0.0',
    [C.deckWidthM]: '0.0',
    [C.minVerticalClearanceM]: '99.99',
    [C.deckCondition]: 'N',
    [C.superstructureCondition]: 'N',
    [C.substructureCondition]: 'N',
    [C.culvertCondition]: shallow ? '6' : '7',
    [C.operatingMethod]: '1',
    [C.operatingRating]: shallow ? '54.4' : '99.9',
    [C.inventoryMethod]: '1',
    [C.inventoryRating]: shallow ? '32.6' : '99.9',
    [C.postingEvaluation]: '5',
    [C.inspectionDate]: `0${1 + Math.floor(rand() * 9)}24`,
  };
}

/**
 * A quarter-section field (origin i, j in miles) inset from the roads, with
 * its gate on the named side, which must be a road.
 */
function field(
  id: string,
  name: string,
  i: number,
  j: number,
  gate: 'n' | 's' | 'e' | 'w',
): RegionPlace {
  const inset = 0.03;
  const ring: LngLat[] = [
    P(i + inset, j + inset),
    P(i + 0.5 - inset, j + inset),
    P(i + 0.5 - inset, j + 0.5 - inset),
    P(i + inset, j + 0.5 - inset),
    P(i + inset, j + inset),
  ];
  const c = P(i + 0.25, j + 0.25);
  const access: LngLat =
    gate === 'n'
      ? P(i + 0.25, j)
      : gate === 's'
        ? P(i + 0.25, j + 0.5)
        : gate === 'e'
          ? P(i + 0.5, j + 0.25)
          : P(i, j + 0.25);
  return { id, kind: 'field', name, lon: c[0], lat: c[1], outline: encodePolyline(ring), access };
}

function places(): RegionPlace[] {
  const home = P(4.7, 1.27);
  const hoffmann = P(2.2, 3.62);
  const coop = P(6.12, 4.32);
  const oxbow = P(5.78, 4.45);
  return [
    {
      id: 'home-bins',
      kind: 'bin',
      name: 'Lindqvist home bins',
      lon: home[0],
      lat: home[1],
      access: P(4.7, 1.26),
    },
    {
      id: 'hoffmann-bins',
      kind: 'bin',
      name: 'Hoffmann bin site',
      lon: hoffmann[0],
      lat: hoffmann[1],
    },
    {
      id: 'coop',
      kind: 'elevator',
      name: 'Prairie Bend Co-op elevator',
      lon: coop[0],
      lat: coop[1],
      access: P(6, 4.32),
    },
    { id: 'oxbow', kind: 'town', name: 'Oxbow', lon: oxbow[0], lat: oxbow[1] },
    field('creek-bottom', 'Creek Bottom', 4, 2.5, 's'),
    field('north-80', 'North 80', 4, 0.5, 's'),
    field('river-quarter', 'River Quarter', 6.5, 3.5, 'e'),
    field('south-farm', 'South farm', 3, 5, 'n'),
    field('elk-run-ground', 'Elk Run ground', 7, 1, 'w'),
    field('hilltop', 'Hilltop 160', 1, 1, 'n'),
    field('miller-rented', 'Miller rented ground', 2, 4, 'w'),
  ];
}

function landcover(rand: () => number, creekList: Creek[]): RegionLandcover[] {
  const out: RegionLandcover[] = [];
  const inset = 0.012;
  for (let i = 0; i < COLS - 1; i++)
    for (let j = 0; j < ROWS - 1; j++)
      for (const [di, dj] of [
        [0, 0],
        [0.5, 0],
        [0, 0.5],
        [0.5, 0.5],
      ] as const) {
        const x = i + di;
        const y = j + dj;
        if (x >= 5.5 && x < 6 && y >= 4 && y < 5) continue; // town
        const r = rand();
        const kind: RegionLandcover['kind'] = r < 0.08 ? 'pasture' : 'crop';
        const ring = [
          P(x + inset, y + inset),
          P(x + 0.5 - inset, y + inset),
          P(x + 0.5 - inset, y + 0.5 - inset),
          P(x + inset, y + 0.5 - inset),
          P(x + inset, y + inset),
        ];
        out.push({ kind, g: encodePolyline(ring) });
      }
  // Timber along the creeks.
  for (const creek of creekList) {
    const width = creek.kind === 'river' ? 0.045 : 0.03;
    const left: LngLat[] = [];
    const right: LngLat[] = [];
    for (let k = 0; k < creek.line.length; k += 2) {
      const p = creek.line[k] as LngLat;
      const q = (creek.line[Math.min(k + 2, creek.line.length - 1)] ?? p) as LngLat;
      const prev = (creek.line[Math.max(k - 2, 0)] ?? p) as LngLat;
      const dx = (q[0] - prev[0]) / MILE_LON;
      const dy = (q[1] - prev[1]) / MILE_LAT;
      const len = Math.hypot(dx, dy) || 1;
      const nx = (-dy / len) * width;
      const ny = (dx / len) * width;
      left.push([p[0] + nx * MILE_LON, p[1] + ny * MILE_LAT]);
      right.push([p[0] - nx * MILE_LON, p[1] - ny * MILE_LAT]);
    }
    const ring = [...left, ...right.reverse()];
    ring.push(ring[0] as LngLat);
    out.push({ kind: 'woods', g: encodePolyline(ring) });
  }
  const town = [P(5.5, 3.97), P(6.05, 3.97), P(6.05, 4.9), P(5.5, 4.9), P(5.5, 3.97)];
  out.push({ kind: 'town', g: encodePolyline(town) });
  return out;
}

function advisories(region: RegionFile): Advisory[] {
  const out: Advisory[] = [];
  const timber = region.structures.find(
    (s) => s.nbi?.facilityCarried === 'ORIOLE AVE' && s.nbi.featuresIntersected === 'WILLOW CREEK',
  );
  if (timber) {
    out.push({
      id: 'demo-embargo-oriole',
      regionId: region.id,
      target: { kind: 'structure', id: timber.id },
      type: 'embargo',
      grossKg: Math.round(shortTonsToKg(12)),
      reason: 'Pile section loss found at the fall inspection',
      issuedBy: 'Prairie Bend County Engineer',
      from: '2026-10-20',
      createdAt: '2026-10-20T15:00:00Z',
    });
  }
  // Culvert replacement on 220th Street between Meadow and Nighthawk.
  const [tx, ty] = P(3.5, 5);
  const target = region.edges.findIndex((e) => {
    if (e.n !== '220th Street') return false;
    const a = [region.nodes[2 * e.a] ?? 0, region.nodes[2 * e.a + 1] ?? 0];
    const b = [region.nodes[2 * e.b] ?? 0, region.nodes[2 * e.b + 1] ?? 0];
    return (
      Math.abs((a[1] as number) - ty) < 1e-5 &&
      Math.min(a[0] as number, b[0] as number) < tx &&
      Math.max(a[0] as number, b[0] as number) > tx
    );
  });
  if (target >= 0) {
    out.push({
      id: 'demo-closure-220th',
      regionId: region.id,
      target: {
        kind: 'edge',
        edge: target,
        ...(region.edges[target]?.w ? { way: region.edges[target]?.w } : {}),
      },
      type: 'closure',
      reason: 'Culvert replacement',
      issuedBy: 'Prairie Bend County Engineer',
      from: '2026-11-02',
      createdAt: '2026-11-02T14:00:00Z',
    });
  }
  return out;
}
