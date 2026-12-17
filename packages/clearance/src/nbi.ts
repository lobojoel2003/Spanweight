/**
 * National Bridge Inventory (NBI) decoding.
 *
 * Reads records in the FHWA NBI format (item numbers from the "Recording and
 * Coding Guide for the Structure Inventory and Appraisal of the Nation's
 * Bridges") and turns them into a {@link Structure} the clearance check
 * understands.
 */
import { HS20_TONNES, type RatingVehicle } from './loadEffects.js';
import type { LoadRating, Structure, StructureStatus } from './structure.js';

/** Decoded NBI fields that matter for machine clearance, with readable names. */
export interface NbiFields {
  /** Item 8. */
  structureNumber: string;
  /** Item 1 (FIPS state code). */
  stateCode?: string;
  /** Item 3 (FIPS county code). */
  countyCode?: string;
  /** Item 5A: 1 = route carried on the structure, 2 = route under it. */
  recordType?: string;
  /** Item 6A. */
  featuresIntersected?: string;
  /** Item 7. */
  facilityCarried?: string;
  /** Item 9. */
  location?: string;
  /** Items 16 and 17, decimal degrees (longitude negative in the western hemisphere). */
  latitude?: number;
  longitude?: number;
  /** Item 22. */
  owner?: string;
  /** Item 27. */
  yearBuilt?: number;
  /** Item 106. */
  yearReconstructed?: number;
  /** Item 29. */
  averageDailyTraffic?: number;
  /** Item 31. */
  designLoad?: string;
  /** Item 32, metres. */
  approachWidthM?: number;
  /** Item 41 code (A, B, D, E, G, K, P, R). */
  statusCode?: string;
  /** Item 43A. */
  structureKind?: string;
  /** Item 43B. */
  structureType?: string;
  /** Item 45. */
  mainSpans?: number;
  /** Item 46. */
  approachSpans?: number;
  /** Item 48, metres. */
  maxSpanM?: number;
  /** Item 49, metres. */
  structureLengthM?: number;
  /** Item 51, metres. 0 for culverts under fill. */
  roadwayWidthM?: number;
  /** Item 52, metres. */
  deckWidthM?: number;
  /** Item 53, metres. 99.99 = no restriction. */
  minVerticalClearanceM?: number;
  /** Items 58, 59, 60, 62 condition ratings (0–9, N). */
  deckCondition?: string;
  superstructureCondition?: string;
  substructureCondition?: string;
  culvertCondition?: string;
  /** Item 63 code. */
  operatingMethod?: string;
  /** Item 64: metric tonnes of MS18, or a rating factor, depending on item 63. */
  operatingRating?: number;
  /** Item 65 code. */
  inventoryMethod?: string;
  /** Item 66, same units rule as item 64 with item 65. */
  inventoryRating?: number;
  /** Item 70, 0–5. */
  postingEvaluation?: number;
  /** Item 90 as YYYY-MM. */
  inspectionDate?: string;
}

/** NBI item number for each field, used to find columns in delimited files. */
export const NBI_ITEMS: Record<keyof NbiFields, string> = {
  structureNumber: '008',
  stateCode: '001',
  countyCode: '003',
  recordType: '005A',
  featuresIntersected: '006A',
  facilityCarried: '007',
  location: '009',
  latitude: '016',
  longitude: '017',
  owner: '022',
  yearBuilt: '027',
  yearReconstructed: '106',
  averageDailyTraffic: '029',
  designLoad: '031',
  approachWidthM: '032',
  statusCode: '041',
  structureKind: '043A',
  structureType: '043B',
  mainSpans: '045',
  approachSpans: '046',
  maxSpanM: '048',
  structureLengthM: '049',
  roadwayWidthM: '051',
  deckWidthM: '052',
  minVerticalClearanceM: '053',
  deckCondition: '058',
  superstructureCondition: '059',
  substructureCondition: '060',
  culvertCondition: '062',
  operatingMethod: '063',
  operatingRating: '064',
  inventoryMethod: '065',
  inventoryRating: '066',
  postingEvaluation: '070',
  inspectionDate: '090',
};

