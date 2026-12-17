import {
  formatDistance,
  formatLength,
  formatMass,
  type Payload,
  type UnitSystem,
  type Verdict,
} from '@spanweight/clearance';

export { formatDistance, formatLength, formatMass };

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds)) return '–';
  const min = Math.max(1, Math.round(seconds / 60));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, '0')} min`;
}

const UNIT_LABEL: Record<Payload['unit'], string> = { bu: 'bu', gal: 'gal', kg: 'kg', lb: 'lb' };

export function formatPayload(amount: number, unit: Payload['unit']): string {
  return `${Math.round(amount).toLocaleString('en-US')} ${UNIT_LABEL[unit]}`;
}

export const VERDICT_LABEL: Record<Verdict, string> = {
  pass: 'Clears',
  caution: 'Caution',
  fail: 'Fails',
};

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
}

/** Convert a display length (ft or m) to metres. */
export function lengthToM(value: number, units: UnitSystem): number {
  return units === 'imperial' ? value * 0.3048 : value;
}
export function mToLength(m: number, units: UnitSystem): number {
  return units === 'imperial' ? m / 0.3048 : m;
}
/** Convert a display mass (lb or kg) to kilograms. */
export function massToKg(value: number, units: UnitSystem): number {
  return units === 'imperial' ? value * 0.45359237 : value;
}
export function kgToMass(kg: number, units: UnitSystem): number {
  return units === 'imperial' ? kg / 0.45359237 : kg;
}
/** Convert display tons (short tons or tonnes) to kilograms. */
export function tonsToKg(value: number, units: UnitSystem): number {
  return units === 'imperial' ? value * 907.18474 : value * 1000;
}
export function kgToTons(kg: number, units: UnitSystem): number {
  return units === 'imperial' ? kg / 907.18474 : kg / 1000;
}
export const lengthUnit = (units: UnitSystem) => (units === 'imperial' ? 'ft' : 'm');
export const massUnit = (units: UnitSystem) => (units === 'imperial' ? 'lb' : 'kg');
export const tonUnit = (units: UnitSystem) => (units === 'imperial' ? 'tons' : 't');

export function round(value: number, digits = 1): number {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}

const KEEP_UPPER = new Set([
  'IA',
  'US',
  'SR',
  'CR',
  'CO',
  'NE',
  'NW',
  'SE',
  'SW',
  'N',
  'S',
  'E',
  'W',
  'II',
  'III',
  'NBI',
]);

/** Inventory names are usually all caps ("250TH ST OVER WILLOW CREEK"): make them readable. */
export function niceName(name: string | undefined): string {
  if (!name) return '';
  return name.replace(/[A-Za-z0-9']+/g, (token) => {
    if (token !== token.toUpperCase() || !/[A-Z]/.test(token)) return token;
    if (KEEP_UPPER.has(token)) return token;
    if (/^\d/.test(token)) return token.toLowerCase();
    if (/\d/.test(token)) return token;
    return token[0] + token.slice(1).toLowerCase();
  });
}
