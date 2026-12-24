import type { LatLng, Place } from './db';
import { TL_BBOX, TRES_LAGOAS } from './cars';
import { db, getSession, mine } from './db';
import { contextVerdict, canonicalNumber, sameNumber, pinAddressKey, pinContext, matchingContext, confidentType, exactProviderAddress } from './geoSafety';
import { approxArea, decide, loadCasas, sure } from './casas';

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
  street: string; number: string; district: string; city: string; cep: string; sub: string; precision?: GeoPrecision;
}

export async function searchAddress(q: string, near: LatLng = TRES_LAGOAS): Promise<AddrHit[]> {
  if (!q.trim()) return [];
  // 1º pelo nosso servidor (Geoapify): funciona mesmo onde o Photon está bloqueado ou em baixo
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 8000);
    const r = await fetch('/api/gmaps', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'search', q }), signal: ctl.signal });
    clearTimeout(t);
    if (r.ok) { const j = await r.json(); if (Array.isArray(j.hits) && j.hits.length) return j.hits; }
  } catch { /* tenta o Photon */ }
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
    const precision: GeoPrecision = street && number && (confidentType(p.type) || p.osm_key === 'building') && p.osm_key !== 'amenity' ? 'num' : p.type === 'street' ? 'rua' : 'cep';
    return { lat, lng, label: title || sub, street, number, district, city, cep: p.postcode || '', sub, precision };
  });
}

// ---- geocodificação de moradas (com validação) --------------------------
// Problema real: quando a rua não era encontrada, as buscas “soltas” devolviam
// qualquer coisa com “Três Lagoas” no nome (ex.: o aeroporto). Agora só aceitamos
// um resultado se estiver dentro da cidade E se o nome da rua bater com o pedido.
export type GeoPrecision = 'num' | 'interp' | 'rua' | 'cep' | 'manual';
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
const BAD_CLASS = new Set(['aeroway', 'boundary', 'railway', 'waterway', 'natural', 'landuse', 'military', 'amenity', 'tourism', 'historic', 'leisure']);

// o Nominatim pede no máximo 1 pedido por segundo: fila única para o app inteiro
let nomQueue: Promise<unknown> = Promise.resolve();
let nomLast = 0;
function nomSlot<T>(fn: () => Promise<T>): Promise<T> {
  const run = nomQueue.then(async () => {
    const wait = nomLast + 1100 - Date.now();
    if (wait > 0) await new Promise(r => setTimeout(r, wait));
    nomLast = Date.now();
    return fn();
  });
  nomQueue = run.catch(() => {});
  return run;
}

async function nominatim(params: Record<string, string>) {
  return nomSlot(() => nominatimRaw(params));
}
async function nominatimRaw(params: Record<string, string>) {
  const [w, s, e, n] = TL_BBOX;
  const qs = new URLSearchParams({ format: 'jsonv2', limit: '8', countrycodes: 'br', addressdetails: '1', viewbox: `${w},${n},${e},${s}`, bounded: '1', ...params });
  const j = await getJSON('https://nominatim.openstreetmap.org/search?' + qs.toString());
  return Array.isArray(j) ? j : [];
}

function pickNominatim(list: any[], street: string, number: string, context: {city?:string;district?:string;cep?:string} = {}): GeoHit | null {
  let best: { h: GeoHit; score: number } | null = null;
  for (const r of list) {
    const pt = { lat: +r.lat, lng: +r.lon };
    if (!insideCity(pt) || BAD_CLASS.has(r.category || r.class)) continue;
    const a = r.address || {};
    const road = a.road || a.pedestrian || a.footway || (((r.category || r.class) === 'highway') ? r.name : '') || '';
    const m = streetMatch(street, road);
    if (m < 0.6) continue;
    if (number && a.house_number && !sameNumber(a.house_number, number)) continue;
    if (contextVerdict(context, a.city || a.town || a.municipality, a.suburb || a.neighbourhood || a.quarter, a.postcode) === 'outro') continue;
    const exact = exactProviderAddress((r.category||r.class)==='building'?'building':r.type,a.house_number,number,sameStreet(street,road)&&!!road,a.city||a.town||a.municipality,a.suburb||a.neighbourhood||a.quarter,a.postcode,context);
    const score = m + (exact ? 1 : 0);
    if (!best || score > best.score) best = { h: { ...pt, precision: exact ? 'num' : 'rua' }, score };
  }
  return best?.h || null;
}
const onlyNum = (t: string) => (t || '').replace(/\D/g, '');

