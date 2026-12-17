/**
 * Source data for real regions: OpenStreetMap via the Overpass API and the
 * National Bridge Inventory delimited files published by FHWA.
 */
import { detectNbiDecimals, parseNbiRecord, type NbiFields } from '@spanweight/clearance';
import { parseDelimited, type OsmData } from '@spanweight/router';

export type BBox = [number, number, number, number];

export interface RegionPreset {
  id: string;
  name: string;
  /** Approximate county bounds [west, south, east, north]. */
  bbox: BBox;
  /** Two-letter state abbreviation used in NBI file names. */
  state: string;
  jurisdiction: string;
}

/** Ready-made areas (bounding boxes are approximate county extents). */
export const PRESETS: Record<string, RegionPreset> = {
  'audubon-ia': {
    id: 'audubon-ia',
    name: 'Audubon County, Iowa',
    bbox: [-95.156, 41.505, -94.7, 41.864],
    state: 'IA',
    jurisdiction: 'US-IA',
  },
  'hardin-ia': {
    id: 'hardin-ia',
    name: 'Hardin County, Iowa',
    bbox: [-93.5, 42.208, -93.026, 42.561],
    state: 'IA',
    jurisdiction: 'US-IA',
  },
};

export const DEFAULT_OVERPASS_URL = 'https://overpass-api.de/api/interpreter';
export const USER_AGENT = 'spanweight-region-builder (+https://github.com/lobojoel2003/Spanweight)';

const ROAD_TYPES =
  'trunk|trunk_link|primary|primary_link|secondary|secondary_link|tertiary|tertiary_link|unclassified|residential|living_street|service|track|road';

/** Overpass QL for roads, waterways, railways and trip places in a bounding box. */
export function overpassQuery(bbox: BBox): string {
  const [w, s, e, n] = bbox;
  const b = `(${s},${w},${n},${e})`;
  return [
    '[out:json][timeout:600][maxsize:1073741824];',
    '(',
    `  way["highway"~"^(${ROAD_TYPES})$"]${b};`,
    `  way["waterway"~"^(river|stream|canal)$"]${b};`,
    `  way["railway"="rail"]${b};`,
    ');',
    'out body;',
    '>;',
    'out skel qt;',
    '(',
    `  node["place"~"^(city|town|village|hamlet)$"]${b};`,
    `  nwr["man_made"="silo"]${b};`,
    `  nwr["building"~"^(silo|grain_silo)$"]${b};`,
    `  nwr["landuse"="farmyard"]["name"]${b};`,
    ');',
    'out center tags;',
  ].join('\n');
}

export async function fetchOverpass(bbox: BBox, url = DEFAULT_OVERPASS_URL): Promise<OsmData> {
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'User-Agent': USER_AGENT,
    },
    body: new URLSearchParams({ data: overpassQuery(bbox) }),
  });
  if (!res.ok) throw new Error(`Overpass API answered ${res.status} ${res.statusText}`);
  const data = (await res.json()) as OsmData;
  if (!Array.isArray(data.elements)) throw new Error('Overpass response has no elements.');
  return data;
}

/** URL of a state's NBI delimited file for a year, e.g. IA24.txt for 2024. */
export function nbiUrl(state: string, year: number): string {
  const yy = String(year).slice(-2);
  return `https://www.fhwa.dot.gov/bridge/nbi/${year}/delimited/${state.toUpperCase()}${yy}.txt`;
}

export async function fetchNbiText(state: string, year: number): Promise<string> {
  const url = nbiUrl(state, year);
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
  if (!res.ok) throw new Error(`NBI download failed: ${res.status} ${res.statusText} for ${url}`);
  return await res.text();
}

/** Parse an NBI delimited file and keep route-on-structure records inside the box. */
export function nbiRecordsInBox(text: string, bbox: BBox, margin = 0.02): NbiFields[] {
  const rows = parseDelimited(text);
  const decimals = detectNbiDecimals(rows.slice(0, 500));
  const [w, s, e, n] = bbox;
  const out: NbiFields[] = [];
  for (const row of rows) {
    const f = parseNbiRecord(row, { decimals });
    if (f.latitude === undefined || f.longitude === undefined) continue;
    if (f.recordType && f.recordType !== '1') continue;
    if (f.longitude < w - margin || f.longitude > e + margin) continue;
    if (f.latitude < s - margin || f.latitude > n + margin) continue;
    out.push(f);
  }
  return out;
}

export function parseBBox(value: string): BBox {
  const parts = value.split(',').map((v) => Number.parseFloat(v.trim()));
  if (parts.length !== 4 || parts.some((v) => !Number.isFinite(v)))
    throw new Error('Bounding box must be "west,south,east,north" in decimal degrees.');
  const [w, s, e, n] = parts as BBox;
  if (w >= e || s >= n) throw new Error('Bounding box must have west < east and south < north.');
  if (Math.abs(s) > 90 || Math.abs(n) > 90 || Math.abs(w) > 180 || Math.abs(e) > 180)
    throw new Error('Bounding box is outside valid coordinates.');
  return [w, s, e, n];
}
