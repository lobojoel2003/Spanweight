import { useEffect, useRef, useState } from 'preact/hooks';
import {
  AttributionControl,
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  ScaleControl,
  setWorkerUrl,
  type GeoJSONSource,
  type MapGeoJSONFeature,
} from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { RegionPlace } from '@spanweight/router';
import type { FC, StaticLayers } from '../lib/mapData';
import { buildStyle, themedPaint, type SourceId, type Theme } from './style';

setWorkerUrl(workerUrl);

export type PickMode = 'from' | 'to' | 'edge' | null;

export interface MapFocus {
  bbox: [number, number, number, number];
  /** Change to re-trigger a fit even with the same box. */
  nonce: number;
  /** Pixels to keep clear on the left (desktop panel) or bottom (mobile sheet). */
  padding?: { top: number; bottom: number; left: number; right: number };
}

export interface MapViewProps {
  regionId: string;
  initialBbox: [number, number, number, number];
  staticLayers: StaticLayers | null;
  dynamic: Partial<Record<SourceId, FC>>;
  places: RegionPlace[];
  endpoints: { from?: [number, number]; to?: [number, number] };
  selectedStructure: string | null;
  theme: Theme;
  basemap: boolean;
  pickMode: PickMode;
  focus: MapFocus | null;
  onPick(lngLat: [number, number]): void;
  onSelectStructure(id: string | null): void;
  onSelectEdge(edge: number): void;
}

const PLACE_ICON: Record<RegionPlace['kind'], string> = {
  field: '',
  bin: '◉',
  elevator: '▮',
  farmstead: '⌂',
  town: '',
  other: '•',
};

function placeElement(place: RegionPlace): HTMLElement {
  const el = document.createElement('div');
  el.className = `map-label map-label--${place.kind}`;
  const icon = PLACE_ICON[place.kind];
  if (icon) {
    const i = document.createElement('span');
    i.className = 'map-label__icon';
    i.textContent = icon;
    el.append(i);
  }
  const t = document.createElement('span');
  t.textContent = place.name;
  el.append(t);
  return el;
}

function pinElement(kind: 'from' | 'to'): HTMLElement {
  const el = document.createElement('div');
  el.className = `map-pin map-pin--${kind}`;
  el.innerHTML = `<span class="map-pin__shape"></span><b>${kind === 'from' ? 'A' : 'B'}</b>`;
  el.setAttribute('aria-label', kind === 'from' ? 'Start' : 'Destination');
  return el;
}