async function photonValidated(street: string, number: string, context: {city?:string;district?:string;cep?:string} = {}): Promise<GeoHit | null> {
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
    if (number && p.housenumber && !sameNumber(p.housenumber, number)) continue;
    if (contextVerdict(context, p.city || p.county, p.district || p.locality || p.suburb, p.postcode) === 'outro') continue;
    const exact = exactProviderAddress(p.osm_key==='building'?'building':p.type,p.housenumber,number,sameStreet(street,road)&&!!road,p.city||p.county,p.district||p.locality||p.suburb,p.postcode,context);
    const score = m + (exact ? 1 : 0);
    if (!best || score > best.score) best = { h: { ...pt, precision: exact ? 'num' : 'rua' }, score };
  }
  return best?.h || null;
}

// ---- posição pelo número da casa ------------------------------------------
// No Brasil a numeração é, em regra, a distância em metros desde o início da rua.
// Quando o mapa só conhece a rua (sem o número), puxamos o traçado da rua (OpenStreetMap)
// e colocamos o ponto a "número" metros do começo, em vez de no meio da rua.
interface StreetLine { pts: LatLng[]; cum: number[]; len: number }
const toXY = (p: LatLng) => ({ x: (p.lng - TRES_LAGOAS.lng) * 111320 * Math.cos(TRES_LAGOAS.lat * Math.PI / 180), y: (p.lat - TRES_LAGOAS.lat) * 110540 });

async function streetLine(street: string): Promise<StreetLine | null> {
  const key = 'street3:' + fold(street);
  const c = await db.meta.get(key);
  if (c && (c.value || Date.now() - ((c as any).at || 0) < 24 * 3600e3)) return c.value;
  const core = coreTokens(street).sort((a, b) => b.length - a.length)[0];
  if (!core) return null;
  const [w, s, e, n] = TL_BBOX;
  const q = `[out:json][timeout:20];way["highway"]["name"~"${core.replace(/[^a-z0-9]/g, '.')}",i](${s},${w},${n},${e});out geom;`;
  let line: StreetLine | null = null;
  try {
    const r = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: AbortSignal.timeout ? AbortSignal.timeout(15000) : undefined });
    if (!r.ok) throw new Error('overpass ' + r.status);
    const j = await r.json();
    const ways = (j.elements || []).filter((el: any) => el.geometry && streetMatch(street, el.tags?.name || '') >= 0.6);
    const pts: LatLng[] = ways.flatMap((el: any) => el.geometry.map((g: any) => ({ lat: g.lat, lng: g.lon })));
    if (pts.length >= 2) {
      // eixo principal da rua; ordena os pontos ao longo dele (junta troços e pistas duplas)
      const xy = pts.map(toXY);
      const mx = xy.reduce((a, p) => a + p.x, 0) / xy.length, my = xy.reduce((a, p) => a + p.y, 0) / xy.length;
      let sxx = 0, syy = 0, sxy = 0; for (const p of xy) { sxx += (p.x - mx) ** 2; syy += (p.y - my) ** 2; sxy += (p.x - mx) * (p.y - my); }
      const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy); const ux = Math.cos(ang), uy = Math.sin(ang);
      const order = pts.map((p, i) => ({ p, t: (xy[i].x - mx) * ux + (xy[i].y - my) * uy })).sort((a, b) => a.t - b.t);
      const kept: LatLng[] = []; let lastT = -Infinity;
      for (const o of order) if (o.t - lastT >= 12) { kept.push(o.p); lastT = o.t; }
      const cum = [0]; for (let i = 1; i < kept.length; i++) cum.push(cum[i - 1] + haversine(kept[i - 1], kept[i]) * 1000);
      // só confiamos em ruas "retas" e contínuas: curvas fortes, buracos grandes ou duas ruas com o mesmo nome
      // em bairros diferentes dariam pontos muito longe do sítio certo
      const perp = Math.max(...xy.map(p => Math.abs((p.x - mx) * -uy + (p.y - my) * ux)));
      const gap = Math.max(0, ...cum.slice(1).map((c, i) => c - cum[i]));
      const len = cum[cum.length - 1];
      if (kept.length >= 2 && perp < 220 && gap < 350 && len < 7000) line = { pts: kept, cum, len };
    }
  } catch { await db.meta.put({ key, value: null, at: Date.now() } as any); return null; }
  await db.meta.put({ key, value: line, at: Date.now() } as any);
  return line;
}
function along(line: StreetLine, d: number): LatLng {
  const x = Math.max(0, Math.min(line.len, d));
  let i = line.cum.findIndex(c => c >= x); if (i <= 0) return line.pts[0];
  const f = (x - line.cum[i - 1]) / Math.max(1e-6, line.cum[i] - line.cum[i - 1]);
  return { lat: line.pts[i - 1].lat + (line.pts[i].lat - line.pts[i - 1].lat) * f, lng: line.pts[i - 1].lng + (line.pts[i].lng - line.pts[i - 1].lng) * f };
}
/** Posição de um número pela numeração de outras casas da mesma rua (com número exato).
 *  Duas ou mais âncoras: interpola/extrapola em linha; uma só: usa-a se o número for perto. */
