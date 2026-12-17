import { describe, expect, it } from 'vitest';
import { lbToKg, parseNbiRecord, shortTonsToKg } from '@spanweight/clearance';
import {
  applyAdvisories,
  detectQuote,
  isAccessible,
  isAdvisoryActive,
  limitsOf,
  nameTokens,
  namesMatch,
  parseAdvisoryFile,
  parseDelimited,
  parseLengthM,
  parseSpeedKmh,
  parseWeightKg,
  roadClassOf,
  surfaceOf,
  type Advisory,
} from '../src/index.js';

describe('delimited NBI text', () => {
  const singleQuoted = [
    'STATE_CODE_001,STRUCTURE_NUMBER_008,FACILITY_CARRIED_007,FEATURES_DESC_006A,OPERATING_RATING_064',
    "19,'000000000301540','250TH ST','O''BRIEN CREEK',18.1",
    "19,'000000000301541','MILLER'S LANE','CREEK, EAST FORK',32.4",
  ].join('\r\n');

  it('detects single-quote qualifiers', () => {
    expect(detectQuote(singleQuoted)).toBe("'");
    expect(detectQuote('A,B\n"x","y"\n')).toBe('"');
  });

  it('parses doubled quotes, stray apostrophes and embedded delimiters', () => {
    const rows = parseDelimited(singleQuoted);
    expect(rows).toHaveLength(2);
    expect(rows[0]?.FEATURES_DESC_006A).toBe("O'BRIEN CREEK");
    expect(rows[1]?.FACILITY_CARRIED_007).toBe("MILLER'S LANE");
    expect(rows[1]?.FEATURES_DESC_006A).toBe('CREEK, EAST FORK');
    const f = parseNbiRecord(rows[0]!);
    expect(f.structureNumber).toBe('301540');
    expect(f.operatingRating).toBe(18.1);
  });

  it('handles a byte-order mark, blank lines and a missing final newline', () => {
    const rows = parseDelimited('\uFEFFA,B\n\n1,2\n3,4');
    expect(rows).toEqual([
      { A: '1', B: '2' },
      { A: '3', B: '4' },
    ]);
  });
});

describe('OSM tags', () => {
  it('parses weights in OSM and US conventions', () => {
    expect(parseWeightKg('10')).toBe(10000);
    expect(parseWeightKg('10 t')).toBe(10000);
    expect(parseWeightKg('10 st')).toBeCloseTo(shortTonsToKg(10), 6);
    expect(parseWeightKg('20 tons')).toBeCloseTo(shortTonsToKg(20), 6);
    expect(parseWeightKg('20000 lbs')).toBeCloseTo(lbToKg(20000), 6);
    expect(parseWeightKg('5 lt')).toBeCloseTo(lbToKg(11200), 6);
    expect(parseWeightKg('3500 kg')).toBe(3500);
    expect(parseWeightKg('none')).toBeUndefined();
    expect(parseWeightKg('7.5 @ (Mar-May)')).toBeUndefined();
    expect(parseWeightKg('12;20')).toBe(12000);
  });

  it('parses lengths in metres and feet', () => {
    expect(parseLengthM('3.5')).toBe(3.5);
    expect(parseLengthM('3.5 m')).toBe(3.5);
    expect(parseLengthM(`12'6"`)).toBeCloseTo(3.81, 2);
    expect(parseLengthM(`12'`)).toBeCloseTo(3.6576, 4);
    expect(parseLengthM('14 ft')).toBeCloseTo(4.2672, 4);
    expect(parseLengthM('14 ft 6 in')).toBeCloseTo(4.4196, 4);
    expect(parseLengthM('default')).toBeUndefined();
  });

  it('parses speeds', () => {
    expect(parseSpeedKmh('55 mph')).toBeCloseTo(88.5, 1);
    expect(parseSpeedKmh('80')).toBe(80);
    expect(parseSpeedKmh('signals')).toBeUndefined();
  });

  it('classifies roads and access for farm machinery', () => {
    expect(roadClassOf({ highway: 'motorway' })).toBeNull();
    expect(roadClassOf({ highway: 'track' })).toBe('track');
    expect(roadClassOf({ highway: 'service', service: 'parking_aisle' })).toBeNull();
    expect(isAccessible({ highway: 'track', access: 'no', agricultural: 'yes' })).toBe(true);
    expect(isAccessible({ highway: 'track', access: 'no' })).toBe(false);
    expect(isAccessible({ highway: 'track', motor_vehicle: 'agricultural' })).toBe(true);
    expect(isAccessible({ highway: 'primary', motorroad: 'yes' })).toBe(false);
    expect(isAccessible({ highway: 'service', access: 'private' })).toBe(true);
    expect(surfaceOf({ surface: 'asphalt' })).toBe('paved');
    expect(surfaceOf({ surface: 'compacted' })).toBe('gravel');
    expect(surfaceOf({ highway: 'track', tracktype: 'grade4' })).toBe('dirt');
    expect(surfaceOf({ highway: 'unclassified' })).toBeUndefined();
  });

  it('collects sign limits', () => {
    expect(limitsOf({ maxweight: '15', maxwidth: '3.2', 'maxwidth:physical': '3.0' })).toEqual({
      wt: 15000,
      w: 3,
      src: 'OpenStreetMap sign tags',
    });
    expect(limitsOf({ highway: 'unclassified' })).toBeUndefined();
  });
});

