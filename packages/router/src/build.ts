/**
 * Assemble a region file from OpenStreetMap data and NBI records.
 */
import type { NbiFields } from '@spanweight/clearance';
import { conflateNbi } from './conflate.js';
import { bboxOf, type LngLat } from './geo.js';
import { buildRoadGraph, placesFromOsm, railFromOsm, waterFromOsm, type OsmData } from './osm.js';
import {
  REGION_FORMAT,
  REGION_VERSION,
  RegionGraph,
  type RegionFile,
  type RegionPlace,
  type RegionSource,
  type RegionStructure,
  type RegionWater,
} from './region.js';

export interface BuildRegionInput {
  id: string;
  name: string;
  description?: string;
  jurisdiction?: string;
  fictional?: boolean;
  basemap?: boolean;
  /** Clip NBI records (and the reported bounds) to [west, south, east, north]. */
  bbox?: [number, number, number, number];
  osm: OsmData;
  nbi?: readonly NbiFields[];
  places?: RegionPlace[];
  water?: RegionWater[];
  sources?: RegionSource[];
  builtAt?: string;
  /** Add towns, elevators and named farmsteads found in the OSM data (default true). */
  includeOsmPlaces?: boolean;
  /** Add rivers and streams found in the OSM data (default true). */
  includeOsmWater?: boolean;
}

export interface BuildReport {
  ways: number;
  nodes: number;
  edges: number;
  droppedEdges: number;
  nbiRecords: number;
  matched: { bridgeWay: number; name: number; nearest: number };
  unmatched: number;
  osmOnlyBridges: number;
  places: number;
}

const round6 = (v: number) => Math.round(v * 1e6) / 1e6;

export function buildRegion(input: BuildRegionInput): { region: RegionFile; report: BuildReport } {
  const road = buildRoadGraph(input.osm);
  const bbox = input.bbox ?? bboxOf(road.nodes);
  const region: RegionFile = {
    format: REGION_FORMAT,
    version: REGION_VERSION,
    id: input.id,
    name: input.name,
    bbox: bbox.map(round6) as [number, number, number, number],
    center: [round6((bbox[0] + bbox[2]) / 2), round6((bbox[1] + bbox[3]) / 2)],
    builtAt: input.builtAt ?? new Date().toISOString(),
    sources: input.sources ?? [],
    nodes: road.nodes.flatMap(([x, y]) => [round6(x), round6(y)]),
    edges: road.edges,
    structures: [],
    places: [],
  };
  if (input.description) region.description = input.description;
  if (input.jurisdiction) region.jurisdiction = input.jurisdiction;
  if (input.fictional) region.fictional = true;
  if (input.basemap !== undefined) region.basemap = input.basemap;

  const graph = new RegionGraph(region);
  const margin = 0.02;
  const records = (input.nbi ?? []).filter(
    (r) =>
      r.latitude !== undefined &&
      r.longitude !== undefined &&
      r.longitude >= bbox[0] - margin &&
      r.longitude <= bbox[2] + margin &&
      r.latitude >= bbox[1] - margin &&
      r.latitude <= bbox[3] + margin,
  );
  const conflated = conflateNbi(graph, records);
  const structures: RegionStructure[] = conflated.structures;

  // Signs on bridge ways belong to the structure, not the road.
  const byEdge = new Map<number, RegionStructure[]>();
  for (const s of structures) {
    if (s.edge < 0) continue;
    const list = byEdge.get(s.edge) ?? [];
    list.push(s);
    byEdge.set(s.edge, list);
  }
  let osmOnlyBridges = 0;
  region.edges.forEach((edge, i) => {
    if (edge.br !== 1) return;
    let onEdge = byEdge.get(i)?.filter((s) => s.match?.method === 'bridge-way') ?? [];
    if (!onEdge.length) {
      const [x, y] = graph.geometry[i]?.[Math.floor((graph.geometry[i]?.length ?? 1) / 2)] ?? [
        0, 0,
      ];
      const s: RegionStructure = {
        id: `osm-${edge.w ?? 'way'}-${i}`,
        lon: round6(x),
        lat: round6(y),
        edge: i,
        offset: Math.round((edge.len / 2) * 10) / 10,
        match: { method: 'osm-only', distanceM: 0 },
        label: `${graph.edgeName(i)} bridge`,
      };
      structures.push(s);
      onEdge = [s];
      osmOnlyBridges++;
    }
    const lim = edge.lim;
    if (!lim) return;
    for (const s of onEdge) {
      if (lim.wt || lim.ax) {
        s.posting = { ...(s.posting ?? {}), source: 'Posted sign (OpenStreetMap)' };
        if (lim.wt) s.posting.grossKg = lim.wt;
        if (lim.ax) s.posting.axleKg = lim.ax;
      }
      if (lim.w) s.maxWidthM = lim.w;
      if (lim.h) s.maxHeightM = lim.h;
    }
    delete edge.lim;
  });
  region.structures = structures;

  const places = [...(input.places ?? [])];
  if (input.includeOsmPlaces !== false) places.push(...placesFromOsm(input.osm));
  region.places = places.filter(
    (p) => p.lon >= bbox[0] && p.lon <= bbox[2] && p.lat >= bbox[1] && p.lat <= bbox[3],
  );
  const water = [...(input.water ?? [])];
  if (input.includeOsmWater !== false) water.push(...waterFromOsm(input.osm));
  if (water.length) region.water = water;
  const rail = railFromOsm(input.osm);
  if (rail.length) region.rail = rail;

  return {
    region,
    report: {
      ways: road.stats.ways,
      nodes: road.stats.nodes,
      edges: road.stats.edges,
      droppedEdges: road.stats.droppedEdges,
      nbiRecords: records.length,
      matched: conflated.matched,
      unmatched: conflated.unmatched,
      osmOnlyBridges,
      places: region.places.length,
    },
  };
}

/** Convenience for tests and tools: bounds of a list of [lon, lat] points. */
export function boundsOf(points: LngLat[]): [number, number, number, number] {
  return bboxOf(points);
}
