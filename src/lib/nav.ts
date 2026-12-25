// Navegação dentro do app: rota com instruções (OSRM), texto em português,
// voz, acompanhamento por GPS e simulação.
import type { LatLng } from './db';
import { haversine, osrm } from './geo';

export interface Step { text: string; type: string; modifier: string; name: string; dist: number; loc: [number, number]; spoken?: { far?: boolean; near?: boolean } }
export interface NavRoute { coords: [number, number][]; steps: Step[]; km: number; min: number; online: boolean; salva?: boolean; cum: number[] }

const DIR: Record<string, string> = {
  left: 'à esquerda', right: 'à direita', 'slight left': 'levemente à esquerda', 'slight right': 'levemente à direita',
  'sharp left': 'acentuadamente à esquerda', 'sharp right': 'acentuadamente à direita', straight: 'em frente', uturn: 'o retorno',
};
export function stepText(type: string, modifier: string, name: string, exit?: number) {
  const na = name ? ` na ${name}` : '';
  const em = name ? ` para a ${name}` : '';
  switch (type) {
    case 'depart': return `Siga${name ? ` pela ${name}` : ''}`;
    case 'arrive': return 'Chegou ao destino';
    case 'roundabout': case 'rotary': return `Na rotatória, pegue a ${exit || 1}ª saída${em}`;
    case 'exit roundabout': case 'exit rotary': return `Saia da rotatória${em}`;
    case 'merge': return `Entre${em}`;
    case 'fork': return `Na bifurcação, mantenha-se ${DIR[modifier] || ''}${na}`.trim();
    case 'end of road': return `No fim da rua, vire ${DIR[modifier] || ''}${na}`;
    case 'continue': case 'new name': return modifier === 'straight' || !modifier ? `Continue${name ? ` pela ${name}` : ' em frente'}` : `Mantenha-se ${DIR[modifier]}${na}`;
    default:
      if (modifier === 'uturn') return `Faça o retorno${na}`;
      if (modifier === 'straight') return `Siga em frente${na}`;
      return `Vire ${DIR[modifier] || ''}${na}`.trim();
  }
}

function cumulative(coords: [number, number][]) {
  const out = [0];
  for (let i = 1; i < coords.length; i++) out.push(out[i - 1] + haversine({ lat: coords[i - 1][1], lng: coords[i - 1][0] }, { lat: coords[i][1], lng: coords[i][0] }) * 1000);
  return out;
}