/** Column header for an item in FHWA delimited files, e.g. OPERATING_RATING_064. */
export const NBI_COLUMNS: Record<keyof NbiFields, string> = {
  structureNumber: 'STRUCTURE_NUMBER_008',
  stateCode: 'STATE_CODE_001',
  countyCode: 'COUNTY_CODE_003',
  recordType: 'RECORD_TYPE_005A',
  featuresIntersected: 'FEATURES_DESC_006A',
  facilityCarried: 'FACILITY_CARRIED_007',
  location: 'LOCATION_009',
  latitude: 'LAT_016',
  longitude: 'LONG_017',
  owner: 'OWNER_022',
  yearBuilt: 'YEAR_BUILT_027',
  yearReconstructed: 'YEAR_RECONSTRUCTED_106',
  averageDailyTraffic: 'ADT_029',
  designLoad: 'DESIGN_LOAD_031',
  approachWidthM: 'APPR_WIDTH_MT_032',
  statusCode: 'OPEN_CLOSED_POSTED_041',
  structureKind: 'STRUCTURE_KIND_043A',
  structureType: 'STRUCTURE_TYPE_043B',
  mainSpans: 'MAIN_UNIT_SPANS_045',
  approachSpans: 'APPR_SPANS_046',
  maxSpanM: 'MAX_SPAN_LEN_MT_048',
  structureLengthM: 'STRUCTURE_LEN_MT_049',
  roadwayWidthM: 'ROADWAY_WIDTH_MT_051',
  deckWidthM: 'DECK_WIDTH_MT_052',
  minVerticalClearanceM: 'VERT_CLR_OVER_MT_053',
  deckCondition: 'DECK_COND_058',
  superstructureCondition: 'SUPERSTRUCTURE_COND_059',
  substructureCondition: 'SUBSTRUCTURE_COND_060',
  culvertCondition: 'CULVERT_COND_062',
  operatingMethod: 'OPR_RATING_METH_063',
  operatingRating: 'OPERATING_RATING_064',
  inventoryMethod: 'INV_RATING_METH_065',
  inventoryRating: 'INVENTORY_RATING_066',
  postingEvaluation: 'POSTING_EVAL_070',
  inspectionDate: 'DATE_OF_INSPECT_090',
};

/** Item 41 codes. */
export const NBI_STATUS: Record<string, { status: StructureStatus; label: string }> = {
  A: { status: 'open', label: 'Open, no restriction' },
  B: {
    status: 'posting-recommended',
    label: 'Open, posting recommended but not legally implemented',
  },
  D: { status: 'shored', label: 'Open, would be posted or closed except for temporary shoring' },
  E: { status: 'temporary', label: 'Open, temporary structure in place' },
  G: { status: 'not-open', label: 'New structure not yet open to traffic' },
  K: { status: 'closed', label: 'Closed to all traffic' },
  P: { status: 'posted', label: 'Posted for load' },
  R: { status: 'restricted', label: 'Posted for other load-capacity restriction' },
};

/** Item 63 / 65 rating method codes. */
export const NBI_RATING_METHODS: Record<
  string,
  { label: string; unit: 'tonnes' | 'factor' | 'none'; vehicle: RatingVehicle }
> = {
  '0': { label: 'Field evaluation and engineering judgment', unit: 'tonnes', vehicle: 'HS20' },
  '1': { label: 'Load Factor (LF)', unit: 'tonnes', vehicle: 'HS20' },
  '2': { label: 'Allowable Stress (AS)', unit: 'tonnes', vehicle: 'HS20' },
  '3': { label: 'Load and Resistance Factor (LRFR)', unit: 'tonnes', vehicle: 'HS20' },
  '4': { label: 'Load testing', unit: 'tonnes', vehicle: 'HS20' },
  '5': { label: 'No rating analysis performed', unit: 'none', vehicle: 'HS20' },
  '6': { label: 'Load Factor, rating factor with MS18', unit: 'factor', vehicle: 'HS20' },
  '7': { label: 'Allowable Stress, rating factor with MS18', unit: 'factor', vehicle: 'HS20' },
  '8': { label: 'LRFR, rating factor with HL-93', unit: 'factor', vehicle: 'HL93' },
  A: { label: 'Assigned rating, LFD (metric tons)', unit: 'tonnes', vehicle: 'HS20' },
  B: { label: 'Assigned rating, ASD (metric tons)', unit: 'tonnes', vehicle: 'HS20' },
  C: { label: 'Assigned rating, LRFD (metric tons)', unit: 'tonnes', vehicle: 'HS20' },
  D: { label: 'Assigned rating, LFD rating factor with MS18', unit: 'factor', vehicle: 'HS20' },
  E: { label: 'Assigned rating, ASD rating factor with MS18', unit: 'factor', vehicle: 'HS20' },
  F: { label: 'Assigned rating, LRFD rating factor with HL-93', unit: 'factor', vehicle: 'HL93' },
};

