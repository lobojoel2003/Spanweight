/**
 * The map style: drawn entirely from the region's own data, so it works
 * offline without tiles or fonts. An OpenStreetMap raster basemap can be
 * shown underneath for real regions when online.
 */
import type { ExpressionSpecification, LayerSpecification, StyleSpecification } from 'maplibre-gl';

export type Theme = 'light' | 'dark';

export const PALETTE = {
  light: {
    background: '#efeadc',
    crop: '#e6e2c6',
    pasture: '#dbe5c0',
    woods: '#c3d6a8',
    town: '#e7dfd2',
    farmyard: '#e2d6bf',
    fieldFill: '#cfdc9a',
    fieldLine: '#7d8f3d',
    water: '#79aed4',
    lake: '#a9cde6',
    rail: '#8f8578',
    casing: '#b5ab98',
    paved: '#ffffff',
    gravel: '#f7f0dc',
    dirt: '#d9c7a1',
    highway: '#ffe39a',
    highwayCasing: '#cf9f3b',
    blocked: '#e03131',
    safe: '#2b8a3e',
    safeCasing: '#ffffff',
    shortest: '#e03131',
    advice: '#7048e8',
    pass: '#2f9e44',
    caution: '#f08c00',
    fail: '#e03131',
    stroke: '#ffffff',
    selected: '#1c2a20',
  },
  dark: {
    background: '#161b1e',
    crop: '#222a24',
    pasture: '#223024',
    woods: '#213224',
    town: '#262624',
    farmyard: '#2a2822',
    fieldFill: '#3c4a25',
    fieldLine: '#a3b86a',
    water: '#3f7fae',
    lake: '#24435c',
    rail: '#6f6a62',
    casing: '#0b0d0f',
    paved: '#76808a',
    gravel: '#615f52',
    dirt: '#6b5c43',
    highway: '#9a7a2c',
    highwayCasing: '#0c0f11',
    blocked: '#ff6b6b',
    safe: '#69db7c',
    safeCasing: '#0c0f11',
    shortest: '#ff6b6b',
    advice: '#b197fc',
    pass: '#51cf66',
    caution: '#fcc419',
    fail: '#ff6b6b',
    stroke: '#101416',
    selected: '#f8f9fa',
  },
} as const;

const zoomWidth = (base: number): ExpressionSpecification => [
  'interpolate',
  ['exponential', 1.6],
  ['zoom'],
  9,
  base * 0.35,
  12,
  base,
  16,
  base * 5,
];

const classFactor: ExpressionSpecification = [
  'match',
  ['get', 'cls'],
  ['trunk', 'primary'],
  1.35,
  ['secondary', 'tertiary'],
  1.1,
  'unclassified',
  0.9,
  'residential',
  0.7,
  0.55,
];

const scaled = (base: number): ExpressionSpecification => [
  'interpolate',
  ['exponential', 1.6],
  ['zoom'],
  9,
  ['*', base * 0.35, classFactor],
  12,
  ['*', base, classFactor],
  16,
  ['*', base * 5, classFactor],
];

export const GEOJSON_SOURCES = [
  'landcover',
  'fields',
  'lakes',
  'water',
  'rail',
  'roads',
  'blocked',
  'shortest',
  'advice',
  'safe',
  'restrictions',
  'structures',
  'conflicts',
] as const;
export type SourceId = (typeof GEOJSON_SOURCES)[number];

/** Paint properties that depend on the theme, by layer id. */
export function themedPaint(theme: Theme): Record<string, Record<string, unknown>> {
  const c = PALETTE[theme];
  return {
    background: { 'background-color': c.background },
    basemap:
      theme === 'dark'
        ? {
            'raster-opacity': 0.9,
            'raster-brightness-max': 0.38,
            'raster-saturation': -0.7,
            'raster-contrast': 0.1,
          }
        : {
            'raster-opacity': 0.9,
            'raster-brightness-max': 1,
            'raster-saturation': -0.25,
            'raster-contrast': 0,
          },
    landcover: {
      'fill-color': [
        'match',
        ['get', 'kind'],
        'woods',
        c.woods,
        'pasture',
        c.pasture,
        'town',
        c.town,
        'farmyard',
        c.farmyard,
        c.crop,
      ],
    },
    'fields-fill': { 'fill-color': c.fieldFill },
    'fields-line': { 'line-color': c.fieldLine },
    lakes: { 'fill-color': c.lake },
    water: { 'line-color': c.water },
    'rail-base': { 'line-color': c.rail },
    'rail-ties': { 'line-color': c.rail },
    'roads-casing': {
      'line-color': ['match', ['get', 'cls'], ['trunk', 'primary'], c.highwayCasing, c.casing],
    },
    'roads-fill': {
      'line-color': [
        'match',
        ['get', 'cls'],
        ['trunk', 'primary'],
        c.highway,
        [
          'match',
          ['get', 'surface'],
          'paved',
          c.paved,
          'dirt',
          c.dirt,
          'gravel',
          c.gravel,
          ['match', ['get', 'cls'], ['secondary', 'tertiary', 'residential'], c.paved, c.gravel],
        ],
      ],
    },
    blocked: { 'line-color': c.blocked },
    'shortest-casing': { 'line-color': c.safeCasing },
    shortest: { 'line-color': c.shortest },
    advice: { 'line-color': c.advice },
    'safe-casing': { 'line-color': c.safeCasing },
    safe: { 'line-color': c.safe },
    restrictions: {
      'circle-color': ['match', ['get', 'verdict'], 'fail', c.fail, 'caution', c.caution, c.pass],
      'circle-stroke-color': c.stroke,
    },
    'structures-selected': { 'circle-stroke-color': c.selected },
    structures: {
      'circle-color': ['match', ['get', 'verdict'], 'fail', c.fail, 'caution', c.caution, c.pass],
      'circle-stroke-color': c.stroke,
    },
    conflicts: { 'circle-stroke-color': c.fail },
  };
}

