<div align="center">

<img src="apps/web/public/favicon.svg" alt="Spanweight logo: a weight above a truss bridge" width="96" height="96" />

# Spanweight

**Farm machinery routes around weak bridges.**

Pick a machine, loaded or empty. Pick a field and the bin site or elevator. Spanweight draws the route that
clears every span and pinch point, shows why the shortest route is red, and works offline in the cab.

[![CI](https://github.com/lobojoel2003/Spanweight/actions/workflows/ci.yml/badge.svg)](https://github.com/lobojoel2003/Spanweight/actions/workflows/ci.yml)
[![Deploy](https://github.com/lobojoel2003/Spanweight/actions/workflows/pages.yml/badge.svg)](https://github.com/lobojoel2003/Spanweight/actions/workflows/pages.yml)
[![Release](https://img.shields.io/github/v/release/lobojoel2003/Spanweight?sort=semver)](https://github.com/lobojoel2003/Spanweight/releases)
[![App license: AGPL-3.0](https://img.shields.io/badge/app-AGPL--3.0-blue)](LICENSE)
[![Library license: Apache-2.0](https://img.shields.io/badge/library-Apache--2.0-green)](packages/clearance/LICENSE)

[**Open the app**](https://lobojoel2003.github.io/Spanweight/) ·
[How it decides](docs/how-it-works.md) ·
[Build your county](docs/region-format.md#building-a-region) ·
[Releases](https://github.com/lobojoel2003/Spanweight/releases)

<img src="docs/images/hero.png" alt="Spanweight showing a loaded grain cart's clear route in green, and the shorter route in red dashes crossing a 10-ton bridge it must not cross" width="100%" />

</div>

## Why

A loaded grain cart can outweigh a semi, and many country bridges between fields cannot carry it.

- The Federal Highway Administration counts about **60,000 weight-restricted bridges**, 80% of them on local
  roads where farm equipment travels, and puts a loaded grain cart combination at **44 tons**
  ([FHWA](https://ops-dr.fhwa.dot.gov/publications/fhwahop16068/index.htm)).
- In Iowa, **4,787 of 19,008 county bridges are embargoed**, an 875-bushel grain cart weighs 68,700 pounds,
  and farm implements may put only 20,000 pounds per axle and 80,000 pounds in all on a bridge. The same
  brochure notes that posting signs just for farm equipment is impractical
  ([Iowa DOT](https://iowadot.gov/pdf_files/778.pdf)).
- In Audubon County, Iowa, a tractor and grain cart of about 90,000 pounds collapsed a bridge posted at
  9 tons ([county incident report](https://www.hardincountyia.gov/media/Page-Documents/Closed%20Roads%20&%20Embargoed%20Bridges/AudubonCoIncident.pdf)).

Today the guidance is to read signs and fill in checklists. Spanweight models the actual machine — tractor,
cart and header — against each bridge's posting, load rating and width, before anyone leaves the field.

## What it does

<table>
<tr>
<td width="50%"><img src="docs/images/bridge-detail.png" alt="Bridge panel listing each check for a loaded grain cart on a posted truss: posted gross limit fails, load rating fails, width passes" /></td>
<td width="50%"><img src="docs/images/load-advice.png" alt="Under Iowa implement rules no route clears; Spanweight explains the blocking limits and suggests the heaviest load that gets through" /></td>
</tr>
<tr>
<td><b>Every check, with numbers.</b> Tap any bridge: status, posted limits, state implement limits, load rating, width and height, each with demand against capacity and the inventory record behind it.</td>
<td><b>Why the shortest route is red — and what would fix it.</b> When the short way fails only on weight, Spanweight finds the heaviest load that clears it. When nothing clears, it says what blocks the trip and how much to carry instead.</td>
</tr>
<tr>
<td><img src="docs/images/night-combine.png" alt="Night theme with a combine travelling with its header on the transport cart; the route clears every span" /></td>
<td><img src="docs/images/closures.png" alt="Closures tab: a county engineer embargoing the Meadow Avenue bridge to 15 tons" /></td>
</tr>
<tr>
<td><b>Each machine, each configuration.</b> Empty and loaded axle loads, axle spacing, and width with and without the header. A combine with its 40 ft header mounted has nowhere to go; on its header cart it does.</td>
<td><b>County engineers add closures and embargoes.</b> Close or embargo a bridge, close a road, leave a notice, with dates. Export a file to publish, or send crews a link. Routes respect them at once.</td>
</tr>
</table>

<img src="docs/images/phone.png" alt="Spanweight on a phone: map with the route above a bottom sheet with the machine and trip" width="260" align="right" />

- **Offline in the cab.** An installable PWA: the app, the region's roads and bridges, and every check run on
  the device. The map is drawn from the region data itself, so it works with no signal.
- **Share a route as a link.** The link carries the machine, load, trip and rules — and a custom machine or
  closures when you want — so the whole harvest crew sees the same route.
- **Partial loads.** Slide from empty to full and watch bridges change colour.
- **Day and night themes**, US and metric units, big touch targets, desktop and phone layouts.
- **Your county.** Build a region from OpenStreetMap and the National Bridge Inventory with one command.
- **A library for everyone else.** [`@spanweight/clearance`](packages/clearance) (Apache-2.0) turns
  posting, rating and width into a pass or fail for a machine — usable in any routing engine.

<br clear="right" />

## Try it

**[lobojoel2003.github.io/Spanweight](https://lobojoel2003.github.io/Spanweight/)** opens with _Prairie Bend
County_, a fictional county made for the demo: a loaded grain cart heading from the _Creek Bottom_ field to
the home bins. The direct way crosses a 1928 pony truss posted at 10 tons; the clear route goes round by the
county-road bridge. Try the combine with its header mounted, switch on Iowa implement rules in Settings, or
add a closure.

To install it, use your browser's **Install app** / **Add to Home Screen**.

### Your county

```bash
git clone https://github.com/lobojoel2003/Spanweight.git && cd Spanweight
npm ci && npm run build:libs
npm run region -w @spanweight/data -- --preset audubon-ia
# any area: --id my-county --name "My County" --bbox W,S,E,N --state IA --jurisdiction US-IA
```

This downloads roads from OpenStreetMap (Overpass API) and the state's file from the
[FHWA National Bridge Inventory](https://www.fhwa.dot.gov/bridge/nbi.cfm), joins each bridge to the road it
carries, and writes `tools/data/out/<id>.json`. In the app, open the region menu (under the logo) and choose
**Open region file**. It stays on the device and works offline. The **Build a county region** workflow does
the same on GitHub Actions. See the [region format](docs/region-format.md).

## How it decides

| Verdict        | When                                                                                              |
| -------------- | ------------------------------------------------------------------------------------------------- |
| 🟢 **Clears**  | Every check passes with margin.                                                                   |
| 🟠 **Caution** | Legal and within capacity, but little margin, incomplete records, or a county notice.             |
| 🔴 **Fails**   | Closed; over a posted, embargo or state implement limit; over the load rating; too wide; too low. |

Load ratings are compared by **load effect**, not by weight: Spanweight computes the exact maximum bending
moment and shear that the machine's own axles produce on the span, and compares them with the rated
capacity for the HS20 or HL-93 rating vehicle, with the same impact allowance. A loaded 875-bushel cart puts
over 60,000 lb on one axle, so on a 40 ft span it loads a bridge like a 51-ton HS20 truck. The details and
limits are in **[docs/how-it-works.md](docs/how-it-works.md)**.

> [!IMPORTANT]
> Spanweight is a planning aid, not a permit or an engineering evaluation. Posted signs, embargoes and the
> county engineer always govern. Inventory data can be out of date. If in doubt, stop and call the county.

## The library

```bash
npm install @spanweight/clearance
```

```ts
import { TRACTOR_GRAIN_CART, checkMachine, shortTonsToKg } from '@spanweight/clearance';

const result = checkMachine(
  TRACTOR_GRAIN_CART,
  { load: 'loaded' },
  {
    id: '301540',
    status: 'posted',
    posting: { grossKg: shortTonsToKg(15) },
    rating: { operatingFactor: 0.56, vehicle: 'HS20' },
    spanM: 12.2,
    roadwayWidthM: 5.5,
  },
);
result.verdict; // 'fail'
result.summary; // 'Weighs 49.3 tons; posted limit is 15.0 tons.'
```

It also reads National Bridge Inventory records directly. See the [library README](packages/clearance/README.md).

## Architecture

```mermaid
flowchart LR
  OSM["OpenStreetMap<br/>Overpass API"] --> B
  NBI["FHWA National<br/>Bridge Inventory"] --> B
  B["tools/data<br/>region builder"] --> R[("Region file<br/>roads · bridges · places")]
  R --> P
  subgraph W["apps/web — offline PWA"]
    M["MapLibre map"] --- P["Planner UI"]
  end
  P --> RT["@spanweight/router<br/>graph · A* · trip plan"]
  RT --> C["@spanweight/clearance<br/>pass · caution · fail"]
  A[("Advisories<br/>closures · embargoes")] --> RT
```

| Path                                       | What                                                                                | License           |
| ------------------------------------------ | ----------------------------------------------------------------------------------- | ----------------- |
| [`packages/clearance`](packages/clearance) | Machine profiles, load effects, NBI decoding, rule sets, verdicts                   | Apache-2.0        |
| [`packages/router`](packages/router)       | Region format, OSM ingestion, NBI conflation, A* routing, trip planning, directions | AGPL-3.0-or-later |
| [`tools/data`](tools/data)                 | Region builder CLI and the fictional demo county                                    | AGPL-3.0-or-later |
| [`apps/web`](apps/web)                     | Preact + MapLibre web app and PWA                                                   | AGPL-3.0-or-later |

Routing runs in the browser on a compact road graph rather than on a routing server, because every machine
state needs its own set of blocked edges and the cab often has no signal.

## Development

```bash
npm ci
npm run dev          # http://localhost:5173
npm run check        # prettier, eslint, typecheck, unit tests
npm run build        # libraries, demo region, web app
npm run test:e2e     # Playwright end-to-end tests (npx playwright install chromium in apps/web once)
```

Node 22 or newer. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Versions and releases

Spanweight uses [semantic versioning](https://semver.org/); every package moves together. Each CI build is
stamped with its GitHub Actions run number and commit, shown in the app's About box (for example
`v1.0.0 · build 42 · 3f9c1ab`). Pushing a `vX.Y.Z` tag publishes a [release](https://github.com/lobojoel2003/Spanweight/releases)
with the web app bundle, the library packages, the demo region and checksums; pushing to `main` deploys the
app. See [docs/releasing.md](docs/releasing.md) and the [changelog](CHANGELOG.md).

## Related work

- [mapup-osm-bridge-editor](https://github.com/mapup/mapup-osm-bridge-editor) adds bridge data to
  OpenStreetMap for truck routing.
- [farm-equipment-routing-optimizer](https://github.com/ConnorOswalt/farm-equipment-routing-optimizer)
  works on routing for farm equipment.

Spanweight's focus is the machine combination itself — tractor, cart and header, loaded or empty — checked
against each structure's posting, load rating and width.

## License

The web app, router and data tools are licensed under the [GNU AGPL v3 or later](LICENSE). The
[`@spanweight/clearance`](packages/clearance) library is licensed under [Apache-2.0](packages/clearance/LICENSE)
so it can be used in any routing engine. Map data © OpenStreetMap contributors (ODbL). National Bridge
Inventory data is published by the U.S. Federal Highway Administration.