/** Curvas tiradas do desenho do caminho, para navegar sem internet (sem nome de rua). */
export function curvas(coords: [number, number][], cum: number[]): Step[] {
  const fim = cum[cum.length - 1], em = (a: number) => pointAt({ coords, cum } as NavRoute, a).p, S: Step[] = [{ type: 'depart', modifier: '', name: '', dist: 0, loc: coords[0], text: 'Siga pela rota salva' }];
  for (let i = 1; i < coords.length - 1; i++) {
    const a = cum[i]; if (a < 15 || fim - a < 15) continue; const q = { lng: coords[i][0], lat: coords[i][1] }, g = ((bearing(q, em(a + 18)) - bearing(em(a - 18), q) + 540) % 360) - 180, m = Math.abs(g); if (m < 38) continue;
    const u = S[S.length - 1], ua = (u as any).a ?? -99; if (a - ua < 28) { if (m > (u as any).m) S.pop(); else continue; }
    const mod = m > 155 ? 'uturn' : g > 0 ? 'right' : 'left'; S.push(Object.assign({ type: 'turn', modifier: mod, name: '', dist: 0, loc: coords[i], text: stepText('turn', mod, '') }, { a, m }));
  }
  S.push({ type: 'arrive', modifier: '', name: '', dist: 0, loc: coords[coords.length - 1], text: 'Chegou ao destino' }); return S;
}
/** Pedaço da rota do dia (já guardada no celular) entre onde está e a próxima parada. */
export function trechoSalvo(linha: [number, number][], from: LatLng, to: LatLng): NavRoute | null {
  if (linha.length < 2) return null; const cum = cumulative(linha), r = { coords: linha, cum } as NavRoute;
  // a linha pode passar várias vezes perto dos dois pontos: escolhe o par na ordem certa com menos caminho
  const perto = (p: LatLng, lim: number) => { const v: { a: number; off: number }[] = [], kx = Math.cos(p.lat * Math.PI / 180) * 111320; let u: { a: number; off: number } | null = null;
    for (let i = 0; i < linha.length - 1; i++) { const ax = (linha[i][0] - p.lng) * kx, ay = (linha[i][1] - p.lat) * 110540, dx = (linha[i + 1][0] - linha[i][0]) * kx, dy = (linha[i + 1][1] - linha[i][1]) * 110540, t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1))), off = Math.hypot(ax + t * dx, ay + t * dy), a = cum[i] + t * (cum[i + 1] - cum[i]); if (off > lim) { u = null; continue; } if (u && a - u.a < 120) { if (off < u.off) { u.a = a; u.off = off; } } else v.push(u = { a, off }); } return v; };
  let m: { a: number; b: number; n: number } | null = null; for (const x of perto(from, 250)) for (const y of perto(to, 90)) if (y.a > x.a) { const n = y.a - x.a + x.off * 4 + y.off * 3; if (!m || n < m.n) m = { a: x.a, b: y.a, n }; }
  if (!m || m.b - m.a > haversine(from, to) * 1000 * 3.5 + 900) return null;
  const pa = pointAt(r, m.a).p, pb = pointAt(r, m.b).p, coords: [number, number][] = [[pa.lng, pa.lat], ...linha.filter((_, i) => cum[i] > m!.a + 1 && cum[i] < m!.b - 1), [pb.lng, pb.lat]];
  if (coords.length < 2) return null; const c2 = cumulative(coords), km = c2[c2.length - 1] / 1000; if (!(km > 0)) return null;
  return { coords, cum: c2, km, min: km / 28 * 60, online: false, salva: true, steps: curvas(coords, c2) };
}

export async function navRoute(from: LatLng, to: LatLng, linhas: [number, number][][] = []): Promise<NavRoute> {
  if (navigator.onLine) {
    try {
      const j = await osrm(`route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson&steps=true`);
      if (j) {
        const route = j.routes[0];
        const steps: Step[] = route.legs[0].steps.map((s: any) => ({
          type: s.maneuver.type, modifier: s.maneuver.modifier || '', name: s.name || '', dist: s.distance,
          loc: s.maneuver.location, text: stepText(s.maneuver.type, s.maneuver.modifier || '', s.name || '', s.maneuver.exit),
        }));
        const coords = route.geometry.coordinates as [number, number][];
        return { coords, steps, km: route.distance / 1000, min: (route.duration / 60) * 1.15, online: true, cum: cumulative(coords) };
      }
    } catch { /* cai para a rota salva */ }
  }
  for (const l of linhas) { const t = trechoSalvo(l, from, to); if (t) return t; }
  const coords: [number, number][] = [[from.lng, from.lat], [to.lng, to.lat]];
  const d = haversine(from, to) * 1000;
  return { coords, steps: [{ type: 'depart', modifier: '', name: '', dist: d, loc: coords[0], text: `Siga para ${compass(bearing(from, to))} (sem internet: rota em linha reta)` }, { type: 'arrive', modifier: '', name: '', dist: 0, loc: coords[1], text: 'Chegou ao destino' }], km: d / 1000, min: (d / 1000 / 28) * 60, online: false, cum: cumulative(coords) };
}

export function bearing(a: LatLng, b: LatLng) {
  const toR = Math.PI / 180;
  const y = Math.sin((b.lng - a.lng) * toR) * Math.cos(b.lat * toR);
  const x = Math.cos(a.lat * toR) * Math.sin(b.lat * toR) - Math.sin(a.lat * toR) * Math.cos(b.lat * toR) * Math.cos((b.lng - a.lng) * toR);
  return (Math.atan2(y, x) / toR + 360) % 360;
}
export function compass(b: number) { return ['norte', 'nordeste', 'leste', 'sudeste', 'sul', 'sudoeste', 'oeste', 'noroeste'][Math.round(b / 45) % 8]; }

