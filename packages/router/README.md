# @spanweight/router

Offline, per-machine route planning over an OpenStreetMap road graph joined to the National Bridge
Inventory. Part of [Spanweight](https://github.com/lobojoel2003/Spanweight). AGPL-3.0-or-later.

- **Region files**: a compact JSON road graph with structures, places and advisories
  ([format](https://github.com/lobojoel2003/Spanweight/blob/main/docs/region-format.md)).
- **Ingestion**: `buildRegion` builds a region from Overpass JSON and decoded NBI records, splitting ways at
  junctions and joining each bridge to the road it carries.
- **Assessment**: `assessNetwork` evaluates every structure, road restriction and advisory for one machine
  state with [`@spanweight/clearance`](../clearance).
- **Routing**: `findRoute` runs A* between two points snapped part-way along roads, respecting one-way
  streets and blocking only the parts of roads that pass a failing structure.
- **Trip planning**: `planTrip` returns the clear route, the shortest route and why it fails, and load advice.
- **Directions**: `buildDirections` gives turn-by-turn steps with the structures crossed on each.

```ts
import { RegionGraph, planTrip, buildDirections } from '@spanweight/router';
import { TRACTOR_GRAIN_CART, IOWA_IOH_RULES } from '@spanweight/clearance';

const graph = RegionGraph.fromJSON(await (await fetch('/regions/audubon-ia.json')).json());
const start = graph.snap([-94.93, 41.72])!; // field gate
const end = graph.snap([-94.91, 41.74])!; // bin site

const plan = planTrip(graph, { profile: TRACTOR_GRAIN_CART, load: 'loaded' }, start, end, {
  rules: IOWA_IOH_RULES,
});
plan.safe?.distanceM; // the route that clears every structure
plan.shortest?.crossings.filter((c) => c.finding.evaluation.verdict === 'fail'); // why the short way is red
plan.advice; // e.g. the heaviest load that opens the shortest route
buildDirections(graph, plan.safe!);
```

## License

[AGPL-3.0-or-later](https://github.com/lobojoel2003/Spanweight/blob/main/LICENSE)
