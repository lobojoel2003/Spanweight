import { describe, expect, it } from 'vitest';
import {
  SEMI_GRAIN_TRAILER,
  TRACTOR_GRAIN_CART,
  COMBINE_40FT,
  resolveMachine,
  shortTonsToKg,
} from '@spanweight/clearance';
import {
  RegionGraph,
  assessNetwork,
  buildDirections,
  buildRegion,
  compass,
  decodePolyline,
  encodePolyline,
  findRoute,
  planTrip,
  turnModifier,
  validateRegionFile,
  type Advisory,
  type RegionFile,
} from '../src/index.js';
import { X, Y, bridgeRecord, fixtureOsm } from './fixture.js';

function build(opts: Parameters<typeof fixtureOsm>[0] = {}, nbi = [bridgeRecord()]) {
  return buildRegion({
    id: 'test',
    name: 'Test',
    osm: fixtureOsm(opts),
    nbi,
    builtAt: '2026-01-01T00:00:00Z',
  });
}

function graphOf(opts: Parameters<typeof fixtureOsm>[0] = {}, nbi = [bridgeRecord()]) {
  return new RegionGraph(build(opts, nbi).region);
}

function at(graph: RegionGraph, lon: number, lat: number) {
  const s = graph.snap([lon, lat]);
  if (!s) throw new Error('no snap');
  return s;
}

const top = (g: RegionGraph) => at(g, X[1]!, Y[0]!);
const bottom = (g: RegionGraph) => at(g, X[1]!, Y[1]!);

describe('buildRegion', () => {
  it('builds a connected graph and drops islands, motorways and footways', () => {
    const { region, report } = build();
    expect(report.droppedEdges).toBe(1);
    expect(region.edges.every((e) => e.c !== 'track')).toBe(true);
    expect(region.edges.some((e) => e.w === 108 || e.w === 109)).toBe(false);
    // North St splits at n2 (shared) but not at n9 (interior only).
    expect(region.edges.filter((e) => e.w === 100)).toHaveLength(2);
    expect(report.places).toBe(2);
    expect(region.places.find((p) => p.kind === 'elevator')?.name).toBe('Testville Co-op');
    expect(region.water?.[0]?.name).toBe('Test Creek');
  });

  it('joins the NBI record to the bridge way', () => {
    const { region, report } = build();
    expect(report.matched.bridgeWay).toBe(1);
    const s = region.structures.find((x) => x.id === '123456');
    expect(s?.match?.method).toBe('bridge-way');
    expect(region.edges[s!.edge]?.br).toBe(1);
  });

  it('moves bridge signs from the road to the structure', () => {
    const { region } = build({ bridgeMaxweight: '10 st' });
    const s = region.structures.find((x) => x.id === '123456');
    expect(s?.posting?.grossKg).toBeCloseTo(shortTonsToKg(10), 0);
    expect(region.edges[s!.edge]?.lim).toBeUndefined();
  });

  it('creates OSM-only structures for bridges without an NBI match', () => {
    const { region, report } = build({}, []);
    expect(report.osmOnlyBridges).toBe(1);
    expect(region.structures[0]?.id).toMatch(/^osm-104-/);
    expect(region.structures[0]?.label).toBe('B Avenue bridge');
  });

  it('keeps unmatched NBI records off the graph', () => {
    const far = bridgeRecord({ structureNumber: '999', latitude: 41.615, longitude: -94.83 });
    const { region, report } = build({}, [bridgeRecord(), far]);
    expect(report.unmatched).toBe(1);
    expect(region.structures.find((s) => s.id === '999')?.edge).toBe(-1);
  });

  it('round-trips through JSON and validation', () => {
    const { region } = build();
    const again = RegionGraph.fromJSON(JSON.parse(JSON.stringify(region)));
    expect(again.edgeCount).toBe(region.edges.length);
    expect(() => validateRegionFile({})).toThrow(/Not a Spanweight region/);
    expect(() => validateRegionFile({ ...region, version: 99 })).toThrow(/newer Spanweight/);
    expect(() =>
      validateRegionFile({ ...region, edges: [{ ...region.edges[0]!, a: 9999 }] } as RegionFile),
    ).toThrow(/missing node/);
  });
});

