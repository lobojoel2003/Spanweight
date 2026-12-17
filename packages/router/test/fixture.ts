import type { NbiFields } from '@spanweight/clearance';
import type { OsmData, OsmElement } from '../src/index.js';

/**
 * A tiny road network (all coordinates made up):
 *
 *   n1 ─── North St ─── n2 ─── North St ─── n3
 *   │                   │                    │
 *  A Ave         B Ave (bridge over         C Ave
 *   │             Test Creek in the middle)  │
 *   n4 ─── South St ─── n5 ─── South St ─── n6
 */
export const X = [-94.82, -94.81, -94.8];
export const Y = [41.61, 41.6];

export function fixtureOsm(options: { bridgeMaxweight?: string; cOneway?: boolean } = {}): OsmData {
  const nodes: OsmElement[] = [
    { type: 'node', id: 1, lon: X[0]!, lat: Y[0]! },
    { type: 'node', id: 2, lon: X[1]!, lat: Y[0]! },
    { type: 'node', id: 3, lon: X[2]!, lat: Y[0]! },
    { type: 'node', id: 4, lon: X[0]!, lat: Y[1]! },
    { type: 'node', id: 5, lon: X[1]!, lat: Y[1]! },
    { type: 'node', id: 6, lon: X[2]!, lat: Y[1]! },
    // Bridge ends on B Ave.
    { type: 'node', id: 7, lon: X[1]!, lat: 41.6053 },
    { type: 'node', id: 8, lon: X[1]!, lat: 41.6047 },
    // Mid-points to give the roads some shape.
    { type: 'node', id: 9, lon: -94.815, lat: Y[0]! },
    { type: 'node', id: 20, lon: -94.84, lat: 41.62 },
    { type: 'node', id: 21, lon: -94.841, lat: 41.621 },
    { type: 'node', id: 30, lon: X[2]!, lat: 41.605 },
    { type: 'node', id: 40, lon: -94.81, lat: 41.62 },
  ];
  const bridgeTags: Record<string, string> = {
    highway: 'unclassified',
    name: 'B Avenue',
    bridge: 'yes',
    surface: 'gravel',
  };
  if (options.bridgeMaxweight) bridgeTags.maxweight = options.bridgeMaxweight;
  const ways: OsmElement[] = [
    {
      type: 'way',
      id: 100,
      nodes: [1, 9, 2, 3],
      tags: { highway: 'unclassified', name: 'North Street', surface: 'gravel' },
    },
    {
      type: 'way',
      id: 101,
      nodes: [4, 5, 6],
      tags: { highway: 'tertiary', name: 'South Street', surface: 'asphalt' },
    },
    {
      type: 'way',
      id: 102,
      nodes: [1, 4],
      tags: { highway: 'unclassified', name: 'A Avenue', surface: 'gravel' },
    },
    {
      type: 'way',
      id: 103,
      nodes: [2, 7],
      tags: { highway: 'unclassified', name: 'B Avenue', surface: 'gravel' },
    },
    { type: 'way', id: 104, nodes: [7, 8], tags: bridgeTags },
    {
      type: 'way',
      id: 105,
      nodes: [8, 5],
      tags: { highway: 'unclassified', name: 'B Avenue', surface: 'gravel' },
    },
    {
      type: 'way',
      id: 106,
      nodes: [6, 30, 3],
      tags: {
        highway: 'unclassified',
        name: 'C Avenue',
        surface: 'gravel',
        ...(options.cOneway ? { oneway: 'yes' } : {}),
      },
    },
    // An island that must be dropped.
    { type: 'way', id: 107, nodes: [20, 21], tags: { highway: 'track' } },
    // A motorway that farm machinery may not use.
    { type: 'way', id: 108, nodes: [2, 40], tags: { highway: 'motorway' } },
    // A footpath.
    { type: 'way', id: 109, nodes: [3, 40], tags: { highway: 'footway' } },
    // A creek and a town.
    { type: 'way', id: 200, nodes: [4, 8, 3], tags: { waterway: 'stream', name: 'Test Creek' } },
  ];
  const places: OsmElement[] = [
    {
      type: 'node',
      id: 300,
      lon: -94.805,
      lat: 41.6,
      tags: { place: 'village', name: 'Testville' },
    },
    {
      type: 'node',
      id: 301,
      lon: -94.8,
      lat: 41.601,
      tags: { man_made: 'silo', operator: 'Testville Co-op' },
    },
  ];
  return { elements: [...nodes, ...ways, ...places] };
}

export function bridgeRecord(overrides: Partial<NbiFields> = {}): NbiFields {
  return {
    structureNumber: '123456',
    recordType: '1',
    facilityCarried: 'B AVE',
    featuresIntersected: 'TEST CREEK',
    latitude: 41.6051,
    longitude: -94.8103,
    statusCode: 'A',
    structureKind: '1',
    structureType: '01',
    maxSpanM: 12,
    structureLengthM: 30,
    roadwayWidthM: 7.3,
    operatingMethod: '1',
    operatingRating: 45,
    inventoryMethod: '1',
    inventoryRating: 36,
    postingEvaluation: 5,
    yearBuilt: 1998,
    ...overrides,
  };
}
