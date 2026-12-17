import type { LatLng, Place } from './db';
import { TL_BBOX, TRES_LAGOAS } from './cars';
import { db } from './db';

export function haversine(a: LatLng, b: LatLng) {
  const R = 6371, toR = Math.PI / 180;
  const dLat = (b.lat - a.lat) * toR, dLng = (b.lng - a.lng) * toR;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * toR) * Math.cos(b.lat * toR) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

async function getJSON(url: string, ms = 9000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}

// ---- busca de moradas -------------------------------------------------
export interface AddrHit extends Place {
  street: string; number: string; district: string; city: string; cep: string; sub: string;
}

export async function searchAddress(q: string, near: LatLng = TRES_LAGOAS): Promise<AddrHit[]> {
  if (!q.trim()) return [];
  const [w, s, e, n] = TL_BBOX;
  const pad = 0.6;
  const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lat=${near.lat}&lon=${near.lng}&limit=8&bbox=${w - pad},${s - pad},${e + pad},${n + pad}`;
  const j = await getJSON(url);
  return (j.features || []).map((f: any) => {
    const p = f.properties || {};
    const [lng, lat] = f.geometry.coordinates;
    const street = p.street || (p.type === 'street' ? p.name : '') || '';
    const number = p.housenumber || '';
    const district = p.district || p.locality || p.suburb || '';
    const city = p.city || p.county || '';
    const title = p.type === 'street' || !p.name || p.name === street
      ? [street || p.name, number].filter(Boolean).join(', ')
      : p.name;
    const sub = [p.type !== 'street' && p.name !== street ? [street, number].filter(Boolean).join(', ') : '', district, city].filter(Boolean).join(' · ');
    return { lat, lng, label: title || sub, street, number, district, city, cep: p.postcode || '', sub };
  });
}

// ---- geocodificação de moradas (com validação) --------------------------
// Problema real: quando a rua não era encontrada, as buscas “soltas” devolviam
// qualquer coisa com “Três Lagoas” no nome (ex.: o aeroporto). Agora só aceitamos
// um resultado se estiver dentro da cidade E se o nome da rua bater com o pedido.
export type GeoPrecision = 'num' | 'rua' | 'cep' | 'manual';
export interface GeoHit extends LatLng { precision: GeoPrecision }

const fold = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const ABBR: [RegExp, string][] = [
  [/^av\.?\s/i, 'Avenida '], [/^r\.\s?/i, 'Rua '], [/^tv\.?\s/i, 'Travessa '], [/^al\.?\s/i, 'Alameda '], [/^pc\.?\s|^pça\.?\s/i, 'Praça '], [/^rod\.?\s/i, 'Rodovia '],
  [/\bdr\.?\s/gi, 'Doutor '], [/\bdra\.?\s/gi, 'Doutora '], [/\bcel\.?\s/gi, 'Coronel '], [/\bprof\.?\s/gi, 'Professor '], [/\bprofa\.?\s/gi, 'Professora '],
  [/\beng\.?\s/gi, 'Engenheiro '], [/\bpres\.?\s/gi, 'Presidente '], [/\bsto\.?\s/gi, 'Santo '], [/\bsta\.?\s/gi, 'Santa '], [/\bgal\.?\s|\bgen\.?\s/gi, 'General '],
  [/\bmal\.?\s/gi, 'Marechal '], [/\bcap\.?\s/gi, 'Capitão '], [/\bten\.?\s/gi, 'Tenente '], [/\bsen\.?\s/gi, 'Senador '], [/\bdep\.?\s/gi, 'Deputado '], [/\bver\.?\s/gi, 'Vereador '],
];
const TYPE_WORDS = new Set(['rua', 'avenida', 'travessa', 'alameda', 'praca', 'rodovia', 'estrada', 'r', 'av', 'tv']);
const STOP = new Set(['de', 'da', 'do', 'dos', 'das', 'e', 'doutor', 'doutora', 'coronel', 'professor', 'professora', 'engenheiro', 'presidente', 'santo', 'santa', 'general', 'marechal', 'capitao', 'tenente', 'senador', 'deputado', 'vereador', 'dr', 'cel', 'prof']);

/** Tira complemento (“- Casa Cinza…”, “/ Centro”) e expande abreviaturas. */
export function normStreet(raw: string) {
  let t = (raw || '').split(/\s[-–]\s|\s\/\s|\(/)[0].replace(/\s+/g, ' ').trim();
  for (const [re, rep] of ABBR) t = t.replace(re, rep);
  return t.replace(/\s+/g, ' ').trim();
}
function coreTokens(name: string) {
  return fold(normStreet(name)).replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(w => w && !TYPE_WORDS.has(w) && !STOP.has(w) && w.length > 1);
}
/** 0..1: quanto do nome pedido aparece no nome encontrado. */
export function streetMatch(wanted: string, found: string) {
  const a = coreTokens(wanted), b = coreTokens(found);
  if (!a.length || !b.length) return 0;
  const hit = a.filter(w => b.some(x => x === w || (w.length >= 5 && (x.startsWith(w.slice(0, 5)) || w.startsWith(x.slice(0, 5))))));
  if (!hit.some(w => w.length >= 4)) return 0;
  // “Av. Dr Eloy M Chaves Terrace Business Center” vs “Avenida Doutor Eloy Chaves”: o nome todo da rua encontrada aparece
  const allOfFound = b.length >= 2 && b.every(x => a.some(w => w === x || (w.length >= 5 && x.startsWith(w.slice(0, 5)))));
  return Math.max(hit.length / a.length, allOfFound ? 0.9 : 0);
}
export function insideCity(p: LatLng) {
  const [w, s, e, n] = TL_BBOX;
  return p.lat >= s && p.lat <= n && p.lng >= w && p.lng <= e;
}
const BAD_CLASS = new Set(['aeroway', 'boundary', 'railway', 'waterway', 'natural', 'landuse']);

async function nominatim(params: Record<string, string>) {
  const [w, s, e, n] = TL_BBOX;
  const qs = new URLSearchParams({ format: 'jsonv2', limit: '8', countrycodes: 'br', addressdetails: '1', viewbox: `${w},${n},${e},${s}`, bounded: '1', ...params });
  const j = await getJSON('https://nominatim.openstreetmap.org/search?' + qs.toString());
  return Array.isArray(j) ? j : [];
}

function pickNominatim(list: any[], street: string, number: string): GeoHit | null {
  let best: { h: GeoHit; score: number } | null = null;
  for (const r of list) {
    const pt = { lat: +r.lat, lng: +r.lon };
    if (!insideCity(pt) || BAD_CLASS.has(r.category || r.class)) continue;
    const a = r.address || {};
    const road = a.road || a.pedestrian || a.footway || (((r.category || r.class) === 'highway') ? r.name : '') || '';
    const m = streetMatch(street, road);
    if (m < 0.6) continue;
    const exact = !!number && !!a.house_number && onlyNum(a.house_number) === onlyNum(number);
    const score = m + (exact ? 1 : 0);
    if (!best || score > best.score) best = { h: { ...pt, precision: exact ? 'num' : 'rua' }, score };
  }
  return best?.h || null;
}
const onlyNum = (t: string) => (t || '').replace(/\D/g, '');

async function photonValidated(street: string, number: string): Promise<GeoHit | null> {
  const [w, s, e, n] = TL_BBOX;
  // sem “Três Lagoas” no texto: era isso que puxava o aeroporto
  const url = `https://photon.komoot.io/api/?q=${encodeURIComponent([street, number].filter(Boolean).join(' '))}&lat=${TRES_LAGOAS.lat}&lon=${TRES_LAGOAS.lng}&limit=10&bbox=${w},${s},${e},${n}`;
  const j = await getJSON(url);
  let best: { h: GeoHit; score: number } | null = null;
  for (const f of j.features || []) {
    const p = f.properties || {};
    const [lng, lat] = f.geometry.coordinates; const pt = { lat, lng };
    if (!insideCity(pt) || BAD_CLASS.has(p.osm_key)) continue;
    const road = p.street || (p.osm_key === 'highway' ? p.name : '') || '';
    const m = streetMatch(street, road);
    if (m < 0.6) continue;
    const exact = !!number && !!p.housenumber && onlyNum(p.housenumber) === onlyNum(number);
    const score = m + (exact ? 1 : 0);
    if (!best || score > best.score) best = { h: { ...pt, precision: exact ? 'num' : 'rua' }, score };
  }
  return best?.h || null;
}