describe('planTrip', () => {
  it('takes the bridge when it clears', () => {
    const g = graphOf();
    const plan = planTrip(g, { profile: SEMI_GRAIN_TRAILER, load: 'loaded' }, top(g), bottom(g));
    expect(plan.shortestIsSafe).toBe(true);
    expect(plan.safe?.distanceM).toBeCloseTo(plan.shortest!.distanceM, 3);
    expect(plan.safe?.crossings.map((c) => c.finding.id)).toEqual(['123456']);
    expect(plan.advice).toEqual([]);
  });

  it('draws the shortest route red and detours around a posted bridge', () => {
    const g = graphOf({ bridgeMaxweight: '10 st' });
    const plan = planTrip(g, { profile: TRACTOR_GRAIN_CART, load: 'loaded' }, top(g), bottom(g));
    expect(plan.shortest?.verdict).toBe('fail');
    expect(plan.shortestIsSafe).toBe(false);
    expect(plan.safe?.verdict).not.toBe('fail');
    expect(plan.safe!.distanceM).toBeGreaterThan(plan.shortest!.distanceM + 1000);
    const conflict = plan.shortest!.crossings.find((c) => c.finding.evaluation.verdict === 'fail');
    expect(conflict?.finding.evaluation.summary).toMatch(/posted limit is 10\.0 tons/);
    // Even empty the combination is over 10 tons: no load advice for the shortest route.
    expect(plan.advice).toEqual([]);
  });

  it('advises a lighter load that opens the shortest route', () => {
    const g = graphOf({ bridgeMaxweight: '30 st' });
    const plan = planTrip(g, { profile: TRACTOR_GRAIN_CART, load: 'loaded' }, top(g), bottom(g));
    expect(plan.safe).not.toBeNull();
    const advice = plan.advice[0];
    expect(advice?.purpose).toBe('shortest-route');
    expect(advice?.payloadUnit).toBe('bu');
    expect(advice!.payloadAmount! % 25).toBe(0);
    const m = resolveMachine(TRACTOR_GRAIN_CART, undefined, advice!.fraction);
    expect(m.grossKg).toBeLessThanOrEqual(shortTonsToKg(30));
    expect(advice!.route.distanceM).toBeLessThan(plan.safe!.distanceM);
  });

  it('closes a bridge with an advisory', () => {
    const g = graphOf();
    const closure: Advisory = {
      id: 'a1',
      target: { kind: 'structure', id: '123456' },
      type: 'closure',
      reason: 'Flood damage',
      issuedBy: 'County Engineer',
      createdAt: '2026-01-01',
    };
    const plan = planTrip(g, { profile: SEMI_GRAIN_TRAILER, load: 'empty' }, top(g), bottom(g), {
      advisories: [closure],
    });
    expect(plan.shortestIsSafe).toBe(false);
    expect(plan.shortest?.crossings[0]?.finding.evaluation.summary).toBe('Closed to all traffic.');
    expect(plan.safe).not.toBeNull();
  });

  it('ignores advisories outside their dates', () => {
    const g = graphOf();
    const closure: Advisory = {
      id: 'a1',
      target: { kind: 'structure', id: '123456' },
      type: 'closure',
      from: '2026-03-01',
      until: '2026-03-31',
      createdAt: '2026-01-01',
    };
    const before = planTrip(g, { profile: SEMI_GRAIN_TRAILER, load: 'empty' }, top(g), bottom(g), {
      advisories: [closure],
      date: new Date('2026-02-15T12:00:00Z'),
    });
    expect(before.shortestIsSafe).toBe(true);
    const during = planTrip(g, { profile: SEMI_GRAIN_TRAILER, load: 'empty' }, top(g), bottom(g), {
      advisories: [closure],
      date: new Date('2026-03-15T12:00:00Z'),
    });
    expect(during.shortestIsSafe).toBe(false);
  });

  it('finds the load that opens any route when every way is blocked', () => {
    const g = graphOf({ bridgeMaxweight: '30 st' });
    const closeEdge = (way: number): Advisory => ({
      id: `w${way}`,
      target: { kind: 'edge', edge: g.file.edges.findIndex((e) => e.w === way), way },
      type: 'closure',
      createdAt: '2026-01-01',
    });
    const plan = planTrip(g, { profile: TRACTOR_GRAIN_CART, load: 'loaded' }, top(g), bottom(g), {
      advisories: [closeEdge(102), closeEdge(106)],
    });
    expect(plan.safe).toBeNull();
    expect(plan.advice[0]?.purpose).toBe('any-route');
    expect(plan.advice[0]?.route.verdict).not.toBe('fail');
  });

  it('blocks a combine with the header on at a narrow bridge', () => {
    const g = graphOf({}, [bridgeRecord({ roadwayWidthM: 6.7 })]);
    const on = planTrip(
      g,
      { profile: COMBINE_40FT, configurationId: 'header-on', load: 'empty' },
      top(g),
      bottom(g),
    );
    expect(on.shortestIsSafe).toBe(false);
    expect(on.shortest?.crossings[0]?.finding.evaluation.governing?.id).toBe('width');
    const cart = planTrip(
      g,
      { profile: COMBINE_40FT, configurationId: 'header-cart', load: 'empty' },
      top(g),
      bottom(g),
    );
    expect(cart.shortestIsSafe).toBe(true);
  });

  it('can treat cautions as blocked', () => {
    const g = graphOf({}, [bridgeRecord({ operatingMethod: '5', operatingRating: undefined })]);
    const lenient = planTrip(g, { profile: SEMI_GRAIN_TRAILER, load: 'empty' }, top(g), bottom(g), {
      cautionPenaltyS: 0,
    });
    expect(lenient.safe?.verdict).toBe('caution');
    const strict = planTrip(g, { profile: SEMI_GRAIN_TRAILER, load: 'empty' }, top(g), bottom(g), {
      avoidCaution: true,
    });
    expect(strict.safe?.verdict).toBe('pass');
  });
});

