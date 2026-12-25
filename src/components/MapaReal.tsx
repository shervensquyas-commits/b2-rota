import { useEffect, useRef, useState } from 'react';
import maplibregl, { type Map as MLMap, type Marker } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { STYLE_URL } from '../lib/mapOffline';
import { TRES_LAGOAS } from '../lib/cars';
import type { LatLng } from '../lib/db';
import { Icon } from './Icon';
import { useGarageVisual } from './DailyGoalBar';
import { season } from '../lib/season';
import { falhou3d, useVisual3d, visual3d } from '../lib/visual3d';
import type { Mapa3D, Trilho } from '../tresd/mapa3d';

export interface Pin extends LatLng { id: string; label: string; cls?: string; title?: string }

const CAR_SVG = `<svg width="34" height="52" viewBox="0 0 34 52" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="cg" x1="0" x2="1"><stop offset="0" stop-color="#8f5cff"/><stop offset="1" stop-color="#5b18c0"/></linearGradient></defs><rect x="3" y="2" width="28" height="48" rx="11" fill="url(#cg)" stroke="#fff" stroke-width="2.5"/><path d="M8 15 Q17 9 26 15 L24 22 L10 22 Z" fill="#1b2230"/><path d="M10 37 L24 37 L26 43 Q17 47 8 43 Z" fill="#1b2230"/><rect x="7" y="3" width="5" height="3" rx="1.5" fill="#fff8d0"/><rect x="22" y="3" width="5" height="3" rx="1.5" fill="#fff8d0"/><rect x="12" y="24" width="10" height="11" rx="3" fill="#b6ef2b"/></svg>`;

export interface CarPos extends LatLng { bearing: number }

/** Só para o visual 3D: o que a navegação sabe além da posição. */
export interface Info3D { trilho: Trilho; along?: number; margem?: number; chegou?: boolean; curva?: { lng: number; lat: number; rumo: number; m: number } | null; destino?: LatLng | null }

