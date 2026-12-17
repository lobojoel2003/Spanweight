import { describe, expect, it } from 'vitest';
import {
  COMBINE_40FT,
  GENERIC_RULES,
  IOWA_IOH_RULES,
  PRESET_MACHINES,
  SEMI_GRAIN_TRAILER,
  STRICT_RULES,
  TRACTOR_GRAIN_CART,
  axleGroups,
  checkMachine,
  evaluateCrossing,
  formatLength,
  formatMass,
  getRuleSet,
  lbToKg,
  maxLoadFraction,
  resolveMachine,
  ruleSetForJurisdiction,
  shortTonsToKg,
  validateProfile,
  type Structure,
} from '../src/index.js';

const modernBridge: Structure = {
  id: 'modern',
  kind: 'bridge',
  status: 'open',
  rating: { operatingFactor: 2.0, inventoryFactor: 1.6, vehicle: 'HS20' },
  spanM: 15,
  roadwayWidthM: 9.1,
};

const postedTruss: Structure = {
  id: 'truss',
  kind: 'bridge',
  status: 'posted',
  posting: { grossKg: shortTonsToKg(10), source: 'Posted sign' },
  rating: { operatingFactor: 0.45, vehicle: 'HS20' },
  spanM: 24,
  roadwayWidthM: 4.9,
};

describe('resolveMachine', () => {
  it('interpolates axle loads between empty and loaded', () => {
    const empty = resolveMachine(TRACTOR_GRAIN_CART, undefined, 'empty');
    const loaded = resolveMachine(TRACTOR_GRAIN_CART, undefined, 'loaded');
    const half = resolveMachine(TRACTOR_GRAIN_CART, undefined, 0.5);
    expect(empty.grossKg).toBeCloseTo(lbToKg(49200), -1);
    expect(loaded.grossKg).toBeCloseTo(lbToKg(98700), -1);
    expect(half.grossKg).toBeCloseTo((empty.grossKg + loaded.grossKg) / 2, 6);
    expect(loaded.payloadAmount).toBe(875);
    expect(half.payloadAmount).toBe(437.5);
  });

  it('picks the requested configuration and its width', () => {
    expect(resolveMachine(COMBINE_40FT, 'header-on').widthM).toBeCloseTo(12.19, 2);
    expect(resolveMachine(COMBINE_40FT, 'header-cart').widthM).toBeCloseTo(3.96, 2);
    expect(resolveMachine(COMBINE_40FT, 'nope').configurationId).toBe('header-cart');
  });

  it('clamps load fractions', () => {
    expect(resolveMachine(TRACTOR_GRAIN_CART, undefined, 7).loadFraction).toBe(1);
    expect(resolveMachine(TRACTOR_GRAIN_CART, undefined, -1).loadFraction).toBe(0);
    expect(resolveMachine(TRACTOR_GRAIN_CART, undefined, Number.NaN).loadFraction).toBe(0);
  });

  it('groups close axles into tandems', () => {
    const semi = resolveMachine(SEMI_GRAIN_TRAILER, undefined, 'loaded');
    expect(axleGroups(semi).map((g) => g.length)).toEqual([1, 2, 2]);
  });
});

describe('validateProfile', () => {
  it('accepts every preset', () => {
    for (const profile of PRESET_MACHINES) expect(validateProfile(profile)).toEqual([]);
  });

  it('reports useful errors', () => {
    const errors = validateProfile({
      id: '',
      name: 'Bad',
      class: 'implement',
      configurations: [
        { id: 'a', label: 'A', widthM: 0, axles: [{ positionM: 0, emptyKg: 10, loadedKg: 5 }] },
      ],
    });
    expect(errors).toContain('Profile needs an id.');
    expect(errors.some((e) => e.includes('width'))).toBe(true);
    expect(errors.some((e) => e.includes('loaded load cannot be less'))).toBe(true);
  });
});

