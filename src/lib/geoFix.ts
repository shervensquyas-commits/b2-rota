// Localiza e corrige os pontos das entregas pendentes em segundo plano.
import { firme, patchDeliveryGeoIfCurrent, getSession, type Delivery } from './db';
import {keepsPrecision,samePinIdentity,type PinIdentity} from './geoSafety';
import { geocodeParts } from './geo';
import { loadCasas, reviewDay } from './casas';
import { distM } from './casasCore';
import { addDays, today } from './format';

/** Ponto corrigido e a versão do registo que essa correção gravou. */
export type FixedPoint = Pick<Delivery, 'geo' | 'updated_at'> & { lat: number; lng: number };
/** Confere os pontos das entregas pendentes de um dia (funciona sem internet). Devolve id → ponto novo. */
export async function reviewPoints(deliveries: Delivery[], date: string, session:PinIdentity|null=getSession()) {
  const out = new Map<string, FixedPoint>();
  if(!session||!samePinIdentity(getSession(),session))return out;
  const c = await loadCasas(); if (!c) return out;
  const day = deliveries.filter(d => d.date === date);
  const fixes = reviewDay(c, day);
  for (const d of day) {
    const f = fixes.get(d.id); if (!f || d.status !== 'pendente') continue;
    const v = { lat: +f.lat.toFixed(6), lng: +f.lng.toFixed(6), geo: f.precision as Delivery['geo'] };
    let updated_at = d.updated_at;
    if(await patchDeliveryGeoIfCurrent(d,v,session,r=>{updated_at=r.updated_at;})) out.set(d.id, { ...v, updated_at }); // mantém a ordem: o ecrã avisa que é preciso otimizar de novo
  }
  return out;
}

let running = false;
/** Ao abrir o app: confere hoje e os próximos dias, e tenta melhorar os que só têm a rua. */
export async function revalidateGeo(deliveries: Delivery[]) {
  const session=getSession();if (running||!session) return; running = true;
  try {
    const pend = deliveries.filter(d => d.status === 'pendente' && d.date >= addDays(today(), -1) && d.street);
    const done = new Set<string>();
    for (const date of new Set(pend.map(d => d.date))) for (const id of (await reviewPoints(deliveries, date, session)).keys()) done.add(id);
    for (const d of pend) {
      if (!navigator.onLine||!samePinIdentity(getSession(),session)) break;
      if (done.has(d.id) || d.lat == null || !(d.geo === 'rua' || d.geo === 'cep' || !d.geo)) continue;
      const g = await geocodeParts(d).catch(() => null);
      // nunca troca um ponto por outro menos preciso (ex.: rua → zona do CEP quando a busca falha)
      if (g && keepsPrecision(d.geo, g.precision) && (g.precision !== d.geo || distM(g, { lat: d.lat!, lng: d.lng! }) > 120)) await patchDeliveryGeoIfCurrent(d, { lat: g.lat, lng: g.lng, geo: g.precision },session);
    }
  } finally { running = false; }
}

// Localiza TODAS as entregas pendentes sem ponto (uma a uma, sem parar a meio).
let locating = false;
const tried = new Map<string, number>();
const offTried = new Set<string>(); // tentadas sem internet: voltam a tentar assim que houver rede
/** O endereço mudou: vale procurar outra vez já. */
export const procuraDeNovo = (ids: string[]) => ids.forEach(i => tried.delete(i));
export async function geocodeMissing(getDeliveries: () => Delivery[]) {
  const session=getSession();if (locating||!session) return;
  locating = true;
  if (navigator.onLine) { for (const id of offTried) tried.delete(id); offTried.clear(); }
  try {
    for (;;) {
      if(!samePinIdentity(getSession(),session))break;
      const now = Date.now();
      const next = getDeliveries().find(d => d.status === 'pendente' && d.lat == null && d.street && now - (tried.get(d.id) || 0) > 10 * 60e3);
      if (!next) break;
      tried.set(next.id, now); if (!navigator.onLine) offTried.add(next.id);
      const g = await firme(() => geocodeParts(next)).catch(() => null);
      if (g) {
        if(!await patchDeliveryGeoIfCurrent(next, { lat: g.lat, lng: g.lng, geo: g.precision },session).catch(()=>false))continue; // um endereço com problema não para os outros
        // esta pode ajudar as outras do mesmo bairro que ainda não têm ponto
        for (const d of getDeliveries()) if (d.id !== next.id && d.lat == null && d.district && d.district === next.district) tried.delete(d.id);
        await new Promise(r => setTimeout(r, 150));
      }
    }
  } finally { locating = false; }
}