export async function geocodeParts(p: { street: string; number: string; district?: string; city?: string; cep?: string }): Promise<GeoHit | null> {
  const street = normStreet(p.street);
  const number = onlyNum(p.number);
  const key = 'geo3:' + [street, number, p.cep].join('|').toLowerCase();
  const cached = await db.meta.get(key);
  if (cached) {
    if (cached.value) return cached.value;
    if (cached.value === null && Date.now() - (cached as any).at < 6 * 3600e3) return null; // falhou há pouco: não insiste
  }
  const city = p.city && !/tr[eê]s lagoas/i.test(p.city) ? p.city : 'Três Lagoas';
  const variants = Array.from(new Set([street, street.replace(/\b[A-Z]\.\s?/g, '').replace(/\s+/g, ' ').trim()])).filter(Boolean);
  let hit: GeoHit | null = null;
  let online = false;
  try {
    for (const v of variants) {
      if (hit) break;
      const tries: Record<string, string>[] = [];
      if (number) tries.push({ street: `${number} ${v}`, city, state: 'Mato Grosso do Sul' });
      tries.push({ street: v, city, state: 'Mato Grosso do Sul' });
      tries.push({ q: `${v}, ${city}` });
      for (const t of tries) {
        const list = await nominatim(t); online = true;
        hit = pickNominatim(list, v, number);
        if (hit) break;
      }
    }
    if (!hit && street) { hit = await photonValidated(street, number); online = true; }
    if (!hit && p.cep && onlyNum(p.cep).length === 8 && !/^79600000$/.test(onlyNum(p.cep))) {
      const list = await nominatim({ postalcode: onlyNum(p.cep) }); online = true;
      const r = list.find((x: any) => insideCity({ lat: +x.lat, lng: +x.lon }));
      if (r) hit = { lat: +r.lat, lng: +r.lon, precision: 'cep' };
    }
  } catch { /* sem rede ou serviço fora: tenta de novo mais tarde */ }
  if (hit) await db.meta.put({ key, value: hit });
  else if (online) await db.meta.put({ key, value: null, at: Date.now() } as any);
  return hit;
}

