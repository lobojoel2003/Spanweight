import { describe, expect, it } from 'vitest';
import { TRACTOR_GRAIN_CART } from '@spanweight/clearance';
import { decodePoint, decodeShare, encodePoint, encodeShare } from './share';
import { formatDuration, niceName } from './format';

describe('share links', () => {
  it('round-trips the route state', () => {
    const hash = encodeShare({
      region: 'demo',
      machine: 'tractor-cart-875',
      config: 'standard',
      load: 0.4567,
      from: { kind: 'place', id: 'creek-bottom' },
      to: { kind: 'point', lon: -94.81234567, lat: 41.6 },
      rules: 'us-ia',
    });
    expect(hash).toContain('r=demo');
    const back = decodeShare(`#${hash}`);
    expect(back).toEqual({
      region: 'demo',
      machine: 'tractor-cart-875',
      config: 'standard',
      load: 0.46,
      from: { kind: 'place', id: 'creek-bottom' },
      to: { kind: 'point', lon: -94.812346, lat: 41.6 },
      rules: 'us-ia',
    });
  });

  it('carries a custom machine and advisories, including non-ASCII text', () => {
    const profile = {
      ...TRACTOR_GRAIN_CART,
      id: 'custom-1',
      name: 'Grain cart “big blue” — 1100 bu',
    };
    const advisories = [
      {
        id: 'a',
        target: { kind: 'structure' as const, id: '123' },
        type: 'closure' as const,
        createdAt: '2026-01-01',
      },
    ];
    const back = decodeShare(encodeShare({ profile, advisories }));
    expect(back.profile?.name).toBe(profile.name);
    expect(back.profile?.configurations).toHaveLength(1);
    expect(back.advisories).toEqual(advisories);
  });

  it('ignores damaged or hostile input', () => {
    expect(decodeShare('#l=abc&mp=%%%&a=notbase64&f=@999,1')).toEqual({});
    expect(decodeShare('#l=7').load).toBe(1);
    expect(decodePoint('p:')).toBeUndefined();
    expect(decodePoint(null)).toBeUndefined();
    expect(encodePoint({ kind: 'point', lon: 1, lat: 2 })).toBe('@2.000000,1.000000');
  });
});

describe('format helpers', () => {
  it('makes inventory names readable', () => {
    expect(niceName('250TH ST over WILLOW CREEK')).toBe('250th St over Willow Creek');
    expect(niceName('IA 410 over ELK RUN')).toBe('IA 410 over Elk Run');
    expect(niceName("O'BRIEN CO RD N16")).toBe("O'brien CO Rd N16");
    expect(niceName('Already Mixed')).toBe('Already Mixed');
    expect(niceName(undefined)).toBe('');
  });

  it('formats durations', () => {
    expect(formatDuration(30)).toBe('1 min');
    expect(formatDuration(13 * 60)).toBe('13 min');
    expect(formatDuration(3600)).toBe('1 h');
    expect(formatDuration(3900)).toBe('1 h 05 min');
    expect(formatDuration(Number.NaN)).toBe('–');
  });
});
