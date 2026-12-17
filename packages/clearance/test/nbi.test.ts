import { describe, expect, it } from 'vitest';
import {
  TRACTOR_GRAIN_CART,
  checkMachine,
  detectNbiDecimals,
  parseNbiCoordinate,
  parseNbiRecord,
  ratingFromNbi,
  structureFromNbi,
} from '../src/index.js';

const row = {
  STATE_CODE_001: '19',
  STRUCTURE_NUMBER_008: '000000000301540',
  RECORD_TYPE_005A: '1',
  COUNTY_CODE_003: '009',
  FEATURES_DESC_006A: "'BLUEGRASS CREEK'",
  FACILITY_CARRIED_007: "'250TH ST'",
  LOCATION_009: "'1.2 MI E OF EXIRA'",
  LAT_016: '41352750',
  LONG_017: '094484520',
  OWNER_022: '02',
  YEAR_BUILT_027: '1948',
  YEAR_RECONSTRUCTED_106: '0000',
  ADT_029: '000040',
  APPR_WIDTH_MT_032: '6.1',
  OPEN_CLOSED_POSTED_041: 'P',
  STRUCTURE_KIND_043A: '3',
  STRUCTURE_TYPE_043B: '2',
  MAIN_UNIT_SPANS_045: '003',
  MAX_SPAN_LEN_MT_048: '12.2',
  STRUCTURE_LEN_MT_049: '36.6',
  ROADWAY_WIDTH_MT_051: '5.5',
  DECK_WIDTH_MT_052: '6.1',
  VERT_CLR_OVER_MT_053: '99.99',
  DECK_COND_058: '5',
  SUPERSTRUCTURE_COND_059: '4',
  SUBSTRUCTURE_COND_060: '5',
  CULVERT_COND_062: 'N',
  OPR_RATING_METH_063: '1',
  OPERATING_RATING_064: '18.1',
  INV_RATING_METH_065: '1',
  INVENTORY_RATING_066: '10.9',
  POSTING_EVAL_070: '1',
  DATE_OF_INSPECT_090: '0923',
};

describe('parseNbiCoordinate', () => {
  it('decodes DDMMSSss latitudes and DDDMMSSss longitudes', () => {
    expect(parseNbiCoordinate('41352750', 'lat')).toBeCloseTo(41 + 35 / 60 + 27.5 / 3600, 9);
    expect(parseNbiCoordinate('094484520', 'lon')).toBeCloseTo(-(94 + 48 / 60 + 45.2 / 3600), 9);
  });

  it('restores dropped leading zeros', () => {
    expect(parseNbiCoordinate('94484520', 'lon')).toBeCloseTo(-(94 + 48 / 60 + 45.2 / 3600), 9);
  });

  it('accepts decimal degrees and rejects nonsense', () => {
    expect(parseNbiCoordinate('41.5', 'lat')).toBe(41.5);
    expect(parseNbiCoordinate('94.25', 'lon')).toBe(-94.25);
    expect(parseNbiCoordinate('00000000', 'lat')).toBeUndefined();
    expect(parseNbiCoordinate('41995000', 'lat')).toBeUndefined();
    expect(parseNbiCoordinate('', 'lat')).toBeUndefined();
    expect(parseNbiCoordinate('abc', 'lat')).toBeUndefined();
  });
});

describe('parseNbiRecord', () => {
  it('decodes the fields that matter for clearance', () => {
    const f = parseNbiRecord(row);
    expect(f.structureNumber).toBe('301540');
    expect(f.facilityCarried).toBe('250TH ST');
    expect(f.featuresIntersected).toBe('BLUEGRASS CREEK');
    expect(f.statusCode).toBe('P');
    expect(f.structureType).toBe('02');
    expect(f.maxSpanM).toBe(12.2);
    expect(f.roadwayWidthM).toBe(5.5);
    expect(f.operatingRating).toBe(18.1);
    expect(f.inventoryRating).toBe(10.9);
    expect(f.postingEvaluation).toBe(1);
    expect(f.inspectionDate).toBe('2023-09');
    expect(f.yearBuilt).toBe(1948);
    expect(f.yearReconstructed).toBeUndefined();
    expect(f.averageDailyTraffic).toBe(40);
  });

  it('decodes implied decimals from fixed-width coding', () => {
    const f = parseNbiRecord(
      {
        ...row,
        MAX_SPAN_LEN_MT_048: '00122',
        ROADWAY_WIDTH_MT_051: '0055',
        VERT_CLR_OVER_MT_053: '9999',
        OPERATING_RATING_064: '181',
      },
      { decimals: 'implied' },
    );
    expect(f.maxSpanM).toBe(12.2);
    expect(f.roadwayWidthM).toBe(5.5);
    expect(f.minVerticalClearanceM).toBe(99.99);
    expect(f.operatingRating).toBe(18.1);
  });

  it('decodes rating factors for rating-factor methods', () => {
    const f = parseNbiRecord(
      { ...row, OPR_RATING_METH_063: '8', OPERATING_RATING_064: '125' },
      { decimals: 'implied' },
    );
    expect(f.operatingRating).toBe(1.25);
    expect(ratingFromNbi(f)).toMatchObject({ operatingFactor: 1.25, vehicle: 'HL93' });
  });

  it('finds columns by item number even with other header spellings', () => {
    const f = parseNbiRecord({ item_008: '123', status_041: 'K' });
    expect(f.structureNumber).toBe('123');
    expect(f.statusCode).toBe('K');
  });

  it('detects decimal style from a sample', () => {
    expect(detectNbiDecimals([row])).toBe('explicit');
    expect(detectNbiDecimals([{ MAX_SPAN_LEN_MT_048: '00122' }])).toBe('implied');
    expect(detectNbiDecimals([])).toBe('explicit');
  });
});

describe('structureFromNbi', () => {
  it('builds a structure with an HS20 rating factor', () => {
    const s = structureFromNbi(parseNbiRecord(row));
    expect(s).toMatchObject({
      id: '301540',
      kind: 'bridge',
      status: 'posted',
      name: '250TH ST over BLUEGRASS CREEK',
      spanM: 12.2,
      roadwayWidthM: 5.5,
      postingEvaluation: 1,
    });
    expect(s.verticalClearanceM).toBeUndefined();
    expect(s.rating?.operatingFactor).toBeCloseTo(18.1 / 32.4, 9);
    expect(s.rating?.inventoryFactor).toBeCloseTo(10.9 / 32.4, 9);
  });

  it('recognises culverts under deep fill', () => {
    const s = structureFromNbi(
      parseNbiRecord({
        ...row,
        STRUCTURE_TYPE_043B: '19',
        OPEN_CLOSED_POSTED_041: 'A',
        OPERATING_RATING_064: '99.9',
        ROADWAY_WIDTH_MT_051: '0',
      }),
    );
    expect(s.kind).toBe('culvert');
    expect(s.rating?.noLiveLoadLimit).toBe(true);
    expect(s.roadwayWidthM).toBeUndefined();
  });

  it('has no rating when no analysis was performed', () => {
    const f = parseNbiRecord({ ...row, OPR_RATING_METH_063: '5', OPERATING_RATING_064: '0' });
    expect(f.operatingRating).toBeUndefined();
    expect(structureFromNbi(f).rating).toBeUndefined();
  });

  it('feeds straight into a machine check', () => {
    const s = structureFromNbi(parseNbiRecord(row));
    const r = checkMachine(TRACTOR_GRAIN_CART, { load: 'loaded' }, s);
    expect(r.verdict).toBe('fail');
    expect(r.checks.find((c) => c.id === 'rating')?.verdict).toBe('fail');
  });
});