export function estimateFromAnchors(num: number, anchors: { n: number; p: LatLng }[]): LatLng | null {
  const a = anchors.filter(x => x.n > 0 && Number.isFinite(x.p?.lat) && Number.isFinite(x.p?.lng));
  if (!num || !a.length) return null;
  const uniq = [...new Map(a.map(x => [x.n, x])).values()].sort((x, y) => Math.abs(x.n - num) - Math.abs(y.n - num));
  const near = uniq[0];
  if (uniq.length === 1) return Math.abs(near.n - num) <= 600 ? { ...near.p } : null;
  // as duas âncoras mais próximas em número, mas suficientemente afastadas entre si
  const other = uniq.slice(1).find(x => Math.abs(x.n - near.n) >= 40) || uniq[1];
  if (Math.abs(other.n - near.n) < 1) return { ...near.p };
  const t = (num - near.n) / (other.n - near.n);
  // extrapolar demasiado é arriscado: limita a ±600 números além da âncora mais perto
  const lo = Math.min(near.n, other.n) - 600, hi = Math.max(near.n, other.n) + 600;
  if (num < lo || num > hi) return null;
  const pos = { lat: near.p.lat + (other.p.lat - near.p.lat) * t, lng: near.p.lng + (other.p.lng - near.p.lng) * t };
  // linha absurda (âncoras em sítios incoerentes): não confia
  if (haversine(pos, near.p) > Math.max(1.2, haversine(near.p, other.p) * 2)) return null;
  return insideCity(pos) ? pos : null;
}
/** Mesma rua? (nomes normalizados) */
export function sameStreet(a: string, b: string) { return streetMatch(a, b) >= 0.85 && streetMatch(b, a) >= 0.85; }

