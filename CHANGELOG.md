# Changelog

All notable changes to Spanweight are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/). Every CI build also carries a build
number (the GitHub Actions run number), shown in the app's About box.

## [Unreleased]

## [1.0.0] - 2026-12-17

First release.

### Web app and offline PWA

- Plan field-to-field routes for a machine, empty, loaded or anywhere in between, that clear every bridge, culvert and pinch point.
- Draws the clear route in green and the shortest route in red, and lists exactly which structures make the shortest route fail and why.
- Load advice: the heaviest load that opens the shortest route, or any route when nothing clears (e.g. "carry at most 175 bu").
- Bridge panel with every check (status, posted limits, state implement limits, load rating, width, height), capacity bars and the inventory record.
- Machine profiles with empty and loaded axle loads, axle spacing, width, height and configurations such as a combine's header mounted or on its cart. Five presets; create and edit your own.
- Closures and embargoes for county engineers and crews: close or embargo a bridge, close or restrict a road, add notices, with date windows. Export, import, load from a URL, or share as a link.
- Share any route as a link carrying the machine, load, trip, rules and (optionally) a custom machine and advisories.
- Works offline in the cab: the app, region data and checks are cached by a service worker; installable as an app.
- Day and night themes, US and metric units, desktop sidebar and phone bottom sheet.
- Fictional Prairie Bend County demo region, generated through the same OpenStreetMap + NBI pipeline as real data.

### `@spanweight/clearance` (Apache-2.0)

- `evaluateCrossing` turns posting, load rating and width into pass / caution / fail with reasons.
- Exact moving-load maximum moment and shear on simple spans; comparison with HS20 (MS18) and HL-93 reference vehicles including dynamic allowance.
- NBI decoding (items 8, 16, 17, 41, 43, 45, 48, 49, 51, 52, 53, 58–66, 70, 90, ...), rating-factor and metric-ton methods, implied or explicit decimals.
- Rule sets: postings and ratings, Iowa implements of husbandry (20,000 lb per axle, 80,000 lb gross on bridges), and strict.
- `maxLoadFraction` finds the heaviest load that clears a structure.

### `@spanweight/router` (AGPL-3.0)

- Compact region file format; road graph from Overpass JSON; NBI-to-road conflation by distance, bridge tags and road names.
- A* routing with partial edges at both ends, one-way streets, per-machine blocking and caution penalties.
- Trip planner with shortest-vs-clear comparison, load advice and turn-by-turn directions.

### Tooling

- Region builder CLI for any county from OpenStreetMap and the FHWA NBI (`npm run region`).
- CI on Node 22 and 24 (format, lint, typecheck, unit tests with coverage, build, Playwright end-to-end tests), CodeQL, GitHub Pages deployment, tagged releases with build numbers, checksums and npm packages.

[Unreleased]: https://github.com/lobojoel2003/Spanweight/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/lobojoel2003/Spanweight/releases/tag/v1.0.0