// projeta a posição na linha da rota: distância percorrida e afastamento (m)
// `antes`: onde estava na última leitura. Se a rota passa duas vezes no mesmo lugar, fica no trecho que faz sentido.
export interface Onde { along: number; t: number }
export function project(route: NavRoute, p: LatLng & { t?: number; rumo?: number | null }, antes?: Onde | null) {
  let best = { along: 0, off: Infinity, idx: 0 }, nota = Infinity;
  const dt = antes ? Math.max(1, ((p.t ?? antes.t) - antes.t) / 1000) : 0, de = antes ? antes.along - 45 : 0, ate = antes ? antes.along + 60 + dt * 28 : 0;
  const c = route.coords;
  const kx = Math.cos(p.lat * Math.PI / 180) * 111320, ky = 110540;
  for (let i = 0; i < c.length - 1; i++) {
    const ax = (c[i][0] - p.lng) * kx, ay = (c[i][1] - p.lat) * ky;
    const bx = (c[i + 1][0] - p.lng) * kx, by = (c[i + 1][1] - p.lat) * ky;
    const dx = bx - ax, dy = by - ay; const L2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L2));
    const px = ax + t * dx, py = ay + t * dy; const off = Math.hypot(px, py);
    const along = route.cum[i] + t * (route.cum[i + 1] - route.cum[i]), fora = !antes ? 0 : along < de ? de - along : along > ate ? along - ate : 0;
    // a mesma rua nos dois sentidos: vale o trecho que aponta para onde o carro anda
    const contra = p.rumo != null && L2 > 1 && Math.cos((p.rumo * Math.PI / 180) - Math.atan2(dx, dy)) < -.3 ? 25 : 0;
    const n = off + contra + Math.min(70, fora * .5) + (antes ? Math.abs(along - antes.along) * .002 : 0);
    if (n < nota) { nota = n; best = { off, idx: i, along }; }
  }
  return best;
}
// ponto e rumo a uma distância "along" (m) — para a simulação
export function pointAt(route: NavRoute, along: number): { p: LatLng; bearing: number } {
  const c = route.coords, cum = route.cum;
  const total = cum[cum.length - 1];
  const a = Math.max(0, Math.min(total, along));
  let i = 0; while (i < cum.length - 2 && cum[i + 1] < a) i++;
  const seg = cum[i + 1] - cum[i] || 1; const t = (a - cum[i]) / seg;
  const p = { lng: c[i][0] + (c[i + 1][0] - c[i][0]) * t, lat: c[i][1] + (c[i + 1][1] - c[i][1]) * t };
  return { p, bearing: bearing({ lat: c[i][1], lng: c[i][0] }, { lat: c[i + 1][1], lng: c[i + 1][0] }) };
}
// distância (m) ao longo da rota até cada manobra
export function stepAlong(route: NavRoute, s: Step) { return project(route, { lng: s.loc[0], lat: s.loc[1] }).along; }

let voiceOn = true;
export function setVoice(v: boolean) { voiceOn = v; if (!v) speechSynthesis?.cancel(); }
export function speak(text: string) {
  if (!voiceOn || !('speechSynthesis' in window)) return;
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'pt-BR'; u.rate = 1.02;
    const v = speechSynthesis.getVoices().find(x => /pt(-|_)BR/i.test(x.lang)) || speechSynthesis.getVoices().find(x => /^pt/i.test(x.lang));
    if (v) u.voice = v;
    speechSynthesis.cancel(); speechSynthesis.speak(u);
  } catch { /* sem voz */ }
}
export function fmtDist(m: number) { return m >= 1000 ? `${(m / 1000).toFixed(1).replace('.', ',')} km` : `${Math.max(10, Math.round(m / 10) * 10)} m`; }
