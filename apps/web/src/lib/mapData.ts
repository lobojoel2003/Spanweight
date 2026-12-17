/**
 * Turn a region, its assessment and a trip plan into GeoJSON for the map.
 */
import type { Feature, FeatureCollection, LineString, Point, Polygon } from 'geojson';
import {
  decodePolyline,
  type NetworkAssessment,
  type RegionGraph,
  type TripPlan,
} from '@spanweight/router';

export type FC<G extends LineString | Point | Polygon = LineString | Point | Polygon> =
  FeatureCollection<G>;

const fc = <G extends LineString | Point | Polygon>(features: Feature<G>[]): FC<G> => ({
  type: 'FeatureCollection',
  features,
});

export const EMPTY: FC = fc([]);

export interface StaticLayers {
  roads: FC<LineString>;
  water: FC<LineString>;
  lakes: FC<Polygon>;
  rail: FC<LineString>;
  landcover: FC<Polygon>;
  fields: FC<Polygon>;
}

/** Layers that depend only on the region. */
export function staticLayers(graph: RegionGraph): StaticLayers {
  const file = graph.file;
  const roads = file.edges.map((e, i): Feature<LineString> => ({
    type: 'Feature',
    id: i,
    properties: {
      edge: i,
      cls: e.c,
      surface: e.s ?? 'unknown',
      name: graph.edgeName(i),
      bridge: e.br ?? 0,
    },
    geometry: { type: 'LineString', coordinates: graph.geometry[i] ?? [] },
  }));
  const water: Feature<LineString>[] = [];
  const lakes: Feature<Polygon>[] = [];
  for (const w of file.water ?? []) {
    const coords = decodePolyline(w.g);
    if (w.kind === 'lake') {
      lakes.push({
        type: 'Feature',
        properties: { name: w.name ?? '' },
        geometry: { type: 'Polygon', coordinates: [coords] },
      });
    } else {
      water.push({
        type: 'Feature',
        properties: { name: w.name ?? '', kind: w.kind },
        geometry: { type: 'LineString', coordinates: coords },
      });
    }
  }
  const rail = (file.rail ?? []).map((r): Feature<LineString> => ({
    type: 'Feature',
    properties: { name: r.name ?? '' },
    geometry: { type: 'LineString', coordinates: decodePolyline(r.g) },
  }));
  const landcover = (file.landcover ?? []).map((l): Feature<Polygon> => ({
    type: 'Feature',
    properties: { kind: l.kind },
    geometry: { type: 'Polygon', coordinates: [decodePolyline(l.g)] },
  }));
  const fields = file.places
    .filter((p) => p.outline)
    .map((p): Feature<Polygon> => ({
      type: 'Feature',
      properties: { id: p.id, name: p.name },
      geometry: { type: 'Polygon', coordinates: [decodePolyline(p.outline as string)] },
    }));
  return {
    roads: fc(roads),
    water: fc(water),
    lakes: fc(lakes),
    rail: fc(rail),
    landcover: fc(landcover),
    fields: fc(fields),
  };
}

/** Structure points coloured by verdict for the current machine. */
export function structureLayer(
  graph: RegionGraph,
  assessment: NetworkAssessment | null,
): FC<Point> {
  return fc(
    graph.file.structures.map((s): Feature<Point> => {
      const finding = assessment?.structures.get(s.id);
      return {
        type: 'Feature',
        properties: {
          id: s.id,
          verdict: finding?.evaluation.verdict ?? 'pass',
          name: finding?.structure.name ?? s.label ?? s.id,
        },
        geometry: {
          type: 'Point',
          coordinates: s.edge >= 0 ? pointOnEdge(graph, s.edge, s.offset) : [s.lon, s.lat],
        },
      };
    }),
  );
}

function pointOnEdge(graph: RegionGraph, edge: number, offset: number): [number, number] {
  const coords = graph.geometry[edge] ?? [];
  const cum = graph.cum[edge] ?? [];
  for (let i = 1; i < coords.length; i++) {
    const c1 = cum[i] ?? 0;
    if (c1 >= offset) {
      const c0 = cum[i - 1] ?? 0;
      const t = c1 > c0 ? (offset - c0) / (c1 - c0) : 0;
      const a = coords[i - 1] as [number, number];
      const b = coords[i] as [number, number];
      return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
    }
  }
  return (coords[coords.length - 1] as [number, number]) ?? [0, 0];
}

/** Road restrictions and road advisories (whole-edge findings) as points at edge midpoints. */
export function restrictionLayer(
  graph: RegionGraph,
  assessment: NetworkAssessment | null,
): FC<Point> {
  const features: Feature<Point>[] = [];
  if (!assessment) return fc(features);
  for (const [edge, findings] of assessment.edgeFindings) {
    for (const f of findings) {
      if (f.offsetM !== null) continue;
      features.push({
        type: 'Feature',
        properties: { id: f.id, edge, kind: f.kind, verdict: f.evaluation.verdict },
        geometry: {
          type: 'Point',
          coordinates: pointOnEdge(graph, edge, (graph.edgeLen[edge] ?? 0) / 2),
        },
      });
    }
  }
  return fc(features);
}

/** Edges that fail for the current machine, for a subtle red tint on the road network. */
export function blockedEdges(
  graph: RegionGraph,
  assessment: NetworkAssessment | null,
): FC<LineString> {
  const features: Feature<LineString>[] = [];
  if (!assessment) return fc(features);
  for (const [edge] of assessment.edgeFindings) {
    if (assessment.verdictOf(edge) !== 'fail') continue;
    features.push({
      type: 'Feature',
      properties: { edge },
      geometry: { type: 'LineString', coordinates: graph.geometry[edge] ?? [] },
    });
  }
  return fc(features);
}

export interface RouteLayers {
  safe: FC<LineString>;
  shortest: FC<LineString>;
  advice: FC<LineString>;
  conflicts: FC<Point>;
}

export function routeLayers(plan: TripPlan | null, showAdvice: boolean): RouteLayers {
  const line = (
    coords: [number, number][],
    props: Record<string, unknown> = {},
  ): Feature<LineString> => ({
    type: 'Feature',
    properties: props,
    geometry: { type: 'LineString', coordinates: coords },
  });
  if (!plan) return { safe: fc([]), shortest: fc([]), advice: fc([]), conflicts: fc([]) };
  const safe = plan.safe ? [line(plan.safe.coordinates, { verdict: plan.safe.verdict })] : [];
  const shortest =
    plan.shortest && !plan.shortestIsSafe
      ? [line(plan.shortest.coordinates, { verdict: plan.shortest.verdict })]
      : [];
  const adviceRoute = showAdvice ? plan.advice[0]?.route : undefined;
  const advice = adviceRoute ? [line(adviceRoute.coordinates)] : [];
  const conflicts =
    plan.shortest && !plan.shortestIsSafe
      ? plan.shortest.crossings
          .filter((c) => c.finding.evaluation.verdict === 'fail')
          .map((c, i): Feature<Point> => ({
            type: 'Feature',
            properties: { id: c.finding.id, n: i + 1 },
            geometry: { type: 'Point', coordinates: c.point },
          }))
      : [];
  return { safe: fc(safe), shortest: fc(shortest), advice: fc(advice), conflicts: fc(conflicts) };
}
