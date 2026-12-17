#!/usr/bin/env -S npx tsx
/**
 * Write the fictional Prairie Bend County demo region and refresh the region
 * index next to it. Usage: tsx src/demo.ts --out <dir>/demo.json
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { buildDemoRegion } from './demoRegion.js';
import { writeRegionIndex } from './regionIndex.js';

const outArg = process.argv.indexOf('--out');
const out = resolve(outArg > 0 ? (process.argv[outArg + 1] ?? 'demo.json') : 'demo.json');
const { region } = buildDemoRegion();
mkdirSync(dirname(out), { recursive: true });
const json = JSON.stringify(region);
writeFileSync(out, json);
console.log(
  `Wrote ${out} (${(json.length / 1024).toFixed(0)} KB): ${region.edges.length} road segments, ${region.structures.length} structures, ${region.places.length} places.`,
);
const index = writeRegionIndex(dirname(out));
console.log(`Indexed ${index.length} region(s) in ${dirname(out)}/index.json`);