/** Âncoras: moradas da mesma rua com número exato já conhecido (melhoram o sentido e a escala). */
async function anchorsFor(street: string, context: {district?:string;city?:string;cep?:string}): Promise<{ n: number; p: LatLng }[]> {
  const rows = await db.meta.where('key').startsWith('geo10:' + fold(street).toLowerCase() + '|').toArray().catch(() => [] as any[]);
  return rows.filter((r: any) => r.value?.precision === 'num' && r.key.split('|').slice(2).join('|')===pinContext(context)).map((r: any) => ({ n: +r.key.split('|')[1], p: r.value })).filter((a: any) => a.n > 0);
}
async function interpolate(street: string, number: string, context: {district?:string;city?:string;cep?:string}): Promise<GeoHit | null> {
  const num = +number; if (!num) return null;
  const line = await streetLine(street); if (!line || line.len < 80) return null;
  // sentido da numeração: pelas âncoras; senão começa na ponta mais perto do centro
  const anchors = await anchorsFor(street,context);
  const proj = (p: LatLng) => { let best = 0, bd = Infinity; for (let i = 0; i < line.pts.length; i++) { const d = haversine(p, line.pts[i]); if (d < bd) { bd = d; best = line.cum[i]; } } return best; };
  let fwd = haversine(line.pts[0], TRES_LAGOAS) <= haversine(line.pts[line.pts.length - 1], TRES_LAGOAS);
  let scale = 1, offset = 0;
  if (anchors.length >= 1) {
    const errF = anchors.reduce((a, x) => a + Math.abs(proj(x.p) - x.n), 0), errB = anchors.reduce((a, x) => a + Math.abs(line.len - proj(x.p) - x.n), 0);
    fwd = errF <= errB;
    if (anchors.length >= 2) { // ajusta escala/origem com duas âncoras afastadas
      const s2 = [...anchors].sort((a, b) => a.n - b.n); const a = s2[0], b = s2[s2.length - 1];
      const ta = fwd ? proj(a.p) : line.len - proj(a.p), tb = fwd ? proj(b.p) : line.len - proj(b.p);
      if (b.n - a.n > 100 && tb - ta > 50) { scale = (tb - ta) / (b.n - a.n); offset = ta - a.n * scale; }
    }
  }
  const d = num * scale + offset;
  if (d > line.len * 1.25 + 200) return null; // número não cabe nesta rua: não arrisca
  const pos = along(line, fwd ? d : line.len - d);
  return insideCity(pos) ? { ...pos, precision: 'interp' } : null;
}

let googleOff = false;
async function googleGeocode(address: string, context:{city?:string;district?:string;cep?:string}): Promise<GeoHit | null> {
  if (googleOff || !navigator.onLine) return null;
  try {
    const r = await fetch('/api/gmaps', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'geocode', address }), signal: AbortSignal.timeout ? AbortSignal.timeout(15000) : undefined });
    if (r.status === 501) { googleOff = true; return null; }
    if (!r.ok) return null;
    const j = await r.json();
    if (!j.hit || !insideCity(j.hit)) return null;
    // confere que o Google achou a MESMA rua e o MESMO número (não uma rua parecida)
    const [streetQ, numQ] = address.split(',').map(x => x.trim());
    if (!j.hit.route || (!sameStreet(streetQ, j.hit.route) && streetMatch(streetQ, j.hit.route) < 0.6)) return null;
    if (j.hit.number && !sameNumber(j.hit.number,numQ)) return null;
    const verdict = contextVerdict(context, j.hit.city, j.hit.district, j.hit.cep); if (verdict === 'outro') return null;
    const precision: GeoPrecision = j.hit.precision === 'num' && sameNumber(j.hit.number,numQ) && verdict === 'certo' ? 'num' : (j.hit.precision === 'num' && sameNumber(j.hit.number,numQ)) || j.hit.precision === 'interp' ? 'interp' : 'rua';
    return { lat: j.hit.lat, lng: j.hit.lng, precision };
  } catch { return null; }
}
/** Tempo do Google para uma viagem (para comparar com a previsão do app). null se não houver chave. */
export async function googleRouteTime(points: LatLng[]): Promise<{ min: number; km: number; via?: string } | null> {
  if (googleOff || !navigator.onLine || points.length < 2) return null;
  let min = 0, km = 0, via = 'Google';
  for (let i = 0; i < points.length - 1; i += 26) {
    const chunk = points.slice(i, i + 27);
    try {
      const r = await fetch('/api/gmaps', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'route', points: chunk }) });
      if (r.status === 501) { googleOff = true; return null; }
      if (!r.ok) return null;
      const j = await r.json(); min += j.min; km += j.km; if (j.via === 'geoapify') via = 'Geoapify';
    } catch { return null; }
  }
  return { min, km, via };
}

