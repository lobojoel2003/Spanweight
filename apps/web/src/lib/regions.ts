/**
 * Region catalogue: regions shipped with the app (public/regions/index.json)
 * plus region files the user imported, kept in IndexedDB for offline use.
 */
import { del, get, set } from 'idb-keyval';
import { validateRegionFile, type RegionFile } from '@spanweight/router';

export interface RegionEntry {
  id: string;
  name: string;
  description?: string;
  fictional?: boolean;
  /** Relative URL for shipped regions. */
  url?: string;
  source: 'builtin' | 'imported';
}

const IMPORTED_KEY = 'regions:imported';
const regionKey = (id: string) => `region:${id}`;

export function assetUrl(path: string): string {
  return `${import.meta.env.BASE_URL}${path.replace(/^\//, '')}`;
}

export async function listRegions(): Promise<RegionEntry[]> {
  let builtin: RegionEntry[] = [];
  try {
    const res = await fetch(assetUrl('regions/index.json'));
    if (res.ok) {
      const data = (await res.json()) as { regions: Omit<RegionEntry, 'source'>[] };
      builtin = data.regions.map((r) => ({ ...r, source: 'builtin' as const }));
    }
  } catch {
    /* offline without a cached index: fall back to the demo below */
  }
  if (!builtin.length) {
    builtin = [
      {
        id: 'demo',
        name: 'Prairie Bend County (demo)',
        url: 'regions/demo.json',
        fictional: true,
        source: 'builtin',
      },
    ];
  }
  let imported: RegionEntry[] = [];
  try {
    imported = ((await get<RegionEntry[]>(IMPORTED_KEY)) ?? []).map((r) => ({
      ...r,
      source: 'imported' as const,
    }));
  } catch {
    /* IndexedDB unavailable (private mode) */
  }
  const ids = new Set(imported.map((r) => r.id));
  return [...imported, ...builtin.filter((r) => !ids.has(r.id))];
}

export async function loadRegion(entry: RegionEntry): Promise<RegionFile> {
  if (entry.source === 'imported') {
    const data = await get<RegionFile>(regionKey(entry.id));
    if (!data) throw new Error(`Region "${entry.name}" is no longer stored on this device.`);
    return validateRegionFile(data);
  }
  const res = await fetch(assetUrl(entry.url ?? `regions/${entry.id}.json`));
  if (!res.ok) throw new Error(`Could not load region "${entry.name}" (${res.status}).`);
  return validateRegionFile(await res.json());
}

/** Store a region file on this device so it works offline. */
export async function importRegion(data: unknown): Promise<RegionEntry> {
  const region = validateRegionFile(data);
  await set(regionKey(region.id), region);
  const list = (await get<RegionEntry[]>(IMPORTED_KEY)) ?? [];
  const entry: RegionEntry = { id: region.id, name: region.name, source: 'imported' };
  if (region.description) entry.description = region.description;
  if (region.fictional) entry.fictional = true;
  await set(IMPORTED_KEY, [...list.filter((r) => r.id !== region.id), entry]);
  return entry;
}

export async function removeImportedRegion(id: string): Promise<void> {
  await del(regionKey(id));
  const list = (await get<RegionEntry[]>(IMPORTED_KEY)) ?? [];
  await set(
    IMPORTED_KEY,
    list.filter((r) => r.id !== id),
  );
}

export async function fetchJson(url: string): Promise<unknown> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download failed (${res.status} ${res.statusText}).`);
  return res.json();
}