/** Item 43A main span material. */
export const NBI_STRUCTURE_KIND: Record<string, string> = {
  '0': 'Other',
  '1': 'Concrete',
  '2': 'Concrete continuous',
  '3': 'Steel',
  '4': 'Steel continuous',
  '5': 'Prestressed concrete',
  '6': 'Prestressed concrete continuous',
  '7': 'Wood or timber',
  '8': 'Masonry',
  '9': 'Aluminum, wrought iron or cast iron',
};

/** Item 43B main span design type. */
export const NBI_STRUCTURE_TYPE: Record<string, string> = {
  '00': 'Other',
  '01': 'Slab',
  '02': 'Stringer / multi-beam or girder',
  '03': 'Girder and floorbeam system',
  '04': 'Tee beam',
  '05': 'Box beam or girders, multiple',
  '06': 'Box beam or girders, single or spread',
  '07': 'Frame',
  '08': 'Orthotropic',
  '09': 'Truss, deck',
  '10': 'Truss, thru',
  '11': 'Arch, deck',
  '12': 'Arch, thru',
  '13': 'Suspension',
  '14': 'Stayed girder',
  '15': 'Movable, lift',
  '16': 'Movable, bascule',
  '17': 'Movable, swing',
  '18': 'Tunnel',
  '19': 'Culvert',
  '20': 'Mixed types',
  '21': 'Segmental box girder',
  '22': 'Channel beam',
};

/** Item 70 posting evaluation labels. */
export const NBI_POSTING_EVALUATION: Record<number, string> = {
  5: 'At or above legal loads',
  4: '0.1–9.9% below legal loads',
  3: '10.0–19.9% below legal loads',
  2: '20.0–29.9% below legal loads',
  1: '30.0–39.9% below legal loads',
  0: 'More than 39.9% below legal loads',
};

export interface NbiParseOptions {
  /**
   * `explicit`: decimal fields carry a decimal point (FHWA delimited files).
   * `implied`: decimal fields use the fixed-width coding with an assumed decimal
   * point (e.g. item 64 "324" = 32.4 t). Use {@link detectNbiDecimals} to choose.
   */
  decimals?: 'explicit' | 'implied';
}

