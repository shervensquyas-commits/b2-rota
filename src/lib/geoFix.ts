// Corrige pontos antigos (de antes da validação): havia entregas atiradas para
// fora das ruas certas (ex.: aeroporto). Revalida as pendentes em segundo plano.
import { patch, type Delivery } from './db';
import { geocodeParts, insideCity } from './geo';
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
