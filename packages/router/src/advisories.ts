/**
 * Advisories: closures, embargoes and notices added by county engineers (or
 * anyone planning a route) on top of the region data.
 */
import type { Posting, Structure } from '@spanweight/clearance';

export const ADVISORY_FORMAT = 'spanweight-advisories';

export type AdvisoryType = 'closure' | 'embargo' | 'width' | 'height' | 'notice';

export type AdvisoryTarget =
  { kind: 'structure'; id: string } | { kind: 'edge'; edge: number; way?: number };

export interface Advisory {
  id: string;
  regionId?: string;
  target: AdvisoryTarget;
  type: AdvisoryType;
  /** Embargo gross limit, kg. */
  grossKg?: number;
  /** Embargo axle limit, kg. */
  axleKg?: number;
  /** Width restriction, m. */
  widthM?: number;
  /** Height restriction, m. */
  heightM?: number;
  /** Why, in plain words ("Flood damage to abutment"). */
  reason?: string;
  /** Who issued it ("Audubon County Engineer"). */
  issuedBy?: string;
  /** First day in force, YYYY-MM-DD (inclusive). */
  from?: string;
  /** Last day in force, YYYY-MM-DD (inclusive). */
  until?: string;
  createdAt: string;
}

export interface AdvisoryFile {
  format: typeof ADVISORY_FORMAT;
  version: 1;
  regionId?: string;
  issuedBy?: string;
  publishedAt?: string;
  advisories: Advisory[];
}

const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/** Is the advisory in force on the given day? */
export function isAdvisoryActive(a: Advisory, on: Date = new Date()): boolean {
  const day = isoDay(on);
  if (a.from && day < a.from) return false;
  if (a.until && day > a.until) return false;
  return true;
}

export function advisoryLabel(a: Advisory): string {
  switch (a.type) {
    case 'closure':
      return 'Closed';
    case 'embargo':
      return 'Embargo';
    case 'width':
      return 'Width restriction';
    case 'height':
      return 'Height restriction';
    default:
      return 'Notice';
  }
}

function describe(a: Advisory): string {
  const who = a.issuedBy ? ` (${a.issuedBy})` : '';
  const why = a.reason ? `: ${a.reason}` : '';
  return `${advisoryLabel(a)}${why}${who}`;
}

/**
 * Apply active advisories to a structure: closures close it, embargoes tighten
 * its posting, width and height restrictions tighten its geometry, and notices
 * become cautions.
 */
export function applyAdvisories(structure: Structure, advisories: readonly Advisory[]): Structure {
  if (!advisories.length) return structure;
  const out: Structure = { ...structure };
  const notices = [...(structure.notices ?? [])];
  for (const a of advisories) {
    switch (a.type) {
      case 'closure':
        out.status = 'closed';
        notices.push(`${describe(a)}.`);
        break;
      case 'embargo': {
        const posting: Posting = { ...(out.posting ?? {}) };
        if (a.grossKg && a.grossKg > 0)
          posting.grossKg = Math.min(posting.grossKg ?? Infinity, a.grossKg);
        if (a.axleKg && a.axleKg > 0)
          posting.axleKg = Math.min(posting.axleKg ?? Infinity, a.axleKg);
        posting.source = describe(a);
        out.posting = posting;
        break;
      }
      case 'width':
        if (a.widthM && a.widthM > 0)
          out.roadwayWidthM = Math.min(out.roadwayWidthM ?? Infinity, a.widthM);
        break;
      case 'height':
        if (a.heightM && a.heightM > 0)
          out.verticalClearanceM = Math.min(out.verticalClearanceM ?? Infinity, a.heightM);
        break;
      case 'notice':
        notices.push(`${describe(a)}.`);
        break;
    }
  }
  if (notices.length) out.notices = notices;
  return out;
}

/** Parse and validate an advisory file (or a bare array of advisories). */
export function parseAdvisoryFile(data: unknown): AdvisoryFile {
  const list = Array.isArray(data)
    ? data
    : data && typeof data === 'object' && (data as AdvisoryFile).format === ADVISORY_FORMAT
      ? (data as AdvisoryFile).advisories
      : null;
  if (!Array.isArray(list)) throw new Error('Not a Spanweight advisory file.');
  const advisories: Advisory[] = [];
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue;
    const a = raw as Advisory;
    if (!a.id || !a.target || !a.type) continue;
    if (!['closure', 'embargo', 'width', 'height', 'notice'].includes(a.type)) continue;
    if (a.target.kind !== 'structure' && a.target.kind !== 'edge') continue;
    advisories.push(a);
  }
  const file: AdvisoryFile = { format: ADVISORY_FORMAT, version: 1, advisories };
  if (!Array.isArray(data)) {
    const d = data as AdvisoryFile;
    if (d.regionId) file.regionId = d.regionId;
    if (d.issuedBy) file.issuedBy = d.issuedBy;
    if (d.publishedAt) file.publishedAt = d.publishedAt;
  }
  return file;
}
