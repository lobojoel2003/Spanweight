import { describe, expect, it } from 'vitest';
import {
  HS20_TRUCK,
  dynamicAllowance,
  maxMomentSimpleSpan,
  maxShearSimpleSpan,
  referenceEffects,
  type PointLoad,
} from '../src/index.js';

/** Brute-force reference: slide the train in small steps and check every point. */
function bruteForceMoment(loads: PointLoad[], L: number): number {
  const total = Math.max(...loads.map((l) => l.positionM));
  let best = 0;
  for (let s = 0; s <= L + total; s += 0.005) {
    for (const j of loads) {
      const a = s - j.positionM;
      if (a <= 0 || a >= L) continue;
      let m = 0;
      for (const i of loads) {
        const x = s - i.positionM;
        if (x < 0 || x > L) continue;
        m += x <= a ? (i.forceKn * x * (L - a)) / L : (i.forceKn * a * (L - x)) / L;
      }
      best = Math.max(best, m);
    }
  }
  return best;
}

describe('maxMomentSimpleSpan', () => {
  it('gives PL/4 for a single point load', () => {
    expect(maxMomentSimpleSpan([{ positionM: 0, forceKn: 100 }], 10)).toBeCloseTo(250, 6);
  });

  it('returns 0 for empty input or a zero span', () => {
    expect(maxMomentSimpleSpan([], 10)).toBe(0);
    expect(maxMomentSimpleSpan([{ positionM: 0, forceKn: 100 }], 0)).toBe(0);
  });

  it('reproduces the AASHTO HS20 truck moment table (kip-ft)', () => {
    // Unit-agnostic: kips and feet in, kip-ft out.
    const hs20 = [
      { positionM: 0, forceKn: 8 },
      { positionM: 14, forceKn: 32 },
      { positionM: 28, forceKn: 32 },
    ];
    expect(maxMomentSimpleSpan(hs20, 40)).toBeCloseTo(449.8, 1);
    expect(maxMomentSimpleSpan(hs20, 60)).toBeCloseTo(806.5, 1);
    // Closed form: 72·(L/2 − 2.333)²/L − 112 = 1523.9 at 100 ft.
    expect(maxMomentSimpleSpan(hs20, 100)).toBeCloseTo(1523.92, 1);
  });

  it('matches a brute-force sweep for an irregular axle train', () => {
    const train = [
      { positionM: 0, forceKn: 53 },
      { positionM: 3, forceKn: 116 },
      { positionM: 8.6, forceKn: 270 },
    ];
    for (const L of [2, 5, 9.3, 14, 27]) {
      expect(maxMomentSimpleSpan(train, L)).toBeCloseTo(bruteForceMoment(train, L), 1);
    }
  });

  it('does not depend on the order of the loads', () => {
    const a = [
      { positionM: 0, forceKn: 10 },
      { positionM: 2, forceKn: 30 },
    ];
    expect(maxMomentSimpleSpan([...a].reverse(), 12)).toBeCloseTo(maxMomentSimpleSpan(a, 12), 9);
  });
});

describe('maxShearSimpleSpan', () => {
  it('is the full load for a single axle at the support', () => {
    expect(maxShearSimpleSpan([{ positionM: 0, forceKn: 100 }], 10)).toBeCloseTo(100, 6);
  });

  it('matches the HS20 end shear for a 40 ft span (kips)', () => {
    const hs20 = [
      { positionM: 0, forceKn: 8 },
      { positionM: 14, forceKn: 32 },
      { positionM: 28, forceKn: 32 },
    ];
    // Rear axle at the support: 32 + 32·26/40 + 8·12/40 = 55.2 kip.
    expect(maxShearSimpleSpan(hs20, 40)).toBeCloseTo(55.2, 6);
  });
});

describe('reference vehicles', () => {
  it('uses the AASHTO impact formula, capped at 30%', () => {
    expect(dynamicAllowance('HS20', 3)).toBeCloseTo(0.3, 6);
    expect(dynamicAllowance('HS20', 30.48)).toBeCloseTo(50 / 225, 6);
    expect(dynamicAllowance('HL93', 30)).toBe(0.33);
  });

  it('switches HS20 to lane loading on long spans', () => {
    const L = 60; // m
    const truck = maxMomentSimpleSpan(HS20_TRUCK, L);
    const effects = referenceEffects('HS20', L);
    expect(effects.momentKnM / (1 + dynamicAllowance('HS20', L))).toBeGreaterThan(truck);
  });

  it('makes HL-93 heavier than HS20 on ordinary spans', () => {
    for (const L of [8, 15, 30]) {
      expect(referenceEffects('HL93', L).momentKnM).toBeGreaterThan(
        referenceEffects('HS20', L).momentKnM,
      );
    }
  });
});
