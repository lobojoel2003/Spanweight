/**
 * Encoded polylines (Google algorithm) at precision 6, the same encoding OSRM
 * and Valhalla use. Coordinates are [lon, lat].
 */
import type { LngLat } from './geo.js';

function encodeValue(value: number): string {
  let v = value < 0 ? ~(value << 1) : value << 1;
  let out = '';
  while (v >= 0x20) {
    out += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
    v >>>= 5;
  }
  return out + String.fromCharCode(v + 63);
}

export function encodePolyline(coords: readonly LngLat[], precision = 6): string {
  const factor = 10 ** precision;
  let lat = 0;
  let lon = 0;
  let out = '';
  for (const [x, y] of coords) {
    const iy = Math.round(y * factor);
    const ix = Math.round(x * factor);
    out += encodeValue(iy - lat) + encodeValue(ix - lon);
    lat = iy;
    lon = ix;
  }
  return out;
}

export function decodePolyline(encoded: string, precision = 6): LngLat[] {
  const factor = 10 ** precision;
  const coords: LngLat[] = [];
  let index = 0;
  let lat = 0;
  let lon = 0;
  const next = () => {
    let result = 0;
    let shift = 0;
    let byte: number;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length + 1);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (index < encoded.length) {
    lat += next();
    lon += next();
    coords.push([lon / factor, lat / factor]);
  }
  return coords;
}
