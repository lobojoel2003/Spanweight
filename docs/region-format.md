# Region file format (version 1)

A region file is a single JSON document holding everything Spanweight needs to plan routes in an area
offline. The app stores imported regions in IndexedDB. Types are in
[`packages/router/src/region.ts`](../packages/router/src/region.ts).

```jsonc
{
  "format": "spanweight-region",
  "version": 1,
  "id": "audubon-ia",
  "name": "Audubon County, Iowa",
  "jurisdiction": "US-IA", // suggests the Iowa rule set
  "bbox": [-95.156, 41.505, -94.7, 41.864],
  "basemap": true, // false for fictional data
  "builtAt": "2026-12-17T00:00:00Z",
  "sources": [{ "name": "OpenStreetMap contributors", "license": "ODbL 1.0" }],
  "nodes": [-95.1, 41.6, -95.09, 41.6], // flat [lon, lat, ...]
  "edges": [
    {
      "a": 0,
      "b": 1, // node indices
      "g": "_p~iF~ps|U_ulLnnqC", // geometry, encoded polyline (precision 6)
      "len": 812.4, // metres
      "c": "unclassified", // road class
      "s": "gravel", // surface
      "n": "250th Street",
      "br": 1, // tagged bridge in OSM
      "lim": { "w": 3.2, "src": "OpenStreetMap sign tags" },
      "w": 123456, // OSM way id
    },
  ],
  "structures": [
    {
      "id": "301540", // NBI structure number
      "lon": -95.095,
      "lat": 41.6,
      "edge": 0,
      "offset": 406.2, // where it sits on the graph
      "match": { "method": "bridge-way", "distanceM": 8.1 },
      "nbi": {
        "statusCode": "P",
        "operatingRating": 18.1,
        "operatingMethod": "1",
        "maxSpanM": 12.2,
      },
      "posting": { "grossKg": 9071.8, "source": "Posted sign (OpenStreetMap)" },
    },
  ],
  "places": [
    { "id": "coop", "kind": "elevator", "name": "Co-op elevator", "lon": -95.0, "lat": 41.7 },
  ],
  "water": [{ "kind": "river", "name": "East Nishnabotna River", "g": "..." }],
  "advisories": [], // closures and embargoes published with the region
}
```

## Advisory files

County engineers can publish closures and embargoes separately:

```json
{
  "format": "spanweight-advisories",
  "version": 1,
  "regionId": "audubon-ia",
  "issuedBy": "Audubon County Engineer",
  "advisories": [
    {
      "id": "2026-031",
      "target": { "kind": "structure", "id": "301540" },
      "type": "embargo",
      "grossKg": 13607.8,
      "reason": "Pile section loss",
      "from": "2026-10-20",
      "createdAt": "2026-10-20T15:00:00Z"
    }
  ]
}
```

`type` is one of `closure`, `embargo` (`grossKg`, `axleKg`), `width` (`widthM`), `height` (`heightM`) or
`notice`. Targets are a structure (`{ "kind": "structure", "id": ... }`) or a road edge
(`{ "kind": "edge", "edge": 12, "way": 123456 }`). Advisories are in force between `from` and `until`
(inclusive, either optional).

## Building a region

```bash
npm ci && npm run build:libs
npm run region -w @spanweight/data -- --preset audubon-ia
# or any area:
npm run region -w @spanweight/data -- --id my-county --name "My County" \
  --bbox -95.15,41.50,-94.70,41.86 --state IA --jurisdiction US-IA
```

The builder downloads roads, waterways and places from the Overpass API and the state's NBI delimited file
from FHWA (both cached in `tools/data/cache`), joins them and writes `tools/data/out/<id>.json`. Open that
file from the region menu in the app. The **Build a county region** workflow does the same on GitHub Actions
and can attach the result to a release.