export function MapView(props: MapViewProps) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const [ready, setReady] = useState(false);
  const propsRef = useRef(props);
  propsRef.current = props;
  const placeMarkers = useRef<Marker[]>([]);
  const pins = useRef<{ from?: Marker; to?: Marker }>({});

  // Create the map once.
  useEffect(() => {
    if (!container.current) return;
    const map = new MapLibreMap({
      container: container.current,
      style: buildStyle(props.theme, props.basemap),
      bounds: props.initialBbox,
      fitBoundsOptions: { padding: 24 },
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
      maxPitch: 0,
      fadeDuration: 0,
    });
    map.touchZoomRotate.disableRotation();
    map.addControl(new NavigationControl({ showCompass: false }), 'top-right');
    map.addControl(new ScaleControl({ unit: 'imperial' }), 'bottom-right');
    map.addControl(new AttributionControl({ compact: true }), 'bottom-right');
    mapRef.current = map;
    map.on('load', () => setReady(true));

    const hitLayers = ['structures', 'restrictions'];
    map.on('click', (e) => {
      const p = propsRef.current;
      if (p.pickMode === 'from' || p.pickMode === 'to') {
        p.onPick([e.lngLat.lng, e.lngLat.lat]);
        return;
      }
      const box: [[number, number], [number, number]] = [
        [e.point.x - 10, e.point.y - 10],
        [e.point.x + 10, e.point.y + 10],
      ];
      if (p.pickMode === 'edge') {
        const roads = map.queryRenderedFeatures(box, { layers: ['roads-hit'] });
        const edge = roads[0]?.properties?.edge;
        if (typeof edge === 'number') p.onSelectEdge(edge);
        return;
      }
      const hits: MapGeoJSONFeature[] = map.queryRenderedFeatures(box, { layers: hitLayers });
      const structure = hits.find((f) => f.layer.id === 'structures');
      if (structure) {
        p.onSelectStructure(String(structure.properties?.id));
        return;
      }
      const restriction = hits.find((f) => f.layer.id === 'restrictions');
      if (restriction && typeof restriction.properties?.edge === 'number') {
        p.onSelectEdge(restriction.properties.edge as number);
        return;
      }
      p.onSelectStructure(null);
    });
    for (const layer of hitLayers) {
      map.on('mouseenter', layer, () => {
        if (!propsRef.current.pickMode) map.getCanvas().style.cursor = 'pointer';
      });
      map.on('mouseleave', layer, () => {
        if (!propsRef.current.pickMode) map.getCanvas().style.cursor = '';
      });
    }
    const updateZoomClass = () => {
      container.current?.classList.toggle('map--far', map.getZoom() < 11.2);
    };
    map.on('zoom', updateZoomClass);
    updateZoomClass();
    return () => {
      map.remove();
      mapRef.current = null;
    };
    // The map is created once; later prop changes are applied by the effects below.
  }, []);

  // Fit to a new region.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.fitBounds(props.initialBbox, { padding: 24, duration: 0 });
  }, [props.regionId]);

  // Static region layers.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !props.staticLayers) return;
    for (const [id, data] of Object.entries(props.staticLayers)) {
      (map.getSource(id) as GeoJSONSource | undefined)?.setData(data);
    }
  }, [ready, props.staticLayers]);

  // Dynamic layers.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    for (const [id, data] of Object.entries(props.dynamic)) {
      if (data) (map.getSource(id) as GeoJSONSource | undefined)?.setData(data);
    }
  }, [ready, props.dynamic]);

  // Selection highlight.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    map.setFilter('structures-selected', ['==', ['get', 'id'], props.selectedStructure ?? '']);
  }, [ready, props.selectedStructure]);

  // Theme and basemap.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    for (const [layer, paint] of Object.entries(themedPaint(props.theme))) {
      if (!map.getLayer(layer)) continue;
      for (const [prop, value] of Object.entries(paint)) {
        map.setPaintProperty(layer, prop as never, value as never);
      }
    }
    map.setLayoutProperty('basemap', 'visibility', props.basemap ? 'visible' : 'none');
    map.setPaintProperty('landcover', 'fill-opacity', props.basemap ? 0 : 1);
  }, [ready, props.theme, props.basemap]);

  // Cursor for pick modes.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.getCanvas().style.cursor = props.pickMode ? 'crosshair' : '';
  }, [props.pickMode]);

  // Place labels.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    for (const m of placeMarkers.current) m.remove();
    placeMarkers.current = props.places.map((place) =>
      new Marker({
        element: placeElement(place),
        anchor: place.kind === 'field' ? 'center' : 'left',
        offset: place.kind === 'field' ? [0, 0] : [-6, 0],
      })
        .setLngLat([place.lon, place.lat])
        .addTo(map),
    );
  }, [props.places]);

  // Trip end pins.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    for (const kind of ['from', 'to'] as const) {
      const at = props.endpoints[kind];
      const existing = pins.current[kind];
      if (!at) {
        existing?.remove();
        delete pins.current[kind];
      } else if (existing) {
        existing.setLngLat(at);
      } else {
        pins.current[kind] = new Marker({ element: pinElement(kind), anchor: 'bottom' })
          .setLngLat(at)
          .addTo(map);
      }
    }
  }, [
    props.endpoints.from?.[0],
    props.endpoints.from?.[1],
    props.endpoints.to?.[0],
    props.endpoints.to?.[1],
  ]);

  // Focus requests (fit a route or zoom to a structure).
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !props.focus) return;
    const [w, s, e, n] = props.focus.bbox;
    if (w === e && s === n) {
      map.easeTo({ center: [w, s], zoom: Math.max(map.getZoom(), 14.5), duration: 600 });
    } else {
      map.fitBounds(props.focus.bbox, {
        padding: props.focus.padding ?? { top: 60, bottom: 60, left: 60, right: 60 },
        duration: 600,
        maxZoom: 14.2,
      });
    }
  }, [props.focus?.nonce]);

  return (
    <div ref={container} class="map" data-testid="map" data-ready={ready ? 'true' : 'false'} />
  );
}
