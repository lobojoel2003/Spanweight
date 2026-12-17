/**
 * Share links: everything needed to reproduce a route lives in the URL hash,
 * so a harvest crew can send a route as a link and open it offline.
 */
import type { MachineProfile } from '@spanweight/clearance';
import type { Advisory } from '@spanweight/router';

export type TripPoint = { kind: 'place'; id: string } | { kind: 'point'; lon: number; lat: number };

export interface ShareState {
  region?: string;
  machine?: string;
  config?: string;
  /** Load fraction 0–1. */
  load?: number;
  from?: TripPoint;
  to?: TripPoint;
  rules?: string;
  /** A custom machine profile carried in the link. */
  profile?: MachineProfile;
  /** Advisories carried in the link. */
  advisories?: Advisory[];
}

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(data: string): string {
  const b64 = data.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function encodePoint(p: TripPoint): string {
  return p.kind === 'place' ? `p:${p.id}` : `@${p.lat.toFixed(6)},${p.lon.toFixed(6)}`;
}

export function decodePoint(value: string | null): TripPoint | undefined {
  if (!value) return undefined;
  if (value.startsWith('p:') && value.length > 2) return { kind: 'place', id: value.slice(2) };
  const m = /^@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(value);
  if (m) {
    const lat = Number(m[1]);
    const lon = Number(m[2]);
    if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180) return { kind: 'point', lon, lat };
  }
  return undefined;
}

/** Encode state as a URL hash (without the leading #). */
export function encodeShare(state: ShareState): string {
  const q = new URLSearchParams();
  if (state.region) q.set('r', state.region);
  if (state.machine) q.set('m', state.machine);
  if (state.config) q.set('c', state.config);
  if (state.load !== undefined) q.set('l', String(Math.round(state.load * 100) / 100));
  if (state.from) q.set('f', encodePoint(state.from));
  if (state.to) q.set('t', encodePoint(state.to));
  if (state.rules) q.set('rs', state.rules);
  if (state.profile) q.set('mp', toBase64Url(JSON.stringify(state.profile)));
  if (state.advisories?.length) q.set('a', toBase64Url(JSON.stringify(state.advisories)));
  return q.toString();
}

/** Decode a URL hash (with or without #). Unknown or malformed parts are ignored. */
export function decodeShare(hash: string): ShareState {
  const q = new URLSearchParams(hash.replace(/^#/, ''));
  const state: ShareState = {};
  const r = q.get('r');
  if (r) state.region = r;
  const m = q.get('m');
  if (m) state.machine = m;
  const c = q.get('c');
  if (c) state.config = c;
  const l = q.get('l');
  if (l !== null && l !== '') {
    const n = Number(l);
    if (Number.isFinite(n)) state.load = Math.min(1, Math.max(0, n));
  }
  const from = decodePoint(q.get('f'));
  if (from) state.from = from;
  const to = decodePoint(q.get('t'));
  if (to) state.to = to;
  const rs = q.get('rs');
  if (rs) state.rules = rs;
  const mp = q.get('mp');
  if (mp) {
    try {
      const profile = JSON.parse(fromBase64Url(mp)) as MachineProfile;
      if (profile && typeof profile === 'object' && Array.isArray(profile.configurations))
        state.profile = profile;
    } catch {
      /* ignore a damaged profile */
    }
  }
  const a = q.get('a');
  if (a) {
    try {
      const list = JSON.parse(fromBase64Url(a)) as Advisory[];
      if (Array.isArray(list)) state.advisories = list;
    } catch {
      /* ignore damaged advisories */
    }
  }
  return state;
}
