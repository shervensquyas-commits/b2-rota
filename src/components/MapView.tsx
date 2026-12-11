import { useEffect, useRef, useState } from 'react';
import maplibregl, { type Map as MLMap, type Marker } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { STYLE_URL } from '../lib/mapOffline';
import { TRES_LAGOAS } from '../lib/cars';
import type { LatLng } from '../lib/db';
import { Icon } from './Icon';

export interface Pin extends LatLng { id: string; label: string; cls?: string; title?: string }

export function MapView({ pins, lines, onPin, onPick, fitKey, className, follow, children, pickMode }: {
  pins: Pin[];
  lines?: { coords: [number, number][]; color?: string; dashed?: boolean }[];
  onPin?: (id: string) => void;
  onPick?: (p: LatLng) => void;
  fitKey?: string;
  className?: string;
  follow?: LatLng | null;
  children?: React.ReactNode;
  pickMode?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MLMap | null>(null);
  const markers = useRef<Marker[]>([]);
  const me = useRef<Marker | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const pickRef = useRef(onPick); pickRef.current = onPick;
  const pinRef = useRef(onPin); pinRef.current = onPin;

  useEffect(() => {
    if (!box.current) return;
    let m: MLMap;
    try {
      m = new maplibregl.Map({
        container: box.current, style: STYLE_URL, center: [TRES_LAGOAS.lng, TRES_LAGOAS.lat], zoom: 12.6,
        attributionControl: { compact: true }, pitchWithRotate: false, dragRotate: false,
      });
    } catch { setFailed(true); return; }
    map.current = m;
    m.touchZoomRotate.disableRotation();
    m.on('load', () => {
      setLoaded(true);
      m.addSource('route', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      m.addLayer({ id: 'route-casing', type: 'line', source: 'route', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 9, 'line-opacity': 0.9 } });
      m.addLayer({ id: 'route-line', type: 'line', source: 'route', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': ['coalesce', ['get', 'color'], '#6b21d6'], 'line-width': 5, 'line-dasharray': ['case', ['get', 'dashed'], ['literal', [1.5, 1.5]], ['literal', [1, 0]]] as any } });
    });
    m.on('error', (e) => { if (!m.isStyleLoaded() && String(e?.error?.message || '').match(/fetch|network|Failed/i)) setFailed(true); });
    m.on('click', (e) => { pickRef.current?.({ lat: e.lngLat.lat, lng: e.lngLat.lng }); });
    const ro = new ResizeObserver(() => m.resize());
    ro.observe(box.current);
    return () => { ro.disconnect(); m.remove(); map.current = null; };
  }, []);

  // marcadores
  useEffect(() => {
    const m = map.current; if (!m) return;
    markers.current.forEach(x => x.remove());
    markers.current = pins.map(p => {
      const el = document.createElement('div');
      const btn = document.createElement('button');
      btn.className = 'mk ' + (p.cls || '');
      btn.setAttribute('aria-label', p.title || p.label);
      const b = document.createElement('b'); b.textContent = String(p.label); btn.appendChild(b);
      el.appendChild(btn);
      btn.addEventListener('click', ev => { ev.stopPropagation(); pinRef.current?.(p.id); });
      return new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat([p.lng, p.lat]).addTo(m);
    });
  }, [pins]);

  // linhas da rota
  useEffect(() => {
    const m = map.current; if (!m || !loaded) return;
    const src = m.getSource('route') as maplibregl.GeoJSONSource | undefined;
    src?.setData({
      type: 'FeatureCollection',
      features: (lines || []).filter(l => l.coords.length > 1).map(l => ({ type: 'Feature', properties: { color: l.color || '#6b21d6', dashed: !!l.dashed }, geometry: { type: 'LineString', coordinates: l.coords } })),
    });
  }, [lines, loaded]);

  // enquadrar
  useEffect(() => {
    const m = map.current; if (!m) return;
    const pts: [number, number][] = pins.map(p => [p.lng, p.lat]);
    (lines || []).forEach(l => pts.push(...l.coords));
    if (!pts.length) return;
    if (pts.length === 1) { m.easeTo({ center: pts[0], zoom: 15, duration: 600 }); return; }
    const b = new maplibregl.LngLatBounds(pts[0], pts[0]);
    pts.forEach(p => b.extend(p));
    m.fitBounds(b, { padding: { top: 50, bottom: 60, left: 40, right: 50 }, maxZoom: 16, duration: 700 });
  }, [fitKey, loaded]);

  // posição atual
  useEffect(() => {
    const m = map.current; if (!m) return;
    if (!follow) { me.current?.remove(); me.current = null; return; }
    if (!me.current) {
      const el = document.createElement('div'); el.className = 'me-dot';
      me.current = new maplibregl.Marker({ element: el }).setLngLat([follow.lng, follow.lat]).addTo(m);
    } else me.current.setLngLat([follow.lng, follow.lat]);
  }, [follow?.lat, follow?.lng]);

  const locate = () => {
    navigator.geolocation?.getCurrentPosition(p => {
      map.current?.easeTo({ center: [p.coords.longitude, p.coords.latitude], zoom: 15.5 });
      if (!me.current && map.current) {
        const el = document.createElement('div'); el.className = 'me-dot';
        me.current = new maplibregl.Marker({ element: el }).setLngLat([p.coords.longitude, p.coords.latitude]).addTo(map.current);
      } else me.current?.setLngLat([p.coords.longitude, p.coords.latitude]);
    }, () => {}, { enableHighAccuracy: true, timeout: 8000 });
  };

  return (
    <div className={'map ' + (className || '')} style={pickMode ? { cursor: 'crosshair' } : undefined}>
      <div ref={box} style={{ position: 'absolute', inset: 0 }} />
      {failed && (
        <div className="map-empty">
          <div className="col" style={{ alignItems: 'center' }}>
            <Icon name="wifiOff" size={30} />
            <b>Mapa sem ligação</b>
            <span className="small">Baixe o mapa de Três Lagoas em Perfil → Mapa offline para usar sem internet.</span>
          </div>
        </div>
      )}
      <div className="map-overlay tr">
        <button className="iconbtn" aria-label="A minha localização" onClick={locate}><Icon name="locate" /></button>
      </div>
      {children}
    </div>
  );
}
