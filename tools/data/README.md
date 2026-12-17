# @spanweight/data

Builds Spanweight region files.

- `npm run demo -w @spanweight/data` writes the fictional **Prairie Bend County** demo region to
  `apps/web/public/regions/` (run automatically by `npm run build`). It is generated as
  OpenStreetMap-style elements and NBI-format rows and passed through the same pipeline as real data.
- `npm run region -w @spanweight/data -- --help` builds a real region from the Overpass API and the FHWA
  National Bridge Inventory. See [docs/region-format.md](../../docs/region-format.md#building-a-region).

Downloads are cached in `cache/`; output goes to `out/` (both git-ignored).
