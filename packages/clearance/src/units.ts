/**
 * Unit helpers. The library works internally in SI units: kilograms, metres,
 * kilonewtons and kilonewton-metres. US postings are in short tons (2,000 lb).
 */

/** Standard gravity, m/s². */
export const G = 9.80665;
export const KG_PER_LB = 0.45359237;
export const KG_PER_SHORT_TON = 907.18474;
export const KG_PER_TONNE = 1000;
export const M_PER_FT = 0.3048;

export type UnitSystem = 'imperial' | 'metric';

export const lbToKg = (lb: number): number => lb * KG_PER_LB;
export const kgToLb = (kg: number): number => kg / KG_PER_LB;
export const shortTonsToKg = (tons: number): number => tons * KG_PER_SHORT_TON;
export const kgToShortTons = (kg: number): number => kg / KG_PER_SHORT_TON;
export const tonnesToKg = (t: number): number => t * KG_PER_TONNE;
export const kgToTonnes = (kg: number): number => kg / KG_PER_TONNE;
export const ftToM = (ft: number): number => ft * M_PER_FT;
export const mToFt = (m: number): number => m / M_PER_FT;
/** Weight of a mass in kilonewtons. */
export const kgToKn = (kg: number): number => (kg * G) / 1000;
/** Mass whose weight is the given force in kilonewtons. */
export const knToKg = (kn: number): number => (kn * 1000) / G;

const numberFormat = (value: number, digits: number): string =>
  value.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });

/**
 * Format a mass. Imperial masses at or above 20,000 lb are shown in short tons
 * as well, because that is how US bridges are posted.
 */
export function formatMass(kg: number, system: UnitSystem = 'imperial'): string {
  if (system === 'metric') {
    return kg >= 1000 ? `${numberFormat(kgToTonnes(kg), 1)} t` : `${numberFormat(kg, 0)} kg`;
  }
  const lb = kgToLb(kg);
  if (lb >= 20000) return `${numberFormat(kgToShortTons(kg), 1)} tons`;
  return `${numberFormat(Math.round(lb / 10) * 10, 0)} lb`;
}

/** Format a mass as pounds (always), e.g. for axle loads. */
export function formatPounds(kg: number): string {
  return `${numberFormat(Math.round(kgToLb(kg) / 10) * 10, 0)} lb`;
}

/** Format a length: feet and inches (imperial) or metres. */
export function formatLength(m: number, system: UnitSystem = 'imperial'): string {
  if (system === 'metric') return `${numberFormat(m, 2)} m`;
  const totalIn = Math.round(mToFt(m) * 12);
  const ft = Math.floor(totalIn / 12);
  const inch = totalIn - ft * 12;
  return inch === 0 ? `${ft} ft` : `${ft} ft ${inch} in`;
}

/** Format a distance for route summaries: miles or kilometres. */
export function formatDistance(m: number, system: UnitSystem = 'imperial'): string {
  if (system === 'metric') {
    return m < 1000 ? `${numberFormat(m, 0)} m` : `${numberFormat(m / 1000, 1)} km`;
  }
  const mi = m / 1609.344;
  return mi < 0.1 ? `${numberFormat(mToFt(m), 0)} ft` : `${numberFormat(mi, 1)} mi`;
}

export function formatRatio(ratio: number): string {
  if (!Number.isFinite(ratio)) return '∞';
  return `${numberFormat(ratio, 2)}×`;
}
