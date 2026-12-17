# How Spanweight decides

Spanweight answers one question for every structure on every candidate route: **can this machine, in this
configuration and at this load, cross it?** The answer is one of three verdicts.

| Verdict     | Meaning                                                                             | Routing                                                                   |
| ----------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| **Clears**  | Every check passes with margin.                                                     | Used freely.                                                              |
| **Caution** | Legal and within capacity, but with little margin, incomplete records, or a notice. | Used, with a time penalty (or avoided in _Avoid caution crossings_ mode). |
| **Fails**   | Closed, over a posted or legal limit, over the load rating, too wide or too low.    | Never used.                                                               |

The logic lives in [`@spanweight/clearance`](../packages/clearance) and is the same in the browser, the
router and the tests.

## The machine

A machine profile lists its axles: distance behind the front axle, load empty and load fully loaded. A
configuration adds width, height and length, so a combine can travel _header mounted_ (40 ft wide) or
_header on cart_ (13 ft wide, two more axles). A partial load interpolates every axle between empty and
loaded. Payload (bushels, gallons) is only used to express loads in words a driver uses.

## The checks

1. **Status** (NBI item 41, or a county closure). Closed or not-yet-open fails. Shored, temporary,
   posting-recommended and "other restriction" structures are cautions.
2. **Posted limits.** Gross, single-unit / combination, axle and tandem limits from the sign
   (OpenStreetMap `maxweight`, `maxaxleload`) or a county embargo. The machine's gross weight, heaviest
   axle and heaviest axle group (axles within 96 in) must be within them. A structure posted for load
   without a known limit is a caution: _read the sign_.
3. **State implement limits.** Rule sets can add limits that apply to implements of husbandry on every
   bridge. The Iowa rule set uses 20,000 lb per axle and 80,000 lb gross, per the Iowa DOT brochure on
   implements of husbandry and bridges. Trucks are not affected.
4. **Load rating.** See below.
5. **Width.** The machine's width against the roadway width between curbs (NBI item 51) or a signed
   `maxwidth`. Less than 1 ft (0.3 m) to spare is a caution.
6. **Height.** The machine's height against the vertical clearance (NBI item 53) or `maxheight`.
7. **Posting evaluation.** NBI item 70 below 5 on a bridge that is not posted is a caution.
8. **Notices.** Free-text county notices are cautions.

## Load rating screening

A bridge's operating rating says how many times a _reference vehicle_ it can carry occasionally; the
inventory rating, how many times it can carry indefinitely. NBI reports ratings either as metric tons of the
MS18 (HS20-44) truck, or as rating factors of MS18 or HL-93, depending on the rating method (item 63/65).
Spanweight converts both to a rating factor _RF_ of the reference vehicle (tons ÷ 32.4 t for MS18).

A farm machine is not an HS20 truck: a loaded grain cart puts most of its weight on one axle. So Spanweight
compares **load effects** rather than weights. For the span length _L_ (NBI item 48):

1. It computes the absolute maximum bending moment and end shear the machine's axle train produces crossing
   a simply supported span of length _L_. This is exact: within each interval where the set of axles on the
   span does not change, the moment under an axle is a quadratic in the train position, maximised where
   midspan bisects that axle and the resultant (the classical rule), or at the interval ends.
2. It computes the same effects for the reference vehicle: the HS20 truck (8, 32, 32 kip at 14 ft) or lane
   load, whichever governs, with impact _I = 50 / (L + 125) ≤ 0.30_; or HL-93 (design truck or tandem with
   33 % dynamic allowance, plus the 0.64 kip/ft lane).
3. The machine gets the same dynamic allowance as the reference truck, so no credit is taken for crawl
   speed.
4. The required rating factor is _max(M_machine / M_ref, V_machine / V_ref)_. If it exceeds the operating
   RF, the crossing fails. Between inventory and operating RF is a caution (acceptable for occasional
   crossings). Less than 10 % margin is a caution.

When the span length is unknown, the check runs over spans from 4 to 45 m and keeps the worst result.
Structures under deep fill (NBI 99.9) are not live-load governed.

The detail panel reports the result as "loads this span like an HS20 truck of _X_ tons; operating rating is
_Y_ tons", which is easier to reason about than rating factors.

### Limits of the method

- Simple-span effects. Continuous spans redistribute moment; the comparison is a screening ratio, not an
  analysis of the actual structure.
- One machine in one lane. Distribution factors cancel in the ratio, which is conservative for a single
  machine on a multi-lane bridge.
- Ratings are only as good as the inventory, and change after every inspection.

**Spanweight is a planning aid, not a permit or an engineering evaluation.** Posted signs, embargoes and the
county engineer always govern.

## Routing

Region files hold a road graph built from OpenStreetMap, split at every junction, with each NBI structure
joined to the road it carries (by distance, `bridge=yes` tags and the facility-carried name). For each
machine state Spanweight evaluates every structure, road restriction and advisory once, then runs A* twice
between the two snapped points (which may be part-way along a road, such as a field gate):

- **Shortest:** every road allowed. This is what a car navigator would draw.
- **Clear:** edges whose structures fail are blocked; a partial edge is blocked only if it actually passes
  the structure. Cautions cost four extra minutes each.

If the shortest route fails only on load, a binary search finds the heaviest load at which it clears. If no
route clears, another search finds the heaviest load at which _any_ route does.