describe('evaluateCrossing', () => {
  it('passes a loaded grain cart over a modern, wide bridge', () => {
    const result = checkMachine(TRACTOR_GRAIN_CART, { load: 'loaded' }, modernBridge);
    expect(result.verdict).toBe('pass');
    expect(result.ratio).toBeGreaterThan(1.1);
    expect(result.summary).toMatch(/Clears with/);
  });

  it('fails a loaded grain cart on a 10-ton posted truss and explains why', () => {
    const result = checkMachine(TRACTOR_GRAIN_CART, { load: 'loaded' }, postedTruss);
    expect(result.verdict).toBe('fail');
    const gross = result.checks.find((c) => c.id === 'posted-gross');
    expect(gross?.verdict).toBe('fail');
    expect(gross?.message).toBe('Weighs 49.3 tons; posted limit is 10.0 tons.');
    expect(result.governing?.id).toBe('posted-gross');
    expect(result.summary).toBe(gross?.message);
  });

  it('fails a closed bridge no matter the machine', () => {
    const closed: Structure = { ...modernBridge, id: 'closed', status: 'closed' };
    const result = checkMachine(SEMI_GRAIN_TRAILER, { load: 'empty' }, closed);
    expect(result.verdict).toBe('fail');
    expect(result.summary).toBe('Closed to all traffic.');
    expect(result.checks.map((c) => c.id)).not.toContain('rating');
  });

  it('fails a combine with the header on over a narrow bridge, passes on the cart', () => {
    const narrow: Structure = { ...modernBridge, id: 'narrow', roadwayWidthM: 6.1 };
    expect(checkMachine(COMBINE_40FT, { configurationId: 'header-on' }, narrow).verdict).toBe(
      'fail',
    );
    const onCart = checkMachine(COMBINE_40FT, { configurationId: 'header-cart' }, narrow);
    expect(onCart.checks.find((c) => c.id === 'width')?.verdict).toBe('pass');
  });

  it('cautions when width to spare is inside the margin', () => {
    const tight: Structure = { ...modernBridge, id: 'tight', roadwayWidthM: 3.8 };
    const r = checkMachine(TRACTOR_GRAIN_CART, {}, tight);
    expect(r.checks.find((c) => c.id === 'width')?.verdict).toBe('caution');
    expect(r.verdict).toBe('caution');
  });

  it('checks height against vertical clearance', () => {
    const low: Structure = { ...modernBridge, id: 'low', verticalClearanceM: 3.5 };
    const r = checkMachine(SEMI_GRAIN_TRAILER, {}, low);
    expect(r.checks.find((c) => c.id === 'height')?.verdict).toBe('fail');
  });

  it('applies Iowa implement limits only to implements', () => {
    const cart = checkMachine(TRACTOR_GRAIN_CART, { load: 'loaded' }, modernBridge, {
      rules: IOWA_IOH_RULES,
    });
    expect(cart.verdict).toBe('fail');
    expect(cart.checks.find((c) => c.id === 'legal-gross')?.verdict).toBe('fail');
    expect(cart.checks.find((c) => c.id === 'legal-axle')?.verdict).toBe('fail');
    const semi = checkMachine(SEMI_GRAIN_TRAILER, { load: 'loaded' }, modernBridge, {
      rules: IOWA_IOH_RULES,
    });
    expect(semi.checks.some((c) => c.id.startsWith('legal'))).toBe(false);
  });

  it('fails when the load rating is exceeded and reports the equivalent truck', () => {
    const weak: Structure = {
      id: 'weak',
      kind: 'bridge',
      status: 'open',
      rating: { operatingFactor: 0.6, vehicle: 'HS20' },
      spanM: 12,
    };
    const r = checkMachine(TRACTOR_GRAIN_CART, { load: 'loaded' }, weak);
    const rating = r.checks.find((c) => c.id === 'rating');
    expect(rating?.verdict).toBe('fail');
    expect(rating?.message).toMatch(
      /^Loads this 39 ft 4 in span like an HS20 truck of [\d.]+ tons; operating rating is 21\.4 tons\.$/,
    );
    expect(rating?.spanM).toBe(12);
  });

  it('cautions between inventory and operating rating', () => {
    const s: Structure = {
      id: 'between',
      kind: 'bridge',
      status: 'open',
      rating: { operatingFactor: 3, inventoryFactor: 0.5, vehicle: 'HS20' },
      spanM: 12,
    };
    const r = checkMachine(TRACTOR_GRAIN_CART, { load: 'loaded' }, s);
    expect(r.checks.find((c) => c.id === 'rating')?.verdict).toBe('caution');
  });

  it('screens unknown span lengths over a range and keeps the worst', () => {
    const known = checkMachine(TRACTOR_GRAIN_CART, { load: 'loaded' }, modernBridge);
    const unknown = checkMachine(TRACTOR_GRAIN_CART, { load: 'loaded' }, {
      ...modernBridge,
      spanM: undefined,
    } as Structure);
    expect(unknown.ratio ?? 0).toBeLessThanOrEqual(known.ratio ?? 0);
  });

  it('handles HL-93 rating factors', () => {
    const s: Structure = {
      id: 'lrfr',
      kind: 'bridge',
      status: 'open',
      rating: { operatingFactor: 1.3, vehicle: 'HL93' },
      spanM: 20,
    };
    const r = checkMachine(SEMI_GRAIN_TRAILER, { load: 'loaded' }, s);
    expect(r.checks.find((c) => c.id === 'rating')?.message).toMatch(/HL-93 rating factor/);
    expect(r.verdict).toBe('pass');
  });

  it('treats missing capacity according to the rule set', () => {
    const unrated: Structure = { id: 'unrated', kind: 'bridge', status: 'open' };
    expect(checkMachine(SEMI_GRAIN_TRAILER, {}, unrated).verdict).toBe('caution');
    expect(checkMachine(SEMI_GRAIN_TRAILER, {}, unrated, { rules: STRICT_RULES }).verdict).toBe(
      'fail',
    );
    // A road segment with only a width limit has no load capacity to know.
    const road: Structure = { id: 'road', kind: 'road', roadwayWidthM: 10 };
    expect(checkMachine(SEMI_GRAIN_TRAILER, {}, road).verdict).toBe('pass');
  });

  it('notes deep-fill culverts as not live-load governed', () => {
    const culvert: Structure = {
      id: 'c',
      kind: 'culvert',
      status: 'open',
      rating: { vehicle: 'HS20', noLiveLoadLimit: true },
    };
    expect(checkMachine(TRACTOR_GRAIN_CART, { load: 'loaded' }, culvert).verdict).toBe('pass');
  });

  it('flags posted bridges whose limit is not on file', () => {
    const s: Structure = { id: 'p', kind: 'bridge', status: 'posted' };
    const r = checkMachine(SEMI_GRAIN_TRAILER, {}, s);
    expect(r.verdict).toBe('caution');
    expect(r.summary).toMatch(/Read the sign/);
  });

  it('flags NBI posting evaluations below legal loads', () => {
    const s: Structure = { ...modernBridge, id: 'pe', postingEvaluation: 2 };
    const r = checkMachine(SEMI_GRAIN_TRAILER, {}, s);
    expect(r.checks.find((c) => c.id === 'posting-evaluation')?.verdict).toBe('caution');
  });

  it('checks posted axle and tandem limits', () => {
    const s: Structure = {
      id: 'axle',
      kind: 'bridge',
      status: 'posted',
      posting: { axleKg: lbToKg(20000), tandemKg: lbToKg(30000) },
      rating: { operatingFactor: 2, vehicle: 'HS20' },
    };
    const r = checkMachine(SEMI_GRAIN_TRAILER, { load: 'loaded' }, s);
    expect(r.checks.find((c) => c.id === 'posted-axle')?.verdict).toBe('pass');
    expect(r.checks.find((c) => c.id === 'posted-tandem')?.verdict).toBe('fail');
  });

  it('turns notices into cautions', () => {
    const s: Structure = { ...modernBridge, id: 'n', notices: ['Deck repairs: one lane only.'] };
    const r = checkMachine(SEMI_GRAIN_TRAILER, {}, s);
    expect(r.verdict).toBe('caution');
    expect(r.summary).toBe('Deck repairs: one lane only.');
  });

  it('reports metric units on request', () => {
    const r = evaluateCrossing(resolveMachine(TRACTOR_GRAIN_CART, undefined, 1), postedTruss, {
      units: 'metric',
    });
    expect(r.summary).toBe('Weighs 44.8 t; posted limit is 9.1 t.');
  });
});

