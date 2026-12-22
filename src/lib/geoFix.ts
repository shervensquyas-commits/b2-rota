// Corrige pontos antigos (de antes da validação): havia entregas atiradas para
// fora das ruas certas (ex.: aeroporto). Revalida as pendentes em segundo plano.
import { patch, type Delivery } from './db';
import { geocodeParts, insideCity, estimateFromAnchors, sameStreet, haversine } from './geo';
import { addDays, today } from './format';

let running = false;
export async function revalidateGeo(deliveries: Delivery[]) {
  if (running || !navigator.onLine) return;
  running = true;
  try {
    const from = addDays(today(), -3);
    const todo = deliveries.filter(d => d.status === 'pendente' && d.date >= from && d.lat != null && d.lng != null && (!d.geo || d.geo === 'rua' || d.geo === 'interp') && d.street);
    for (const d of todo) {
      if (!navigator.onLine) break;
      const out = !insideCity({ lat: d.lat!, lng: d.lng! });
      const g = await geocodeParts(d);
      if (g) { if (g.lat !== d.lat || g.lng !== d.lng || g.precision !== d.geo) await patch<Delivery>(d.id, { lat: g.lat, lng: g.lng, geo: g.precision, seq: undefined, trip: undefined }); }
      else if (d.geo === 'rua' || d.geo === 'interp') { /* mantém o ponto */ }
      else if (navigator.onLine) await patch<Delivery>(d.id, { lat: undefined, lng: undefined, seq: undefined, trip: undefined }); // não confirmado: melhor “sem mapa” do que ponto errado
      void out;
    }
  } finally { running = false; }
}

// Localiza em segundo plano TODAS as entregas pendentes sem ponto (uma a uma, sem parar a meio).
let locating = false;
const tried = new Map<string, number>();
export async function geocodeMissing(getDeliveries: () => Delivery[]) {
  if (locating || !navigator.onLine) return;
  locating = true;
  try {
    for (;;) {
      const now = Date.now();
      const next = getDeliveries().find(d => d.status === 'pendente' && d.lat == null && d.street && now - (tried.get(d.id) || 0) > 10 * 60e3);
      if (!next || !navigator.onLine) break;
      tried.set(next.id, now);
      const g = await geocodeParts(next).catch(() => null);
      if (g) await patch<Delivery>(next.id, { lat: g.lat, lng: g.lng, geo: g.precision, seq: undefined, trip: undefined });
    }
  } finally { locating = false; }
}

/** Paradas só com a rua (sem o número exato) podem cair longe, noutro troço da rua.
 *  Se outras entregas do mesmo dia estão na MESMA rua com número exato, usa a numeração
 *  delas para pôr a parada no sítio certo. Devolve as corrigidas (id → posição nova). */
export async function fixBySameStreet(deliveries: Delivery[], date?: string) {
  const day = deliveries.filter(d => (!date || d.date === date) && d.lat != null && d.lng != null && d.street);
  const anchorsAll = day.filter(d => (d.geo === 'num' || d.geo === 'manual') && +String(d.number || '').replace(/\D/g, '') > 0);
  const fixed = new Map<string, { lat: number; lng: number }>();
  for (const d of day) {
    if (d.status !== 'pendente' || !(d.geo === 'rua' || d.geo === 'cep' || d.geo === 'interp' || !d.geo)) continue;
    const num = +String(d.number || '').replace(/\D/g, ''); if (!num) continue;
    const anchors = anchorsAll.filter(a => a.id !== d.id && sameStreet(a.street, d.street)).map(a => ({ n: +String(a.number).replace(/\D/g, ''), p: { lat: a.lat!, lng: a.lng! } }));
    if (!anchors.length) continue;
    const est = estimateFromAnchors(num, anchors);
    if (!est) continue;
    if (haversine(est, { lat: d.lat!, lng: d.lng! }) < 0.35) continue; // já está perto
    await patch<Delivery>(d.id, { lat: est.lat, lng: est.lng, geo: 'interp', seq: undefined, trip: undefined });
    fixed.set(d.id, est);
  }
  return fixed;
}
