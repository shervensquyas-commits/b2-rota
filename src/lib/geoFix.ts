// Localiza e corrige os pontos das entregas pendentes em segundo plano.
import { patch, type Delivery } from './db';
import { geocodeParts } from './geo';
import { loadCasas, reviewDay } from './casas';
import { distM } from './casasCore';
import { addDays, today } from './format';

/** Confere os pontos das entregas pendentes de um dia (funciona sem internet). Devolve id → ponto novo. */
export async function reviewPoints(deliveries: Delivery[], date: string) {
  const c = await loadCasas(); if (!c) return new Map<string, { lat: number; lng: number; geo: Delivery['geo'] }>();
  const day = deliveries.filter(d => d.date === date);
  const fixes = reviewDay(c, day); const out = new Map<string, { lat: number; lng: number; geo: Delivery['geo'] }>();
  for (const d of day) {
    const f = fixes.get(d.id); if (!f || d.status !== 'pendente') continue;
    const v = { lat: +f.lat.toFixed(6), lng: +f.lng.toFixed(6), geo: f.precision as Delivery['geo'] };
    await patch<Delivery>(d.id, v); out.set(d.id, v); // mantém a ordem: o ecrã avisa que é preciso otimizar de novo
  }
  return out;
}

let running = false;
/** Ao abrir o app: confere hoje e os próximos dias, e tenta melhorar os que só têm a rua. */
export async function revalidateGeo(deliveries: Delivery[]) {
  if (running) return; running = true;
  try {
    const pend = deliveries.filter(d => d.status === 'pendente' && d.date >= addDays(today(), -1) && d.street);
    const done = new Set<string>();
    for (const date of new Set(pend.map(d => d.date))) for (const id of (await reviewPoints(deliveries, date)).keys()) done.add(id);
    for (const d of pend) {
      if (!navigator.onLine) break;
      if (done.has(d.id) || d.lat == null || !(d.geo === 'rua' || d.geo === 'cep' || !d.geo)) continue;
      const g = await geocodeParts(d).catch(() => null);
      if (g && (g.precision !== d.geo || distM(g, { lat: d.lat!, lng: d.lng! }) > 120)) await patch<Delivery>(d.id, { lat: g.lat, lng: g.lng, geo: g.precision });
    }
  } finally { running = false; }
}

// Localiza TODAS as entregas pendentes sem ponto (uma a uma, sem parar a meio).
let locating = false;
const tried = new Map<string, number>();
const offTried = new Set<string>(); // tentadas sem internet: voltam a tentar assim que houver rede
export async function geocodeMissing(getDeliveries: () => Delivery[]) {
  if (locating) return;
  locating = true;
  if (navigator.onLine) { for (const id of offTried) tried.delete(id); offTried.clear(); }
  try {
    for (;;) {
      const now = Date.now();
      const next = getDeliveries().find(d => d.status === 'pendente' && d.lat == null && d.street && now - (tried.get(d.id) || 0) > 10 * 60e3);
      if (!next) break;
      tried.set(next.id, now); if (!navigator.onLine) offTried.add(next.id);
      const g = await geocodeParts(next).catch(() => null);
      if (g) {
        await patch<Delivery>(next.id, { lat: g.lat, lng: g.lng, geo: g.precision });
        // esta pode ajudar as outras do mesmo bairro que ainda não têm ponto
        for (const d of getDeliveries()) if (d.id !== next.id && d.lat == null && d.district && d.district === next.district) tried.delete(d.id);
        await new Promise(r => setTimeout(r, 150));
      }
    }
  } finally { locating = false; }
}
