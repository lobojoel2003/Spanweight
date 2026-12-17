import { describe, expect, it } from 'vitest';
import { TRACTOR_GRAIN_CART, SEMI_GRAIN_TRAILER, COMBINE_40FT } from '@spanweight/clearance';
import { RegionGraph, planTrip, validateRegionFile } from '@spanweight/router';
import { buildDemoRegion } from '../src/demoRegion.js';
import { PRESETS, nbiRecordsInBox, nbiUrl, overpassQuery, parseBBox } from '../src/sources.js';

const demo = buildDemoRegion();
const graph = new RegionGraph(demo.region);
const place = (id: string) => {
  const p = demo.region.places.find((x) => x.id === id);
  if (!p) throw new Error(id);
  const s = graph.snap(p.access ?? [p.lon, p.lat]);
  if (!s) throw new Error(`cannot snap ${id}`);
  return s;
};

describe('demo region', () => {
  it('is a valid, fictional region file', () => {
    const r = validateRegionFile(JSON.parse(JSON.stringify(demo.region)));
    expect(r.fictional).toBe(true);
    expect(r.basemap).toBe(false);
    expect(r.structures.length).toBeGreaterThan(20);
    expect(r.structures.every((s) => s.edge >= 0)).toBe(true);
    expect(r.places.filter((p) => p.kind === 'field').length).toBeGreaterThanOrEqual(5);
    expect(r.advisories?.map((a) => a.id)).toEqual(['demo-embargo-oriole', 'demo-closure-220th']);
  });

  it('is deterministic', () => {
    expect(JSON.stringify(buildDemoRegion().region)).toBe(JSON.stringify(demo.region));
  });

  it('tells the story: the shortest way to the bins crosses a 10-ton truss', () => {
    const plan = planTrip(
      graph,
      { profile: TRACTOR_GRAIN_CART, load: 'loaded' },
      place('creek-bottom'),
      place('home-bins'),
    );
    expect(plan.shortest?.verdict).toBe('fail');
    const failing = plan.shortest!.crossings.filter((c) => c.finding.evaluation.verdict === 'fail');
    expect(failing.map((c) => c.finding.structure.name)).toEqual([
      'NIGHTHAWK AVE over WILLOW CREEK',
    ]);
    expect(plan.safe?.verdict).toBe('pass');
    expect(plan.safe!.distanceM - plan.shortest!.distanceM).toBeGreaterThan(2500);
  });

  it('applies the published embargo and closure', () => {
    const plan = planTrip(
      graph,
      { profile: SEMI_GRAIN_TRAILER, load: 'loaded' },
      place('creek-bottom'),
      place('home-bins'),
    );
    const embargoed = plan.assessment.structures.get(
      demo.region.advisories!.find((a) => a.type === 'embargo')!.target.kind === 'structure'
        ? (demo.region.advisories![0]!.target as { id: string }).id
        : '',
    );
    expect(embargoed?.structure.posting?.source).toMatch(/^Embargo: Pile section loss/);
    const closure = demo.region.advisories!.find((a) => a.type === 'closure')!;
    const edge = (closure.target as { edge: number }).edge;
    expect(plan.assessment.verdictOf(edge)).toBe('fail');
  });

  it('blocks a combine with its header on but routes it on the header cart', () => {
    const on = planTrip(
      graph,
      { profile: COMBINE_40FT, configurationId: 'header-on', load: 'empty' },
      place('creek-bottom'),
      place('home-bins'),
    );
    expect(on.safe).toBeNull();
    const cart = planTrip(
      graph,
      { profile: COMBINE_40FT, configurationId: 'header-cart', load: 'empty' },
      place('creek-bottom'),
      place('home-bins'),
    );
    expect(cart.safe).not.toBeNull();
  });

  it('round-trips its NBI rows through the delimited-file reader', () => {
    const header = Object.keys(demo.nbiRows[0]!);
    const quote = (v: string) => (/^[\d.]+$/.test(v) ? v : `'${v.replace(/'/g, "''")}'`);
    const text = [
      header.join(','),
      ...demo.nbiRows.map((r) => header.map((h) => quote(r[h] ?? '')).join(',')),
    ].join('\n');
    const records = nbiRecordsInBox(text, demo.region.bbox);
    expect(records).toHaveLength(demo.nbiRows.length);
    expect(records[0]?.structureNumber).toBe('PB0001');
    expect(nbiRecordsInBox(text, [0, 0, 1, 1])).toHaveLength(0);
  });
});

describe('sources', () => {
  it('builds NBI URLs', () => {
    expect(nbiUrl('ia', 2024)).toBe('https://www.fhwa.dot.gov/bridge/nbi/2024/delimited/IA24.txt');
  });

  it('builds an Overpass query for the box', () => {
    const q = overpassQuery([-95.1, 41.5, -94.7, 41.9]);
    expect(q).toContain('(41.5,-95.1,41.9,-94.7)');
    expect(q).toContain('way["highway"~"^(trunk|');
    expect(q).toContain('out center tags;');
  });

  it('validates bounding boxes', () => {
    expect(parseBBox('-95.1, 41.5, -94.7, 41.9')).toEqual([-95.1, 41.5, -94.7, 41.9]);
    expect(() => parseBBox('1,2,3')).toThrow(/west,south,east,north/);
    expect(() => parseBBox('-94,41,-95,42')).toThrow(/west < east/);
    expect(() => parseBBox('-200,41,-95,42')).toThrow(/outside valid/);
  });

  it('has sensible presets', () => {
    for (const p of Object.values(PRESETS)) {
      expect(p.bbox[0]).toBeLessThan(p.bbox[2]);
      expect(p.bbox[1]).toBeLessThan(p.bbox[3]);
      expect(p.state).toMatch(/^[A-Z]{2}$/);
    }
  });
});