async function manualPoint(p: {street:string;number:string;district?:string;city?:string;cep?:string;complement?:string}): Promise<GeoHit | null> {
  const k = pinAddressKey({...p,street:normStreet(p.street)}); const team=getSession()?.teamId; if (!p.street.trim() || !canonicalNumber(p.number) || !team || (!p.district?.trim() && !p.cep?.trim())) return null;
  const recs = await db.recs.where('kind').equals('delivery').toArray().catch(() => [] as any[]);
  const m = (recs as any[]).filter(d => d.team_id===team && mine(d) && d.geo === 'manual' && d.lat != null && d.lng != null && insideCity(d) && !d.deleted && pinAddressKey({...d,street:normStreet(d.street)}) === k).sort((x, y) => String(y.updated_at).localeCompare(String(x.updated_at)))[0];
  return m ? { lat: m.lat, lng: m.lng, precision: 'manual' } : null;
}

export async function geocodeParts(p: { street: string; number: string; district?: string; city?: string; cep?: string; complement?:string }): Promise<GeoHit | null> {
  const street = normStreet(p.street);
  const number = canonicalNumber(p.number);
  const numeric = onlyNum(number);
  const key = 'geo10:' + fold(street).toLowerCase() + '|' + number + '|' + pinContext(p);
  const legacyKey = 'geo8:' + fold(street).toLowerCase() + '|' + numeric + '|' + onlyNum(p.cep || '');
  if (p.city && !matchingContext('Três Lagoas',p.city)) return null;
  // ponto que alguém da equipe já acertou à mão nesta mesma morada: vale mais do que qualquer mapa
  if (number) { const known = await manualPoint({...p,street,number}); if (known) return known; }
  const casas = await loadCasas();
  const addr = { street, number, district: p.district, cep: p.cep };
  const cands = casas && number ? casas.find(addr) : [];
  const easy = sure(cands); if (easy && number===numeric) return easy; // o cadastro do IBGE resolve sozinho (até sem internet)
  const cached = await db.meta.get(key);
  if (cached) {
    if (cached.value && insideCity(cached.value)) return cached.value;
    if (cached.value === null && Date.now() - (cached as any).at < 6 * 3600e3) { const z = await approxArea(casas, addr); return z && insideCity(z) ? { lat: z.lat, lng: z.lng, precision: 'cep' } : null; } // falhou há pouco: não insiste nos mapas
  }
  // ponto que este aparelho já conhecia (chave antiga: rua, número e CEP). Com CEP completo continua a valer; sem CEP serve enquanto não há melhor
  const old = cached ? undefined : (await db.meta.get(legacyKey))?.value as GeoHit | undefined, oldOk = !!old && insideCity(old) && number === numeric;
  if (oldOk && onlyNum(p.cep || '').length === 8 && !/^79600000$/.test(onlyNum(p.cep || ''))) return { lat: old!.lat, lng: old!.lng, precision: old!.precision };
  const city = p.city && !/tr[eê]s lagoas/i.test(p.city) ? p.city : 'Três Lagoas';
  const variants = Array.from(new Set([street, street.replace(/\b[A-Z]\.\s?/g, '').replace(/\s+/g, ' ').trim()])).filter(Boolean);
  let hit: GeoHit | null = null;
  let online = false;
  try {
    // 0) Google (se a chave estiver configurada na Vercel): o melhor para números de casa no Brasil
    if (number) { const g = await googleGeocode(`${street}, ${number}, ${city} - MS`,p); if (g) { online = true; if (g.precision === 'num') hit = g; } }
    // 1) Nominatim estruturado (com número); 2) texto livre só se não achou a rua
    for (const v of variants) {
      if (hit) break;
      const list = await nominatim(number ? { street: `${number} ${v}`, city, state: 'Mato Grosso do Sul' } : { street: v, city, state: 'Mato Grosso do Sul' }); online = true;
      hit = pickNominatim(list, v, number, p);
    }
    if (!hit) { const list = await nominatim({ q: `${variants[variants.length - 1]}, ${city}` }); online = true; hit = pickNominatim(list, street, number, p); }
    // 3) Photon costuma ter mais números de casa
    if ((!hit || hit.precision !== 'num') && street) { const ph = await photonValidated(street, number, p).catch(() => null); online = true; if (ph && (!hit || ph.precision === 'num')) hit = ph; }
    // 4) só a rua: põe o ponto pelo número (metros desde o início da rua)
    if (hit && hit.precision === 'rua' && number) { const est = estimateFromAnchors(+number, await anchorsFor(street,p)); if (est) hit = { ...est, precision: 'interp' }; }
    if (hit && hit.precision === 'rua' && number) { const ip = await interpolate(street, number, p).catch(() => null); if (ip && haversine(ip, hit) < 2.5) hit = ip; }
    if (!hit && p.cep && onlyNum(p.cep).length === 8 && !/^79600000$/.test(onlyNum(p.cep))) {
      const list = await nominatim({ postalcode: onlyNum(p.cep) }); online = true;
      const r = list.find((x: any) => insideCity({ lat: +x.lat, lng: +x.lon }));
      if (r) hit = { lat: +r.lat, lng: +r.lon, precision: 'cep' };
    }
  } catch { /* sem rede ou serviço fora: tenta de novo mais tarde */ }
  // confere com o cadastro de casas: rejeita "número exato" que caiu longe do resto da rua
  if (casas && number) {
    const r = decide(casas, addr, hit && hit.precision === 'num' ? hit : null, cands);
    if (r.pick && number===numeric) hit = r.pick; else if (hit && casas.check(addr, hit) === false) hit = { ...hit, precision: 'rua' };
  }
  if (!hit && oldOk) return { lat: old!.lat, lng: old!.lng, precision: old!.precision === 'cep' ? 'cep' : 'rua' };
  if (!hit) { const z = await approxArea(casas, addr); if (z && insideCity(z)) return { lat: z.lat, lng: z.lng, precision: 'cep' }; } // não guarda: pode melhorar depois
  if (hit) await db.meta.put({ key, value: hit, at: Date.now() } as any);
  else if (online) await db.meta.put({ key, value: null, at: Date.now() } as any);
  return hit;
}