export function buildStyle(theme: Theme, basemap: boolean): StyleSpecification {
  const paint = themedPaint(theme);
  const sources: StyleSpecification['sources'] = {
    basemap: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      maxzoom: 19,
      attribution:
        '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    },
  };
  for (const id of GEOJSON_SOURCES) {
    sources[id] = { type: 'geojson', data: { type: 'FeatureCollection', features: [] } };
  }
  const p = (id: string) => paint[id] ?? {};
  const layers: LayerSpecification[] = [
    { id: 'background', type: 'background', paint: p('background') },
    {
      id: 'basemap',
      type: 'raster',
      source: 'basemap',
      layout: { visibility: basemap ? 'visible' : 'none' },
      paint: p('basemap'),
    },
    {
      id: 'landcover',
      type: 'fill',
      source: 'landcover',
      paint: { ...p('landcover'), 'fill-opacity': basemap ? 0 : 1 },
    },
    {
      id: 'fields-fill',
      type: 'fill',
      source: 'fields',
      paint: { ...p('fields-fill'), 'fill-opacity': 0.45 },
    },
    {
      id: 'fields-line',
      type: 'line',
      source: 'fields',
      paint: { ...p('fields-line'), 'line-width': 1.4, 'line-dasharray': [3, 2] },
    },
    { id: 'lakes', type: 'fill', source: 'lakes', paint: p('lakes') },
    {
      id: 'water',
      type: 'line',
      source: 'water',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        ...p('water'),
        'line-width': [
          'interpolate',
          ['exponential', 1.6],
          ['zoom'],
          9,
          ['*', 0.56, ['match', ['get', 'kind'], 'river', 1.6, 1]],
          12,
          ['*', 1.6, ['match', ['get', 'kind'], 'river', 1.6, 1]],
          16,
          ['*', 8, ['match', ['get', 'kind'], 'river', 1.6, 1]],
        ],
      },
    },
    {
      id: 'rail-base',
      type: 'line',
      source: 'rail',
      paint: { ...p('rail-base'), 'line-width': zoomWidth(1.2) },
    },
    {
      id: 'rail-ties',
      type: 'line',
      source: 'rail',
      paint: { ...p('rail-ties'), 'line-width': zoomWidth(4), 'line-dasharray': [0.25, 2.5] },
    },
    {
      id: 'roads-casing',
      type: 'line',
      source: 'roads',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { ...p('roads-casing'), 'line-width': scaled(4.2) },
    },
    {
      id: 'roads-fill',
      type: 'line',
      source: 'roads',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { ...p('roads-fill'), 'line-width': scaled(2.8) },
    },
    {
      id: 'blocked',
      type: 'line',
      source: 'blocked',
      layout: { 'line-cap': 'round' },
      paint: { ...p('blocked'), 'line-width': zoomWidth(1.6), 'line-opacity': 0.45 },
    },
    {
      id: 'shortest-casing',
      type: 'line',
      source: 'shortest',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { ...p('shortest-casing'), 'line-width': zoomWidth(6), 'line-opacity': 0.9 },
    },
    {
      id: 'shortest',
      type: 'line',
      source: 'shortest',
      layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: { ...p('shortest'), 'line-width': zoomWidth(3.6), 'line-dasharray': [1.6, 1.1] },
    },
    {
      id: 'advice',
      type: 'line',
      source: 'advice',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { ...p('advice'), 'line-width': zoomWidth(4), 'line-dasharray': [0.6, 1.4] },
    },
    {
      id: 'safe-casing',
      type: 'line',
      source: 'safe',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { ...p('safe-casing'), 'line-width': zoomWidth(8.5) },
    },
    {
      id: 'safe',
      type: 'line',
      source: 'safe',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { ...p('safe'), 'line-width': zoomWidth(5.2) },
    },
    {
      id: 'roads-hit',
      type: 'line',
      source: 'roads',
      paint: { 'line-color': '#000000', 'line-opacity': 0, 'line-width': 14 },
    },
    {
      id: 'restrictions',
      type: 'circle',
      source: 'restrictions',
      paint: {
        ...p('restrictions'),
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, 2.5, 13, 5, 16, 8],
        'circle-stroke-width': 2,
        'circle-pitch-alignment': 'map',
      },
    },
    {
      id: 'conflicts',
      type: 'circle',
      source: 'conflicts',
      paint: {
        ...p('conflicts'),
        'circle-color': 'rgba(0,0,0,0)',
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, 9, 13, 14, 16, 20],
        'circle-stroke-width': 3,
      },
    },
    {
      id: 'structures-selected',
      type: 'circle',
      source: 'structures',
      filter: ['==', ['get', 'id'], ''],
      paint: {
        ...p('structures-selected'),
        'circle-color': 'rgba(0,0,0,0)',
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, 9, 13, 13, 16, 18],
        'circle-stroke-width': 3,
      },
    },
    {
      id: 'structures',
      type: 'circle',
      source: 'structures',
      paint: {
        ...p('structures'),
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, 3, 12, 5.5, 16, 10],
        'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 9, 1, 13, 2, 16, 3],
      },
    },
  ];
  return { version: 8, sources, layers };
}