describe('name matching', () => {
  it('normalises ordinals, suffixes and route prefixes', () => {
    expect([...nameTokens('250TH ST')]).toEqual(['250']);
    expect(namesMatch('250TH ST', '250th Street')).toBe(true);
    expect(namesMatch('CO RD E63', undefined, 'E63')).toBe(true);
    expect(namesMatch('IOWA 44', 'Highway 44')).toBe(true);
    expect(namesMatch('QUAIL AVE', 'Raven Avenue')).toBe(false);
    expect(namesMatch(undefined, 'Anything')).toBe(false);
  });
});

describe('advisories', () => {
  const base: Advisory = {
    id: 'x',
    target: { kind: 'structure', id: 's' },
    type: 'embargo',
    grossKg: shortTonsToKg(15),
    axleKg: lbToKg(12000),
    reason: 'Deck deterioration',
    issuedBy: 'County Engineer',
    createdAt: '2026-01-01',
  };

  it('tightens postings and records the source', () => {
    const s = applyAdvisories(
      { id: 's', status: 'posted', posting: { grossKg: shortTonsToKg(20) } },
      [base],
    );
    expect(s.posting?.grossKg).toBeCloseTo(shortTonsToKg(15), 6);
    expect(s.posting?.axleKg).toBeCloseTo(lbToKg(12000), 6);
    expect(s.posting?.source).toBe('Embargo: Deck deterioration (County Engineer)');
  });

  it('applies width, height and notices', () => {
    const s = applyAdvisories({ id: 's', roadwayWidthM: 7 }, [
      { ...base, type: 'width', widthM: 4 },
      { ...base, type: 'height', heightM: 4.2 },
      { ...base, type: 'notice', reason: 'One lane during repairs' },
    ]);
    expect(s.roadwayWidthM).toBe(4);
    expect(s.verticalClearanceM).toBe(4.2);
    expect(s.notices).toEqual(['Notice: One lane during repairs (County Engineer).']);
  });

  it('respects date windows', () => {
    const a = { ...base, from: '2026-09-01', until: '2026-11-30' };
    expect(isAdvisoryActive(a, new Date('2026-10-01T12:00:00Z'))).toBe(true);
    expect(isAdvisoryActive(a, new Date('2026-12-01T12:00:00Z'))).toBe(false);
    expect(isAdvisoryActive(a, new Date('2026-08-31T12:00:00Z'))).toBe(false);
  });

  it('parses advisory files and drops malformed entries', () => {
    const file = parseAdvisoryFile({
      format: 'spanweight-advisories',
      version: 1,
      issuedBy: 'County',
      advisories: [base, { id: 'bad' }, { ...base, id: 'y', type: 'explode' }],
    });
    expect(file.advisories.map((a) => a.id)).toEqual(['x']);
    expect(file.issuedBy).toBe('County');
    expect(parseAdvisoryFile([base]).advisories).toHaveLength(1);
    expect(() => parseAdvisoryFile({ nope: true })).toThrow(/Not a Spanweight advisory file/);
  });
});