describe('findRoute', () => {
  it('starts and ends part-way along edges', () => {
    const g = graphOf();
    const start = at(g, -94.815, 41.6101); // middle of North St, west half
    const end = at(g, X[1]!, Y[1]!);
    const r = findRoute(g, start, end, { maxSpeedKmh: 40 });
    expect(r).not.toBeNull();
    // ~0.42 km east along North St, then ~1.11 km south down B Ave.
    expect(r!.distanceM).toBeGreaterThan(1450);
    expect(r!.distanceM).toBeLessThan(1600);
    expect(r!.coordinates[0]![0]).toBeCloseTo(-94.815, 4);
  });

  it('routes along a single edge', () => {
    const g = graphOf();
    const r = findRoute(g, at(g, -94.818, 41.61), at(g, -94.812, 41.61), { maxSpeedKmh: 40 });
    expect(r?.traversals).toHaveLength(1);
    expect(r!.distanceM).toBeCloseTo(500, -1);
  });

  it('respects one-way streets', () => {
    const g = graphOf({ cOneway: true });
    const c = g.file.edges.findIndex((e) => e.n === 'C Avenue');
    const len = g.edgeLen[c]!;
    const point = (offsetM: number) => ({ edge: c, offsetM, point: g.node(0), distanceM: 0 });
    const only = { maxSpeedKmh: 40, allowed: (e: number) => e === c };
    expect(findRoute(g, point(10), point(len - 10), only)).not.toBeNull();
    expect(findRoute(g, point(len - 10), point(10), only)).toBeNull();
    expect(
      findRoute(g, point(len - 10), point(10), { maxSpeedKmh: 40 })!.distanceM,
    ).toBeGreaterThan(len);
  });

  it('returns null when everything is blocked', () => {
    const g = graphOf();
    expect(findRoute(g, top(g), bottom(g), { maxSpeedKmh: 40, allowed: () => false })).toBeNull();
  });
});

describe('assessNetwork', () => {
  it('summarises structure verdicts and applies road restrictions', () => {
    const g = graphOf({}, [bridgeRecord({ statusCode: 'K' })]);
    const a = assessNetwork(g, resolveMachine(SEMI_GRAIN_TRAILER));
    expect(a.summary()).toEqual({ pass: 0, caution: 0, fail: 1 });
    const edge = g.file.structures[0]!.edge;
    expect(a.verdictOf(edge)).toBe('fail');
    // Only the part of the edge that passes the structure is blocked.
    const offset = g.file.structures[0]!.offset;
    expect(a.traversalVerdict(edge, 0, offset - 1)).toBe('pass');
    expect(a.traversalVerdict(edge, 0, offset + 1)).toBe('fail');
  });
});

describe('directions', () => {
  it('describes the detour with turns', () => {
    const g = graphOf({ bridgeMaxweight: '10 st' });
    const plan = planTrip(g, { profile: TRACTOR_GRAIN_CART, load: 'loaded' }, top(g), bottom(g));
    const steps = buildDirections(g, plan.safe!);
    expect(steps[0]?.instruction).toMatch(/^Head (west|east) on North Street$/);
    expect(
      steps.some(
        (s) => s.kind === 'turn' && /Turn (left|right) onto (A|C) Avenue/.test(s.instruction),
      ),
    ).toBe(true);
    expect(steps[steps.length - 1]?.kind).toBe('arrive');
    const total = steps.reduce((sum, s) => sum + s.distanceM, 0);
    expect(total).toBeCloseTo(plan.safe!.distanceM, 3);
  });

  it('names compass points and turns', () => {
    expect(compass(0)).toBe('north');
    expect(compass(93)).toBe('east');
    expect(compass(359)).toBe('north');
    expect(turnModifier(5)).toBe('straight');
    expect(turnModifier(-30)).toBe('slight left');
    expect(turnModifier(90)).toBe('right');
    expect(turnModifier(-150)).toBe('sharp left');
    expect(turnModifier(179)).toBe('u-turn');
  });
});

describe('polyline', () => {
  it('round-trips coordinates at 1e-6 precision', () => {
    const coords: [number, number][] = [
      [-94.812345, 41.604321],
      [-94.8, 41.6],
      [0, 0],
      [179.999999, -89.999999],
    ];
    const back = decodePolyline(encodePolyline(coords));
    back.forEach((p, i) => {
      expect(p[0]).toBeCloseTo(coords[i]![0], 6);
      expect(p[1]).toBeCloseTo(coords[i]![1], 6);
    });
  });
});