/** Chave para juntar moradas iguais (mesma rua e número). */
export function addrKey(d: { street: string; number: string }) { return fold(normStreet(d.street)).toLowerCase().replace(/[^a-z0-9]/g, '') + '|' + onlyNum(d.number); }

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
    const min = j.durations.map((r: number[]) => r.map(v => (v ?? 0) / 60)); // o trânsito real é aprendido (driveFactor)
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

// Ordem das paradas: várias construções + busca local (2-opt e or-opt) + "pontapés" (ILS),
// e fica a melhor. Índice 0 é o ponto de partida (fixo).
export function solveOrder(m: number[][], closed: boolean, budgetMs = 900): number[] {
  const n = m.length;
  if (n <= 2) return Array.from({ length: n }, (_, i) => i);
  const cost = (p: number[]) => {
    let c = 0; for (let i = 0; i < p.length - 1; i++) c += m[p[i]][p[i + 1]];
    if (closed) c += m[p[p.length - 1]][p[0]];
    return c;
  };
  // construção 1: vizinho mais próximo
  const nn = (): number[] => {
    const seen = new Array(n).fill(false); const p = [0]; seen[0] = true;
    for (let k = 1; k < n; k++) { const last = p[p.length - 1]; let b = -1, bd = Infinity; for (let j = 1; j < n; j++) if (!seen[j] && m[last][j] < bd) { bd = m[last][j]; b = j; } p.push(b); seen[b] = true; }
    return p;
  };
  // construção 2: inserção mais barata
  const cheapest = (): number[] => {
    const p = [0]; const left = new Set<number>(); for (let j = 1; j < n; j++) left.add(j);
    while (left.size) {
      let bj = -1, bpos = 1, bd = Infinity;
      for (const j of left) for (let pos = 1; pos <= p.length; pos++) {
        const a = p[pos - 1], b = pos < p.length ? p[pos] : (closed ? p[0] : -1);
        const d = m[a][j] + (b >= 0 ? m[j][b] - m[a][b] : 0);
        if (d < bd) { bd = d; bj = j; bpos = pos; }
      }
      p.splice(bpos, 0, bj); left.delete(bj);
    }
    return p;
  };
  const local = (path: number[]): [number[], number] => {
    let best = cost(path), improved = true, guard = 0;
    while (improved && guard++ < 200) {
      improved = false;
      // 2-opt
      for (let i = 1; i < n - 1 && !improved; i++) for (let k = i + 1; k < n; k++) {
        const cand = path.slice(0, i).concat(path.slice(i, k + 1).reverse(), path.slice(k + 1));
        const c = cost(cand); if (c < best - 1e-9) { path = cand; best = c; improved = true; break; }
      }
      if (improved) continue;
      // or-opt: muda blocos de 1 a 3 paradas de sítio (também invertidos)
      outer: for (let len = 1; len <= 3; len++) for (let i = 1; i + len <= n; i++) {
        const seg = path.slice(i, i + len), restP = path.slice(0, i).concat(path.slice(i + len));
        for (let j = 1; j <= restP.length; j++) {
          if (j === i) continue;
          for (const s2 of len > 1 ? [seg, [...seg].reverse()] : [seg]) {
            const cand = restP.slice(0, j).concat(s2, restP.slice(j)); const c = cost(cand);
            if (c < best - 1e-9) { path = cand; best = c; improved = true; break outer; }
          }
        }
      }
    }
    return [path, best];
  };
  // semente fixa: o mesmo pedido dá sempre a mesma rota
  let seed = 12345; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  let [bestP, bestC] = local(nn());
  const [cp, cc] = local(cheapest()); if (cc < bestC) { bestP = cp; bestC = cc; }
  // ILS: "pontapé" duplo (double-bridge) e volta a otimizar, até acabar o tempo
  const t0 = Date.now();
  let cur = bestP, curC = bestC;
  while (n > 7 && Date.now() - t0 < budgetMs) {
    const a = 1 + Math.floor(rnd() * (n - 3)), b = a + 1 + Math.floor(rnd() * (n - a - 2)), c = b + 1 + Math.floor(rnd() * Math.max(1, n - b - 1));
    const kicked = cur.slice(0, a).concat(cur.slice(b, c), cur.slice(a, b), cur.slice(c));
    const [p2, c2] = local(kicked);
    if (c2 < curC - 1e-9) { cur = p2; curC = c2; }
    if (c2 < bestC - 1e-9) { bestP = p2; bestC = c2; }
  }
  return bestP;
}
export interface Stop extends LatLng { id: string; packages: number }
export interface TripPlan { stops: string[]; km: number; driveMin: number; stopMin: number; legsKm: number[]; legsMin: number[]; backMin: number }
export interface RoutePlan { trips: TripPlan[]; km: number; min: number; source: 'osrm' | 'estimativa'; start: LatLng; gain?: { cur: number; best: number } }