const clean = (v: string | undefined): string | undefined => {
  if (v === undefined || v === null) return undefined;
  const s = String(v)
    .replace(/^['"]|['"]$/g, '')
    .trim();
  return s === '' ? undefined : s;
};

/** Build an item-number → value lookup from a row keyed by column header. */
function itemLookup(row: Record<string, string | undefined>): Map<string, string> {
  const map = new Map<string, string>();
  for (const [key, value] of Object.entries(row)) {
    const m = /_(\d{3}[A-Z]?)$/i.exec(key.trim());
    if (m?.[1]) map.set(m[1].toUpperCase(), value ?? '');
  }
  return map;
}

const DECIMAL_ITEMS: Record<string, number> = {
  '032': 1,
  '048': 1,
  '049': 1,
  '051': 1,
  '052': 1,
  '053': 2,
};

function decimalValue(raw: string | undefined, implied: number, mode: 'explicit' | 'implied') {
  const s = clean(raw);
  if (s === undefined) return undefined;
  if (s.includes('.') || mode === 'explicit') {
    const n = Number.parseFloat(s);
    return Number.isFinite(n) ? n : undefined;
  }
  const n = Number.parseInt(s, 10);
  return Number.isFinite(n) ? n / 10 ** implied : undefined;
}

function intValue(raw: string | undefined): number | undefined {
  const s = clean(raw);
  if (s === undefined) return undefined;
  const n = Number.parseInt(s, 10);
  return Number.isFinite(n) ? n : undefined;
}

/**
 * Parse NBI latitude (item 16, DDMMSSss) or longitude (item 17, DDDMMSSss) to
 * decimal degrees. Longitudes are returned negative (western hemisphere).
 * Values already in decimal degrees are accepted too.
 */
export function parseNbiCoordinate(
  raw: string | undefined,
  axis: 'lat' | 'lon',
): number | undefined {
  const s = clean(raw);
  if (s === undefined) return undefined;
  if (s.includes('.')) {
    const d = Math.abs(Number.parseFloat(s));
    if (!Number.isFinite(d) || d === 0) return undefined;
    return axis === 'lon' ? -d : d;
  }
  if (!/^\d+$/.test(s)) return undefined;
  const digits = s.padStart(axis === 'lat' ? 8 : 9, '0');
  const degLen = axis === 'lat' ? 2 : 3;
  const deg = Number(digits.slice(0, degLen));
  const min = Number(digits.slice(degLen, degLen + 2));
  const sec = Number(digits.slice(degLen + 2)) / 100;
  if (deg === 0 && min === 0 && sec === 0) return undefined;
  if (min >= 60 || sec >= 60) return undefined;
  const value = deg + min / 60 + sec / 3600;
  if (axis === 'lat' && value > 90) return undefined;
  if (axis === 'lon' && value > 180) return undefined;
  return axis === 'lon' ? -value : value;
}

function ratingValue(
  raw: string | undefined,
  method: string | undefined,
  mode: 'explicit' | 'implied',
): number | undefined {
  const s = clean(raw);
  if (s === undefined) return undefined;
  const unit = NBI_RATING_METHODS[method ?? '1']?.unit ?? 'tonnes';
  if (unit === 'none') return undefined;
  if (s.includes('.') || mode === 'explicit') {
    const n = Number.parseFloat(s);
    return Number.isFinite(n) ? n : undefined;
  }
  const n = Number.parseInt(s, 10);
  if (!Number.isFinite(n)) return undefined;
  return unit === 'factor' ? n / 100 : n / 10;
}

function inspectionDate(raw: string | undefined): string | undefined {
  const s = clean(raw);
  if (!s || !/^\d{3,4}$/.test(s)) return undefined;
  const padded = s.padStart(4, '0');
  const month = Number(padded.slice(0, 2));
  const yy = Number(padded.slice(2));
  if (month < 1 || month > 12) return undefined;
  const year = yy > 50 ? 1900 + yy : 2000 + yy;
  return `${year}-${String(month).padStart(2, '0')}`;
}

/**
 * Decide whether decimal NBI fields in a file carry explicit decimal points.
 * Pass a sample of rows (a few hundred is plenty).
 */
export function detectNbiDecimals(
  rows: Iterable<Record<string, string | undefined>>,
): 'explicit' | 'implied' {
  let checked = 0;
  for (const row of rows) {
    const items = itemLookup(row);
    for (const item of ['048', '049', '051', '052', '064']) {
      const v = clean(items.get(item));
      if (v === undefined) continue;
      if (v.includes('.')) return 'explicit';
      checked++;
    }
    if (checked > 2000) break;
  }
  return checked > 0 ? 'implied' : 'explicit';
}

/** Decode one NBI record (a row keyed by column header) into {@link NbiFields}. */
export function parseNbiRecord(
  row: Record<string, string | undefined>,
  options: NbiParseOptions = {},
): NbiFields {
  const mode = options.decimals ?? 'explicit';
  const items = itemLookup(row);
  const get = (item: string) => clean(items.get(item));
  const dec = (item: string) => decimalValue(items.get(item), DECIMAL_ITEMS[item] ?? 1, mode);
  const operatingMethod = get('063');
  const inventoryMethod = get('065');
  const structureNumber = (get('008') ?? '').replace(/^0+(?=.)/, '');
  const fields: NbiFields = { structureNumber };
  const set = <K extends keyof NbiFields>(key: K, value: NbiFields[K] | undefined) => {
    if (value !== undefined && !(typeof value === 'number' && Number.isNaN(value)))
      fields[key] = value;
  };
  set('stateCode', get('001'));
  set('countyCode', get('003'));
  set('recordType', get('005A'));
  set('featuresIntersected', get('006A'));
  set('facilityCarried', get('007'));
  set('location', get('009'));
  set('latitude', parseNbiCoordinate(items.get('016'), 'lat'));
  set('longitude', parseNbiCoordinate(items.get('017'), 'lon'));
  set('owner', get('022'));
  set('yearBuilt', intValue(items.get('027')));
  const recon = intValue(items.get('106'));
  if (recon) set('yearReconstructed', recon);
  set('averageDailyTraffic', intValue(items.get('029')));
  set('designLoad', get('031'));
  set('approachWidthM', dec('032'));
  set('statusCode', get('041')?.toUpperCase());
  set('structureKind', get('043A'));
  const type = get('043B');
  set('structureType', type ? type.padStart(2, '0') : undefined);
  set('mainSpans', intValue(items.get('045')));
  set('approachSpans', intValue(items.get('046')));
  set('maxSpanM', dec('048'));
  set('structureLengthM', dec('049'));
  set('roadwayWidthM', dec('051'));
  set('deckWidthM', dec('052'));
  set('minVerticalClearanceM', dec('053'));
  set('deckCondition', get('058'));
  set('superstructureCondition', get('059'));
  set('substructureCondition', get('060'));
  set('culvertCondition', get('062'));
  set('operatingMethod', operatingMethod?.toUpperCase());
  set('operatingRating', ratingValue(items.get('064'), operatingMethod?.toUpperCase(), mode));
  set('inventoryMethod', inventoryMethod?.toUpperCase());
  set('inventoryRating', ratingValue(items.get('066'), inventoryMethod?.toUpperCase(), mode));
  set('postingEvaluation', intValue(items.get('070')));
  set('inspectionDate', inspectionDate(items.get('090')));
  return fields;
}

/** Convert an NBI rating value to a rating factor of its reference vehicle. */
function toRatingFactor(
  value: number | undefined,
  method: string | undefined,
): { factor?: number; vehicle: RatingVehicle; noLimit: boolean; label?: string } {
  const info = NBI_RATING_METHODS[method ?? ''] ?? {
    label: 'Unknown method (assumed metric tons of MS18)',
    unit: 'tonnes' as const,
    vehicle: 'HS20' as const,
  };
  if (value === undefined || info.unit === 'none') {
    return { vehicle: info.vehicle, noLimit: false, label: info.label };
  }
  if (info.unit === 'factor') {
    return { factor: value, vehicle: info.vehicle, noLimit: false, label: info.label };
  }
  if (value >= 99.9) return { vehicle: 'HS20', noLimit: true, label: info.label };
  return { factor: value / HS20_TONNES, vehicle: 'HS20', noLimit: false, label: info.label };
}

/** Build the load rating of an NBI record, or undefined when none is on file. */
export function ratingFromNbi(f: NbiFields): LoadRating | undefined {
  const op = toRatingFactor(f.operatingRating, f.operatingMethod);
  const inv = toRatingFactor(f.inventoryRating, f.inventoryMethod);
  if (op.noLimit) {
    return { vehicle: 'HS20', noLiveLoadLimit: true, method: op.label, source: 'NBI items 63–66' };
  }
  if (op.factor === undefined) return undefined;
  const rating: LoadRating = {
    operatingFactor: op.factor,
    vehicle: op.vehicle,
    source: 'NBI items 63–66',
  };
  if (op.label) rating.method = op.label;
  // Only use the inventory factor when it is expressed against the same vehicle.
  if (inv.factor !== undefined && inv.vehicle === op.vehicle) rating.inventoryFactor = inv.factor;
  return rating;
}

/** Turn decoded NBI fields into a {@link Structure}. */
export function structureFromNbi(f: NbiFields, overrides: Partial<Structure> = {}): Structure {
  const isCulvert = f.structureType === '19';
  const structure: Structure = {
    id: f.structureNumber,
    kind: isCulvert ? 'culvert' : 'bridge',
    status: NBI_STATUS[f.statusCode ?? '']?.status ?? 'unknown',
  };
  const name = [f.facilityCarried, f.featuresIntersected && `over ${f.featuresIntersected}`]
    .filter(Boolean)
    .join(' ');
  if (name) structure.name = name;
  const rating = ratingFromNbi(f);
  if (rating) structure.rating = rating;
  if (f.maxSpanM && f.maxSpanM > 0) structure.spanM = f.maxSpanM;
  if (f.structureLengthM && f.structureLengthM > 0) structure.lengthM = f.structureLengthM;
  if (f.roadwayWidthM && f.roadwayWidthM > 0) structure.roadwayWidthM = f.roadwayWidthM;
  if (f.minVerticalClearanceM && f.minVerticalClearanceM > 0 && f.minVerticalClearanceM < 99)
    structure.verticalClearanceM = f.minVerticalClearanceM;
  if (f.postingEvaluation !== undefined && f.postingEvaluation >= 0 && f.postingEvaluation <= 5)
    structure.postingEvaluation = f.postingEvaluation;
  return { ...structure, ...overrides };
}
