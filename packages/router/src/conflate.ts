/**
 * Join National Bridge Inventory records to the OpenStreetMap road graph.
 *
 * NBI coordinates are often tens of metres (sometimes more) from the bridge,
 * so a record is matched to a nearby edge using three signals: distance,
 * whether the edge is tagged as a bridge, and whether the NBI "facility
 * carried" name agrees with the road's name or route number.
 */
import type { NbiFields } from '@spanweight/clearance';
import type { RegionGraph, RegionStructure } from './region.js';

const SYNONYMS: Record<string, string> = {
  STREET: 'ST',
  AVENUE: 'AVE',
  AV: 'AVE',
  ROAD: 'RD',
  HIGHWAY: 'HWY',
  COUNTY: 'CO',
  DRIVE: 'DR',
  LANE: 'LN',
  BOULEVARD: 'BLVD',
  ROUTE: 'RT',
  NORTH: 'N',
  SOUTH: 'S',
  EAST: 'E',
  WEST: 'W',
  IOWA: 'IA',
};

const STOP = new Set([
  'ST',
  'AVE',
  'RD',
  'HWY',
  'CO',
  'DR',
  'LN',
  'BLVD',
  'RT',
  'N',
  'S',
  'E',
  'W',
  'OVER',
  'THE',
  'OF',
  'AND',
  'US',
  'IA',
  'SR',
  'CR',
  'TWP',
  'TRAIL',
  'PLACE',
]);

/** Significant tokens of a road name: numbers and distinctive words. */
export function nameTokens(name: string | undefined): Set<string> {
  const out = new Set<string>();
  if (!name) return out;
  const words = name
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .map((w) => SYNONYMS[w] ?? w)
    .map((w) => w.replace(/^(\d+)(ST|ND|RD|TH)$/, '$1'));
  for (const w of words) {
    if (!w || STOP.has(w)) continue;
    if (/\d/.test(w) || w.length >= 3) out.add(w.replace(/^0+(?=\d)/, ''));
  }
  return out;
}

/** Do an NBI facility name and an OSM name/ref plausibly name the same road? */
export function namesMatch(
  nbiName: string | undefined,
  ...osmNames: (string | undefined)[]
): boolean {
  const a = nameTokens(nbiName);
  if (!a.size) return false;
  for (const name of osmNames) for (const t of nameTokens(name)) if (a.has(t)) return true;
  return false;
}

export interface ConflateOptions {
  /** Accept any edge this close, metres. */
  nearM?: number;
  /** Accept a bridge-tagged edge this close, metres. */
  bridgeM?: number;
  /** Accept a name-matching edge this close, metres. */
  nameM?: number;
}

export interface ConflateResult {
  structures: RegionStructure[];
  matched: { bridgeWay: number; name: number; nearest: number };
  unmatched: number;
}

/** Match NBI records (route-on-structure records with coordinates) to graph edges. */
export function conflateNbi(
  graph: RegionGraph,
  records: readonly NbiFields[],
  options: ConflateOptions = {},
): ConflateResult {
  const nearM = options.nearM ?? 30;
  const bridgeM = options.bridgeM ?? 120;
  const nameM = options.nameM ?? 200;
  const radius = Math.max(nearM, bridgeM, nameM);
  const result: ConflateResult = {
    structures: [],
    matched: { bridgeWay: 0, name: 0, nearest: 0 },
    unmatched: 0,
  };
  for (const rec of records) {
    if (rec.latitude === undefined || rec.longitude === undefined) continue;
    if (rec.recordType && rec.recordType !== '1') continue;
    const p: [number, number] = [rec.longitude, rec.latitude];
    let best: {
      score: number;
      edge: number;
      offset: number;
      distance: number;
      method: 'bridge-way' | 'name' | 'nearest';
    } | null = null;
    for (const c of graph.nearbyEdges(p, radius)) {
      const edge = graph.edge(c.edge);
      const bridge = edge.br === 1;
      const named = namesMatch(rec.facilityCarried, edge.n, edge.r);
      const ok =
        c.distanceM <= nearM ||
        (bridge && c.distanceM <= bridgeM) ||
        (named && c.distanceM <= nameM);
      if (!ok) continue;
      const score = c.distanceM - (bridge ? 60 : 0) - (named ? 80 : 0);
      if (!best || score < best.score) {
        best = {
          score,
          edge: c.edge,
          // On a bridge way the whole way is the structure: sit in its middle.
          offset: bridge ? (graph.edgeLen[c.edge] ?? 0) / 2 : c.offsetM,
          distance: c.distanceM,
          method: bridge ? 'bridge-way' : named ? 'name' : 'nearest',
        };
      }
    }
    const structure: RegionStructure = {
      id: rec.structureNumber,
      lon: Math.round(p[0] * 1e6) / 1e6,
      lat: Math.round(p[1] * 1e6) / 1e6,
      edge: best?.edge ?? -1,
      offset: best ? Math.round(best.offset * 10) / 10 : 0,
      nbi: rec,
    };
    if (best) {
      structure.match = { method: best.method, distanceM: Math.round(best.distance * 10) / 10 };
      if (best.method === 'bridge-way') result.matched.bridgeWay++;
      else if (best.method === 'name') result.matched.name++;
      else result.matched.nearest++;
    } else {
      result.unmatched++;
    }
    result.structures.push(structure);
  }
  return result;
}