export async function planRoutes(
  stops: Stop[],
  opt: { base: LatLng | null; returnToBase: boolean; capacity: number; detour: number; speedKmh: number; stopMin: number; online?: boolean; driveFactor?: number; freeStart?: boolean; end?: LatLng | null; current?: string[] },
): Promise<RoutePlan> {
  if (!opt.base) opt = { ...opt, freeStart: true };
  const start: LatLng = opt.base ?? (stops.length ? centroidStart(stops) : TRES_LAGOAS);
  // viagens só fazem sentido com base (voltar para recarregar); sem base é uma rota só, aberta
  const groups = opt.base ? splitTrips(stops, start, Math.max(1, opt.capacity)) : [stops];
  // fim fixo (voltar a casa) mesmo quando a rota começa noutro sítio, a meio do dia
  const end = opt.end && !opt.freeStart && !(opt.base && haversine(opt.end, opt.base) < 0.02) ? opt.end : null;
  const allPts = end ? [start, ...stops, end] : [start, ...stops];
  const E = end ? stops.length + 1 : 0;
  let M: Matrix | null = opt.online === false ? null : await osrmMatrix(allPts);
  if (!M) M = estimateMatrix(allPts, opt.detour, opt.speedKmh);
  const f = opt.driveFactor || 1; // aprendido: trânsito real face ao mapa
  if (f !== 1) M = { ...M, min: M.min.map(r => r.map(v => v * f)) };
  const idx = new Map(stops.map((s, i) => [s.id, i + 1]));
  const trips: TripPlan[] = [];
  let km = 0, min = 0; let gain: RoutePlan['gain'];
  groups.forEach((g, gi) => {
    const ids = [0, ...g.map(s => idx.get(s.id)!)];
    // o que importa é o tempo; os km só desempatam. Sem ponto de partida, o início é livre (custo 0)
    const sub = ids.map((a, ia) => ids.map((b, ib) => (opt.freeStart && (ia === 0 || ib === 0)) ? 0 : M!.min[a][ib === 0 ? E : b] + M!.km[a][ib === 0 ? E : b] * 0.15));
    const closed = !!opt.base && (opt.returnToBase || !!end || gi < groups.length - 1);
    const order = solveOrder(sub, closed);
    if (opt.current && groups.length === 1 && opt.current.length === g.length) { // vale a pena mudar a ordem que já tem?
      const cost = (o: number[]) => { let c = 0; for (let i = 0; i < o.length - 1; i++) c += sub[o[i]][o[i + 1]]; return closed ? c + sub[o[o.length - 1]][0] : c; };
      gain = { cur: cost([0, ...opt.current.map(id => g.findIndex(x => x.id === id) + 1)]), best: cost(order) };
    }
    const seq = order.map(o => ids[o]);
    const legsKm: number[] = [], legsMin: number[] = [];
    let tk = 0, tm = 0, backMin = 0;
    for (let i = 0; i < seq.length - 1; i++) {
      const free = opt.freeStart && i === 0; // começa já na primeira entrega
      const lk = free ? 0 : M!.km[seq[i]][seq[i + 1]], lm = free ? 0 : M!.min[seq[i]][seq[i + 1]];
      legsKm.push(lk); legsMin.push(lm); tk += lk; tm += lm;
    }
    if (closed && seq.length > 1) { tk += M!.km[seq[seq.length - 1]][E]; backMin = M!.min[seq[seq.length - 1]][E]; tm += backMin; }
    const stopMin = g.length * opt.stopMin;
    trips.push({ stops: seq.slice(1).map(i => stops[i - 1].id), km: tk, driveMin: tm, stopMin, legsKm, legsMin, backMin });
    km += tk; min += tm + stopMin;
  });
  return { trips, km, min, source: M.source, start, gain };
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

/** Links para Google Maps / Waze. Com morada (rua + número), mandamos o TEXTO da morada:
 * o Google acha o número certo melhor do que um ponto aproximado. Ponto marcado à mão vai por coordenadas. */
export function navLinks(p: LatLng, label?: string, addr?: { street?: string; number?: string; district?: string; city?: string; geo?: string }) {
  const useText = addr?.street && addr.number && addr.geo !== 'manual';
  const text = useText ? `${normStreet(addr!.street!)}, ${addr!.number}, ${addr!.city && !/^\s*$/.test(addr!.city) ? addr!.city : 'Três Lagoas'} - MS` : '';
  return {
    google: useText
      ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(text)}&travelmode=driving`
      : `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}&travelmode=driving`,
    waze: useText ? `https://waze.com/ul?q=${encodeURIComponent(text)}&navigate=yes` : `https://waze.com/ul?ll=${p.lat},${p.lng}&navigate=yes`,
    label,
  };
}