export async function reverse(p: LatLng): Promise<Partial<AddrHit> | null> {
  try {
    const j = await getJSON(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&lat=${p.lat}&lon=${p.lng}`);
    const a = j.address || {};
    return {
      street: a.road || a.pedestrian || '', number: a.house_number || '',
      district: a.suburb || a.neighbourhood || a.quarter || '', city: a.city || a.town || a.village || '',
      cep: a.postcode || '', label: j.display_name || '',
    };
  } catch { return null; }
}

export async function viaCep(cep: string) {
  const d = cep.replace(/\D/g, '');
  if (d.length !== 8) return null;
  try {
    const j = await getJSON(`https://viacep.com.br/ws/${d}/json/`);
    if (j.erro) return null;
    return { street: j.logradouro || '', district: j.bairro || '', city: j.localidade || '', uf: j.uf || '', complement: j.complemento || '' };
  } catch { return null; }
}

// ---- matriz de distâncias / rotas ------------------------------------
export interface Matrix { km: number[][]; min: number[][]; source: 'osrm' | 'estimativa' }

export function estimateMatrix(pts: LatLng[], detour: number, speedKmh: number): Matrix {
  const n = pts.length;
  const km = Array.from({ length: n }, () => new Array(n).fill(0));
  const min = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (i !== j) {
    const d = haversine(pts[i], pts[j]) * detour;
    km[i][j] = d; min[i][j] = (d / speedKmh) * 60;
  }
  return { km, min, source: 'estimativa' };
}

export async function osrmMatrix(pts: LatLng[]): Promise<Matrix | null> {
  if (!navigator.onLine || pts.length < 2 || pts.length > 100) return null;
  const coords = pts.map(p => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(';');
  try {
    const j = await getJSON(`https://router.project-osrm.org/table/v1/driving/${coords}?annotations=duration,distance`, 15000);
    if (j.code !== 'Ok') return null;
    const km = j.distances.map((r: number[]) => r.map(v => (v ?? 0) / 1000));
    const min = j.durations.map((r: number[]) => r.map(v => ((v ?? 0) / 60) * 1.15)); // trânsito urbano
    return { km, min, source: 'osrm' };
  } catch { return null; }
}

export async function osrmRoute(pts: LatLng[]): Promise<{ coords: [number, number][]; km: number; min: number } | null> {
  if (!navigator.onLine || pts.length < 2) return null;
  const out: [number, number][] = [];
  let km = 0, min = 0;
  // o servidor público aceita até ~100 pontos por pedido
  for (let i = 0; i < pts.length - 1; i += 90) {
    const chunk = pts.slice(i, i + 91);
    const coords = chunk.map(p => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(';');
    try {
      const j = await getJSON(`https://router.project-osrm.org/route/v1/driving/${coords}?overview=full&geometries=geojson`, 15000);
      if (j.code !== 'Ok') return null;
      out.push(...j.routes[0].geometry.coordinates);
      km += j.routes[0].distance / 1000; min += (j.routes[0].duration / 60) * 1.15;
    } catch { return null; }
  }
  return { coords: out, km, min };
}

// vizinho mais próximo + 2-opt. Índice 0 é o ponto de partida.
export function solveOrder(m: number[][], closed: boolean): number[] {
  const n = m.length;
  if (n <= 2) return Array.from({ length: n }, (_, i) => i);
  const seen = new Array(n).fill(false);
  const path = [0]; seen[0] = true;
  for (let k = 1; k < n; k++) {
    const last = path[path.length - 1];
    let best = -1, bd = Infinity;
    for (let j = 1; j < n; j++) if (!seen[j] && m[last][j] < bd) { bd = m[last][j]; best = j; }
    path.push(best); seen[best] = true;
  }
  const cost = (p: number[]) => {
    let c = 0; for (let i = 0; i < p.length - 1; i++) c += m[p[i]][p[i + 1]];
    if (closed) c += m[p[p.length - 1]][p[0]];
    return c;
  };
  let improved = true, guard = 0, best = cost(path);
  while (improved && guard++ < 60) {
    improved = false;
    for (let i = 1; i < n - 1; i++) {
      for (let k = i + 1; k < n; k++) {
        const cand = path.slice(0, i).concat(path.slice(i, k + 1).reverse(), path.slice(k + 1));
        const c = cost(cand);
        if (c < best - 1e-9) { path.splice(0, n, ...cand); best = c; improved = true; }
      }
    }
  }
  return path;
}

export interface Stop extends LatLng { id: string; packages: number }
export interface TripPlan { stops: string[]; km: number; driveMin: number; stopMin: number; legsKm: number[]; legsMin: number[]; backMin: number }
export interface RoutePlan { trips: TripPlan[]; km: number; min: number; source: 'osrm' | 'estimativa'; start: LatLng }

export async function planRoutes(
  stops: Stop[],
  opt: { base: LatLng | null; returnToBase: boolean; capacity: number; detour: number; speedKmh: number; stopMin: number; online?: boolean; driveFactor?: number },
): Promise<RoutePlan> {
  const start: LatLng = opt.base ?? (stops.length ? centroidStart(stops) : TRES_LAGOAS);
  const groups = splitTrips(stops, start, Math.max(1, opt.capacity));
  const allPts = [start, ...stops];
  let M: Matrix | null = opt.online === false ? null : await osrmMatrix(allPts);
  if (!M) M = estimateMatrix(allPts, opt.detour, opt.speedKmh);
  const f = opt.driveFactor || 1; // aprendido: trânsito real face ao mapa
  if (f !== 1) M = { ...M, min: M.min.map(r => r.map(v => v * f)) };
  const idx = new Map(stops.map((s, i) => [s.id, i + 1]));
  const trips: TripPlan[] = [];
  let km = 0, min = 0;
  groups.forEach((g, gi) => {
    const ids = [0, ...g.map(s => idx.get(s.id)!)];
    const sub = ids.map(a => ids.map(b => M!.km[a][b] * 0.6 + M!.min[a][b] * 0.4));
    const closed = opt.returnToBase || gi < groups.length - 1;
    const order = solveOrder(sub, closed);
    const seq = order.map(o => ids[o]);
    const legsKm: number[] = [], legsMin: number[] = [];
    let tk = 0, tm = 0, backMin = 0;
    for (let i = 0; i < seq.length - 1; i++) { legsKm.push(M!.km[seq[i]][seq[i + 1]]); legsMin.push(M!.min[seq[i]][seq[i + 1]]); tk += M!.km[seq[i]][seq[i + 1]]; tm += M!.min[seq[i]][seq[i + 1]]; }
    if (closed && seq.length > 1) { tk += M!.km[seq[seq.length - 1]][0]; backMin = M!.min[seq[seq.length - 1]][0]; tm += backMin; }
    const stopMin = g.length * opt.stopMin;
    trips.push({ stops: seq.slice(1).map(i => stops[i - 1].id), km: tk, driveMin: tm, stopMin, legsKm, legsMin, backMin });
    km += tk; min += tm + stopMin;
  });
  return { trips, km, min, source: M.source, start };
}

function centroidStart(stops: LatLng[]): LatLng {
  // sem ponto de partida: começa pela entrega mais a oeste/norte (borda), evita cruzar a cidade
  const c = { lat: stops.reduce((a, s) => a + s.lat, 0) / stops.length, lng: stops.reduce((a, s) => a + s.lng, 0) / stops.length };
  let far = stops[0], fd = -1;
  for (const s of stops) { const d = haversine(c, s); if (d > fd) { fd = d; far = s; } }
  return { lat: far.lat, lng: far.lng };
}

// divide em viagens pela capacidade do carro, varrendo por ângulo à volta da base
export function splitTrips(stops: Stop[], base: LatLng, capacity: number): Stop[][] {
  const total = stops.reduce((a, s) => a + (s.packages || 1), 0);
  if (total <= capacity) return [stops];
  const sorted = [...stops].sort((a, b) =>
    Math.atan2(a.lat - base.lat, a.lng - base.lng) - Math.atan2(b.lat - base.lat, b.lng - base.lng));
  const out: Stop[][] = [];
  let cur: Stop[] = [], load = 0;
  for (const s of sorted) {
    const p = s.packages || 1;
    if (load + p > capacity && cur.length) { out.push(cur); cur = []; load = 0; }
    cur.push(s); load += p;
  }
  if (cur.length) out.push(cur);
  return out;
}

export function navLinks(p: LatLng, label?: string) {
  return {
    google: `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}&travelmode=driving`,
    waze: `https://waze.com/ul?ll=${p.lat},${p.lng}&navigate=yes`,
    label,
  };
}