export function MapView({ folga, foco, sel, info3d, pins, lines, onPin, onPick, fitKey, className, follow, children, pickMode, car, carDim, followCar, animateAlong }: {
  /** Espaço tapado por cima do mapa (folha, botões): o enquadramento conta com ele. */
  folga?: { top: number; bottom: number; left: number; right: number };
  foco?: (LatLng & { k: string }) | null;
  sel?: string | null;
  info3d?: Info3D | null;
  car?: CarPos | null;
  followCar?: boolean;
  carDim?: boolean; // sinal fraco: carro esbatido
  animateAlong?: [number, number][] | null;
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
  const carMk = useRef<Marker | null>(null);
  const lastFollow = useRef(0);
  const carMarker = (m: MLMap) => {
    if (!carMk.current) {
      const el = document.createElement('div'); el.className = 'car-mk'; el.innerHTML = CAR_SVG;
      carMk.current = new maplibregl.Marker({ element: el, rotationAlignment: 'map', pitchAlignment: 'map' }).setLngLat([TRES_LAGOAS.lng, TRES_LAGOAS.lat]).addTo(m);
    }
    return carMk.current;
  };
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const folgaRef = useRef(folga); folgaRef.current = folga;
  const pickRef = useRef(onPick); pickRef.current = onPick;
  const pinRef = useRef(onPin); pinRef.current = onPin;

  useEffect(() => {
    if (!box.current) return;
    let m: MLMap;
    try {
      m = new maplibregl.Map({
        container: box.current, style: STYLE_URL, center: [TRES_LAGOAS.lng, TRES_LAGOAS.lat], zoom: 12.6,
        attributionControl: { compact: true }, pitchWithRotate: false, dragRotate: false, ...(visual3d() ? { antialias: true } : {}),
      });
    } catch { setFailed(true); return; }
    map.current = m;
    m.touchZoomRotate.disableRotation();
    m.on('load', () => {
      setLoaded(true);
      m.addSource('route', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      m.addLayer({ id: 'route-casing', type: 'line', source: 'route', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 9, 'line-opacity': 0.9 } });
      // (o tracejado não aceita valor por linha: duas camadas, uma cheia e outra tracejada)
      m.addLayer({ id: 'route-line', type: 'line', source: 'route', filter: ['!', ['get', 'dashed']], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': ['coalesce', ['get', 'color'], '#6b21d6'], 'line-width': 5 } });
      m.addLayer({ id: 'route-dash', type: 'line', source: 'route', filter: ['get', 'dashed'], layout: { 'line-join': 'round', 'line-cap': 'butt' }, paint: { 'line-color': ['coalesce', ['get', 'color'], '#6b21d6'], 'line-width': 4, 'line-dasharray': [2, 1.5] } });
      // setas do sentido da rota
      try {
        m.addLayer({ id: 'route-arrows', type: 'symbol', source: 'route', layout: { 'symbol-placement': 'line', 'symbol-spacing': 70, 'text-field': '›', 'text-size': 22, 'text-keep-upright': false, 'text-allow-overlap': true, 'text-font': ['Noto Sans Bold'], 'text-offset': [0, -0.1] }, paint: { 'text-color': '#ffffff', 'text-halo-color': ['coalesce', ['get', 'color'], '#6b21d6'], 'text-halo-width': 1.5 } });
      } catch { /* estilo sem fontes: fica sem setas */ }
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
      btn.className = 'mk ' + (p.cls || ''); btn.dataset.id = p.id;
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

  // enquadrar: mostra sempre todas as paradas e a linha da rota
  const fitAll = (animate = true, force = false) => {
    const m = map.current; if (!m) return;
    if (followCar && !force) return; // a navegar, o mapa segue o carro
    m.resize();
    const pts: [number, number][] = pins.map(p => [p.lng, p.lat]);
    (lines || []).forEach(l => pts.push(...l.coords));
    if (!pts.length) { const f = folgaRef.current; if (f) m.easeTo({ center: [TRES_LAGOAS.lng, TRES_LAGOAS.lat], zoom: 12.6, offset: [(f.left - f.right) / 2, (f.top - f.bottom) / 2], duration: 0 }); return; }
    if (pts.length === 1) { m.easeTo({ center: pts[0], zoom: 15, duration: 600 }); return; }
    const b = new maplibregl.LngLatBounds(pts[0], pts[0]);
    pts.forEach(p => b.extend(p));
    m.fitBounds(b, { padding: folgaRef.current || { top: 60, bottom: 70, left: 45, right: 60 }, maxZoom: 16, duration: animate ? 700 : 0 });
  };
  // parada escolhida na lista ou no mapa: aproxima, já a contar com a folha
  useEffect(() => { if (folga && !foco) fitAll(); }, [folga?.bottom, folga?.top, !foco]);
  useEffect(() => { const m = map.current; if (!m || !foco) return; const f = folgaRef.current; m.easeTo({ center: [foco.lng, foco.lat], zoom: Math.max(m.getZoom(), 15.2), offset: f ? [(f.left - f.right) / 2, (f.top - f.bottom) / 2] : [0, 0], duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 650 }); }, [foco?.k, folga?.bottom, loaded]);
  useEffect(() => { markers.current.forEach(k => { const b = k.getElement().querySelector<HTMLElement>('.mk'), on = !!sel && b?.dataset.id === sel; b?.classList.toggle('sel', on); k.getElement().style.zIndex = on ? '5' : ''; }); }, [sel, pins]);
  const lineLen = (lines || []).reduce((a, l) => a + l.coords.length, 0);
  useEffect(() => { fitAll(); }, [fitKey, loaded, pins.length, lineLen]);
  // quando o mapa muda de tamanho (rodar o celular, abrir o teclado) volta a enquadrar
  useEffect(() => {
    if (!box.current || !('ResizeObserver' in window)) return;
    let t: number | undefined;
    const ro = new ResizeObserver(() => { clearTimeout(t); t = window.setTimeout(() => fitAll(false), 200); });
    ro.observe(box.current); return () => { ro.disconnect(); clearTimeout(t); };
  }, [loaded]);

  // posição atual
  useEffect(() => {
    const m = map.current; if (!m) return;
    if (!follow) { me.current?.remove(); me.current = null; return; }
    if (!me.current) {
      const el = document.createElement('div'); el.className = 'me-dot';
      me.current = new maplibregl.Marker({ element: el }).setLngLat([follow.lng, follow.lat]).addTo(m);
    } else me.current.setLngLat([follow.lng, follow.lat]);
  }, [follow?.lat, follow?.lng]);

  // visual 3D (em teste): o carrinho com o mascote entra como camada do próprio mapa; se falhar, volta o carro normal
  const v3 = useVisual3d(), veiculo = useGarageVisual()?.selected || 'car', ctl = useRef<Mapa3D | null>(null), [pronto3, setPronto3] = useState(false), quer3 = !!car || !!(animateAlong && animateAlong.length > 1);
  useEffect(() => {
    const m = map.current; if (!m || !loaded || !v3 || !quer3) return; let vivo = true;
    void import('../tresd/mapa3d').then(x => { if (!vivo || map.current !== m) return; const f = season(); ctl.current = x.criaMapa3D(m, { veiculo, roupa: (f?.img as any) || 'b2', cores: f?.tint, px: 54, aoFalhar: e => { ctl.current = null; setPronto3(false); falhou3d(e); } }); carMk.current?.remove(); carMk.current = null; setPronto3(true); }).catch(falhou3d);
    return () => { vivo = false; ctl.current?.tira(); ctl.current = null; setPronto3(false); };
  }, [loaded, v3, quer3, veiculo]);
  useEffect(() => {
    const c = ctl.current; if (!c || !car) return;
    c.trilho(info3d?.trilho || null); c.curva(info3d?.curva || null); c.destino(info3d?.destino || null); c.segue(!!followCar);
    c.poe({ lng: car.lng, lat: car.lat, rumo: car.bearing, fraco: carDim, along: info3d?.along, margem: info3d?.margem, chegou: info3d?.chegou });
  }, [pronto3, car?.lat, car?.lng, car?.bearing, carDim, followCar, info3d?.chegou, info3d?.trilho, info3d?.curva?.m]);
  useEffect(() => { const c = ctl.current; if (c && !car) { c.segue(false); c.destino(null); c.curva(null); c.trilho(null); } }, [pronto3, !car]);

  // carro da navegação (posição real ou simulada)
  useEffect(() => {
    const m = map.current; if (!m || ctl.current) return;
    if (!car) { if (!animateAlong) { carMk.current?.remove(); carMk.current = null; } if (m.getPitch() > 0) { m.setPadding({ top: 0, bottom: 0, left: 0, right: 0 }); m.easeTo({ pitch: 0, bearing: 0, duration: 500 }); } return; }
    const mk = carMarker(m);
    mk.setLngLat([car.lng, car.lat]).setRotation(car.bearing); mk.getElement().style.opacity = carDim ? '.45' : '1';
    if (followCar) {
      const now = performance.now();
      if (now - lastFollow.current > 900) { m.setPadding({ top: 180, bottom: 0, left: 0, right: 0 }); m.easeTo({ center: [car.lng, car.lat], bearing: car.bearing, pitch: 50, zoom: Math.max(m.getZoom(), 16.4), duration: 800 }); }
      else m.jumpTo({ center: [car.lng, car.lat], bearing: m.getBearing() + (((car.bearing - m.getBearing() + 540) % 360) - 180) * 0.12 });
      lastFollow.current = now;
    } else if (m.getPitch() > 0) { m.setPadding({ top: 0, bottom: 0, left: 0, right: 0 }); m.easeTo({ pitch: 0, bearing: 0, duration: 500 }); }
  }, [car?.lat, car?.lng, car?.bearing, followCar, carDim, pronto3]);

  // animação: o carrinho percorre a rota otimizada em loop
  useEffect(() => {
    const m = map.current; if (!m || !animateAlong || animateAlong.length < 2 || car) return;
    const c = animateAlong;
    const cum = [0]; for (let i = 1; i < c.length; i++) cum.push(cum[i - 1] + Math.hypot((c[i][0] - c[i - 1][0]) * Math.cos(c[i][1] * Math.PI / 180), c[i][1] - c[i - 1][1]));
    const total = cum[cum.length - 1] || 1;
    const c3 = ctl.current, mk = c3 ? null : carMarker(m);
    const dur = Math.min(26000, Math.max(9000, c.length * 40));
    let raf = 0; const t0 = performance.now();
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const tick = (now: number) => {
      const a = (((now - t0) % dur) / dur) * total;
      let i = 0; while (i < cum.length - 2 && cum[i + 1] < a) i++;
      const t = (a - cum[i]) / ((cum[i + 1] - cum[i]) || 1);
      const lng = c[i][0] + (c[i + 1][0] - c[i][0]) * t, lat = c[i][1] + (c[i + 1][1] - c[i][1]) * t;
      const br = (Math.atan2((c[i + 1][0] - c[i][0]) * Math.cos(lat * Math.PI / 180), c[i + 1][1] - c[i][1]) * 180 / Math.PI + 360) % 360;
      if (mk) mk.setLngLat([lng, lat]).setRotation(br); else c3!.poe({ lng, lat, rumo: br, acao: 'dirige' });
      if (!reduce) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); carMk.current?.remove(); carMk.current = null; };
  }, [animateAlong, !!car, pronto3]);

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
            <b>Mapa sem conexão</b>
            <span className="small">Baixe o mapa de Três Lagoas em Perfil → Mapa offline para usar sem internet.</span>
          </div>
        </div>
      )}
      <div className="map-overlay tr">
        <button className="iconbtn" aria-label="A minha localização" onClick={locate}><Icon name="locate" /></button>
        {pins.length > 1 && <button className="iconbtn" aria-label="Ver a rota toda" onClick={() => fitAll(true, true)}><Icon name="maximize" /></button>}
      </div>
      {children}
    </div>
  );
}