describe('maxLoadFraction', () => {
  it('finds the heaviest load that clears a posting', () => {
    const tenTons: Structure = {
      id: 'ten',
      kind: 'bridge',
      status: 'posted',
      posting: { grossKg: shortTonsToKg(30) },
    };
    const f = maxLoadFraction(TRACTOR_GRAIN_CART, undefined, tenTons);
    expect(f).not.toBeNull();
    const at = resolveMachine(TRACTOR_GRAIN_CART, undefined, f ?? 0);
    expect(at.grossKg).toBeLessThanOrEqual(shortTonsToKg(30) + 1);
    expect(at.grossKg).toBeGreaterThan(shortTonsToKg(30) - 50);
  });

  it('returns null when even an empty machine fails', () => {
    const closed: Structure = { id: 'x', status: 'closed' };
    expect(maxLoadFraction(TRACTOR_GRAIN_CART, undefined, closed)).toBeNull();
  });

  it('returns 1 when fully loaded already clears', () => {
    expect(maxLoadFraction(TRACTOR_GRAIN_CART, undefined, modernBridge)).toBe(1);
  });
});

describe('rules and units', () => {
  it('maps jurisdictions to rule sets', () => {
    expect(ruleSetForJurisdiction('US-IA').id).toBe('us-ia');
    expect(ruleSetForJurisdiction('us-ia').id).toBe('us-ia');
    expect(ruleSetForJurisdiction('US-NE').id).toBe('generic');
    expect(getRuleSet('strict').id).toBe('strict');
    expect(getRuleSet('nope')).toBe(GENERIC_RULES);
  });

  it('formats masses and lengths', () => {
    expect(formatMass(lbToKg(68700))).toBe('34.4 tons');
    expect(formatMass(lbToKg(12345))).toBe('12,350 lb');
    expect(formatMass(12345, 'metric')).toBe('12.3 t');
    expect(formatMass(500, 'metric')).toBe('500 kg');
    expect(formatLength(3.6576)).toBe('12 ft');
    expect(formatLength(4.9)).toBe('16 ft 1 in');
    expect(formatLength(4.9, 'metric')).toBe('4.90 m');
  });
});
