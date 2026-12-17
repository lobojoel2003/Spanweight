# @spanweight/clearance

Turn a bridge's **posting, load rating and width** into a **pass / caution / fail** verdict for a specific farm
machine — loaded or empty, header on or off — with a reason a driver can act on.

Part of [Spanweight](https://github.com/lobojoel2003/Spanweight). Apache-2.0. No dependencies. Works in
browsers and Node.

```bash
npm install @spanweight/clearance
```

## Example

```ts
import {
  TRACTOR_GRAIN_CART,
  checkMachine,
  shortTonsToKg,
  type Structure,
} from '@spanweight/clearance';

const bridge: Structure = {
  id: '301540',
  status: 'posted',
  posting: { grossKg: shortTonsToKg(15), source: 'Posted sign' },
  rating: { operatingFactor: 0.56, inventoryFactor: 0.34, vehicle: 'HS20' }, // 18.1 t of MS18
  spanM: 12.2,
  roadwayWidthM: 5.5,
};

const result = checkMachine(TRACTOR_GRAIN_CART, { load: 'loaded' }, bridge);
result.verdict; // 'fail'
result.summary; // 'Weighs 49.3 tons; posted limit is 15.0 tons.'
result.checks.map((c) => `${c.verdict}: ${c.message}`);
// [ 'pass: Posted for load.',
//   'fail: Weighs 49.3 tons; posted limit is 15.0 tons.',
//   'fail: Loads this 40 ft span like an HS20 truck of 51.2 tons; operating rating is 20.0 tons.',
//   'pass: 6 ft to spare; roadway is 18 ft 1 in.' ]
```

### Straight from the National Bridge Inventory

```ts
import {
  parseNbiRecord,
  structureFromNbi,
  checkMachine,
  TRACTOR_GRAIN_CART,
} from '@spanweight/clearance';

// A row from an FHWA NBI delimited file, keyed by column header.
const fields = parseNbiRecord(row);
const verdict = checkMachine(TRACTOR_GRAIN_CART, { load: 'empty' }, structureFromNbi(fields));
```

`parseNbiRecord` finds columns by item number (`..._064`), decodes coordinates (DDMMSSss), condition codes,
the rating method (metric tons of MS18, or rating factors of MS18 / HL-93) and implied or explicit decimals.
Use `detectNbiDecimals(sampleRows)` to choose the decimal style of a file.

### Your own machine

```ts
import {
  resolveMachine,
  evaluateCrossing,
  IOWA_IOH_RULES,
  type MachineProfile,
} from '@spanweight/clearance';

const cart: MachineProfile = {
  id: 'our-cart',
  name: 'Our 1100 bu cart',
  class: 'implement',
  payload: { capacity: 1100, unit: 'bu', massPerUnitKg: 25.4 },
  configurations: [
    {
      id: 'transport',
      label: 'Transport',
      widthM: 3.8,
      heightM: 4.1,
      axles: [
        { label: 'Tractor front', positionM: 0, emptyKg: 6800, loadedKg: 6800 },
        { label: 'Tractor rear', positionM: 3.2, emptyKg: 9500, loadedKg: 13000 },
        { label: 'Cart', positionM: 9.1, emptyKg: 10500, loadedKg: 35500 },
      ],
    },
  ],
};

const halfFull = resolveMachine(cart, 'transport', 0.5);
evaluateCrossing(halfFull, bridge, { rules: IOWA_IOH_RULES, units: 'metric' });
```

`maxLoadFraction(profile, configurationId, structure)` returns the heaviest load (0–1) at which a machine still
clears, or `null` if it fails even empty.

## What is checked

| Check            | Source                                                | Fails when                                                            |
| ---------------- | ----------------------------------------------------- | --------------------------------------------------------------------- |
| Status           | NBI item 41, closures                                 | Closed or not yet open (shored / temporary / restricted are cautions) |
| Posted limits    | Signs, embargoes                                      | Gross, axle or tandem-group load is over the limit                    |
| Implement limits | Rule set (e.g. Iowa: 20,000 lb axle, 80,000 lb gross) | An implement is over a state limit on any bridge                      |
| Load rating      | NBI items 63–66, 48                                   | Machine's moment or shear on the span exceeds the operating rating    |
| Width            | NBI item 51, `maxwidth`                               | Machine is wider than the roadway                                     |
| Height           | NBI item 53, `maxheight`                              | Machine is taller than the clearance                                  |

Load ratings are compared by **load effect**, not weight: the exact maximum moment and shear of the
machine's axle train on the span, against the HS20 (MS18) or HL-93 reference vehicle with the same dynamic
allowance. Unknown spans are screened from 4 to 45 m. See
[how Spanweight decides](https://github.com/lobojoel2003/Spanweight/blob/main/docs/how-it-works.md).

## API

- `evaluateCrossing(machine, structure, { rules, units, screeningSpansM })` → `Evaluation`
- `checkMachine(profile, { configurationId, load }, structure, options)` → `Evaluation`
- `maxLoadFraction(profile, configurationId, structure, options)` → `number | null`
- `resolveMachine(profile, configurationId, load)`, `validateProfile(profile)`, `axleGroups(machine)`
- `maxMomentSimpleSpan(loads, spanM)`, `maxShearSimpleSpan(loads, spanM)`, `referenceEffects(vehicle, spanM)`
- `parseNbiRecord(row, { decimals })`, `structureFromNbi(fields)`, `ratingFromNbi(fields)`, `parseNbiCoordinate`
- Rule sets `GENERIC_RULES`, `IOWA_IOH_RULES`, `STRICT_RULES`, `getRuleSet(id)`, `ruleSetForJurisdiction(code)`
- Presets `PRESET_MACHINES` (grain cart, combine, semi, sprayer, manure tanker) with typical weights
- Units: `lbToKg`, `shortTonsToKg`, `formatMass`, `formatLength`, `formatDistance`, ...

## Important

This is a screening aid. Posted signs, embargoes and the county engineer always govern. Inventory data can be
out of date, and simple-span load-effect comparison is not a structural evaluation.

## License

[Apache-2.0](./LICENSE)
