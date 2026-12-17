#!/usr/bin/env -S npx tsx
/**
 * Build a Spanweight region file from OpenStreetMap and the National Bridge Inventory.
 *
 *   npm run region -w @spanweight/data -- --preset audubon-ia
 *   npm run region -w @spanweight/data -- --id my-area --name "My area" \
 *       --bbox -95.15,41.50,-94.70,41.86 --state IA --jurisdiction US-IA
 *
 * Downloads are cached in tools/data/cache. Use --osm-file / --nbi-file to
 * build from files you already have.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { buildRegion, parseAdvisoryFile, type OsmData } from '@spanweight/router';
import {
  DEFAULT_OVERPASS_URL,
  PRESETS,
  fetchNbiText,
  fetchOverpass,
  nbiRecordsInBox,
  nbiUrl,
  parseBBox,
  type BBox,
} from './sources.js';

const here = dirname(fileURLToPath(import.meta.url));

const HELP = `Build a Spanweight region file from OpenStreetMap and the National Bridge Inventory.

Options:
  --preset <id>          One of: ${Object.keys(PRESETS).join(', ')}
  --id <id>              Region id (letters, digits, dashes)
  --name <name>          Region name shown in the app
  --bbox <w,s,e,n>       Bounding box in decimal degrees
  --state <XX>           Two-letter state for the NBI file (e.g. IA)
  --jurisdiction <code>  ISO 3166-2 code used to suggest rules (e.g. US-IA)
  --nbi-year <year>      NBI data year (default 2024)
  --nbi-file <path>      Use a local NBI delimited file instead of downloading
  --osm-file <path>      Use a local Overpass JSON file instead of downloading
  --advisories <path>    Embed a Spanweight advisory file in the region
  --overpass-url <url>   Overpass API endpoint (default ${DEFAULT_OVERPASS_URL})
  --out <path>           Output file (default tools/data/out/<id>.json)
  --help                 Show this help
`;

async function main() {
  const { values } = parseArgs({
    options: {
      preset: { type: 'string' },
      id: { type: 'string' },
      name: { type: 'string' },
      bbox: { type: 'string' },
      state: { type: 'string' },
      jurisdiction: { type: 'string' },
      'nbi-year': { type: 'string', default: '2024' },
      'nbi-file': { type: 'string' },
      'osm-file': { type: 'string' },
      advisories: { type: 'string' },
      'overpass-url': { type: 'string', default: DEFAULT_OVERPASS_URL },
      out: { type: 'string' },
      help: { type: 'boolean', default: false },
    },
  });
  if (values.help) {
    process.stdout.write(HELP);
    return;
  }
  const preset = values.preset ? PRESETS[values.preset] : undefined;
  if (values.preset && !preset) throw new Error(`Unknown preset "${values.preset}".`);
  const id = values.id ?? preset?.id;
  const name = values.name ?? preset?.name;
  const bbox: BBox | undefined = values.bbox ? parseBBox(values.bbox) : preset?.bbox;
  const state = values.state ?? preset?.state;
  const jurisdiction = values.jurisdiction ?? preset?.jurisdiction;
  const year = Number.parseInt(values['nbi-year'] ?? '2024', 10);
  if (!id || !/^[a-z0-9][a-z0-9-]*$/i.test(id))
    throw new Error('Give --id (letters, digits, dashes) or --preset.');
  if (!name) throw new Error('Give --name or --preset.');
  if (!bbox) throw new Error('Give --bbox or --preset.');

  const cache = join(here, '..', 'cache');
  mkdirSync(cache, { recursive: true });

  let osm: OsmData;
  if (values['osm-file']) {
    osm = JSON.parse(readFileSync(values['osm-file'], 'utf8')) as OsmData;
  } else {
    const cached = join(cache, `osm-${id}.json`);
    if (existsSync(cached)) {
      console.log(`Using cached OpenStreetMap data ${cached}`);
      osm = JSON.parse(readFileSync(cached, 'utf8')) as OsmData;
    } else {
      console.log(
        `Downloading OpenStreetMap roads for ${bbox.join(',')} from ${values['overpass-url']} …`,
      );
      osm = await fetchOverpass(bbox, values['overpass-url']);
      writeFileSync(cached, JSON.stringify(osm));
    }
  }

  let nbiText = '';
  if (values['nbi-file']) {
    nbiText = readFileSync(values['nbi-file'], 'utf8');
  } else if (state) {
    const cached = join(cache, `nbi-${state.toUpperCase()}${year}.txt`);
    if (existsSync(cached)) {
      console.log(`Using cached NBI file ${cached}`);
      nbiText = readFileSync(cached, 'utf8');
    } else {
      console.log(`Downloading ${nbiUrl(state, year)} …`);
      nbiText = await fetchNbiText(state, year);
      writeFileSync(cached, nbiText);
    }
  } else {
    console.warn('No --state or --nbi-file: building without National Bridge Inventory records.');
  }
  const nbi = nbiText ? nbiRecordsInBox(nbiText, bbox) : [];

  const sources = [
    {
      name: 'OpenStreetMap contributors',
      url: 'https://www.openstreetmap.org/copyright',
      license: 'ODbL 1.0',
    },
  ];
  if (nbiText) {
    sources.push({
      name: `FHWA National Bridge Inventory ${year}`,
      url: state ? nbiUrl(state, year) : 'https://www.fhwa.dot.gov/bridge/nbi/ascii.cfm',
      license: 'Public domain (U.S. Government work)',
    });
  }

  const { region, report } = buildRegion({
    id,
    name,
    bbox,
    osm,
    nbi,
    sources,
    ...(jurisdiction ? { jurisdiction } : {}),
    basemap: true,
  });
  if (values.advisories) {
    region.advisories = parseAdvisoryFile(
      JSON.parse(readFileSync(values.advisories, 'utf8')),
    ).advisories;
  }

  const out = resolve(values.out ?? join(here, '..', 'out', `${id}.json`));
  mkdirSync(dirname(out), { recursive: true });
  const json = JSON.stringify(region);
  writeFileSync(out, json);
  console.log(`\nWrote ${out} (${(json.length / 1024 / 1024).toFixed(1)} MB)`);
  console.log(
    `  roads: ${report.ways} ways → ${report.edges} segments, ${report.nodes} junctions (${report.droppedEdges} disconnected segments dropped)`,
  );
  console.log(
    `  bridges: ${report.nbiRecords} NBI records; matched ${report.matched.bridgeWay} to bridge ways, ${report.matched.name} by name, ${report.matched.nearest} by distance; ${report.unmatched} unmatched`,
  );
  console.log(`  ${report.osmOnlyBridges} OpenStreetMap bridges without an NBI record`);
  console.log(`  ${report.places} places`);
}

main().catch((err: unknown) => {
  console.error(`\nError: ${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 1;
});
