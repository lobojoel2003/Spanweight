/** Write regions/index.json listing every region file in a directory. */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { validateRegionFile } from '@spanweight/router';

export interface IndexEntry {
  id: string;
  name: string;
  description?: string;
  fictional?: boolean;
  url: string;
}

export function writeRegionIndex(dir: string): IndexEntry[] {
  const entries: IndexEntry[] = [];
  for (const file of readdirSync(dir).sort()) {
    if (!file.endsWith('.json') || file === 'index.json') continue;
    try {
      const r = validateRegionFile(JSON.parse(readFileSync(join(dir, file), 'utf8')));
      const e: IndexEntry = { id: r.id, name: r.name, url: `regions/${file}` };
      if (r.description) e.description = r.description;
      if (r.fictional) e.fictional = true;
      entries.push(e);
    } catch {
      /* not a region file */
    }
  }
  // Real regions first, the demo last.
  entries.sort(
    (a, b) => Number(!!a.fictional) - Number(!!b.fictional) || a.name.localeCompare(b.name),
  );
  writeFileSync(join(dir, 'index.json'), JSON.stringify({ regions: entries }, null, 2) + '\n');
  return entries;
}
