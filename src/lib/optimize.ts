import { db, getSession, patch, type Delivery, type LatLng, type Settings } from './db';
import { reviewPoints } from './geoFix';
import { addrKey, googleRouteTime, haversine, osrmRoute, planRoutes } from './geo';
import type { routeModel } from './learn';
import { autoTelemetry } from './report';
import { toast, type Data } from './store';
import { today } from './format';

// Cálculo da rota do dia, usado pela tela Rotas e pela reorganização automática.
export interface Cached { at: string; source: 'osrm' | 'estimativa'; trips: { ids: string[]; coords: [number, number][]; km: number; min: number }[]; sig: string; startAt?: string; start?: { lat: number; lng: number; label?: string } | null; model?: { stopMin: number; driveFactor: number; samples: number }; google?: { min: number; km: number; via?: string } | null; driveMin?: number }
export const routeKey = (date: string) => `route:${getSession()?.teamId}:${date}`;
const MK = (date: string) => 'b2-manual:' + date;
/** A pessoa mexeu na ordem à mão? Então a reorganização automática não toca nela. */
export const setManual = (date: string, on: boolean) => { try { on ? localStorage.setItem(MK(date), '1') : localStorage.removeItem(MK(date)); } catch { /* */ } };
export const isManual = (date: string) => { try { return localStorage.getItem(MK(date)) === '1'; } catch { return false; } };

/** Assinatura do que entrou na rota: se mudar, a rota está desatualizada. */
export const routeSig = (list: Delivery[], s: Settings, zone: unknown, start: unknown) => list.map(d => d.id + d.lat!.toFixed(5)).sort().join('|') + (s.base ? s.base.lat.toFixed(5) : '') + '#' + JSON.stringify(zone) + JSON.stringify(start);

interface Opt { all: Delivery[]; pending: Delivery[]; base: Delivery[]; date: string; s: Settings; model: ReturnType<typeof routeModel>; sp: (LatLng & { label?: string }) | null; sigOf: (list: Delivery[]) => string; onlyIfBetter?: boolean; plans?: Data['plans'] }
type Out = { plan: Awaited<ReturnType<typeof planRoutes>>; cached: Cached };
export async function runOptimize(o: Opt & { onlyIfBetter: true }): Promise<Out | null>;
export async function runOptimize(o: Opt): Promise<Out>;
export async function runOptimize(o: Opt): Promise<Out | null> {
  const { all, pending: pendingRaw, date, s, model, sp, sigOf, base } = o; const key = routeKey(date);
  // antes de ordenar, confere cada ponto com o cadastro de casas da cidade
  const moved = await reviewPoints(all, date).catch(() => new Map<string, { lat: number; lng: number; geo: Delivery['geo'] }>());
  const pending = pendingRaw.map(d => (moved.has(d.id) ? { ...d, ...moved.get(d.id)! } : d));
  if (moved.size) toast(moved.size === 1 ? '1 morada estava no sítio errado do mapa: corrigida.' : `${moved.size} moradas estavam no sítio errado do mapa: corrigidas.`, 'info');
  // mesma morada (ou a menos de ~15 m) = uma só parada, com todos os pacotes juntos
  const groups = new Map<string, Delivery[]>();
  for (const d of pending) {
    const k = addrKey(d).endsWith('|') ? `${d.lat!.toFixed(4)},${d.lng!.toFixed(4)}` : addrKey(d);
    const near = [...groups.entries()].find(([, g]) => haversine({ lat: g[0].lat!, lng: g[0].lng! }, { lat: d.lat!, lng: d.lng! }) < 0.015);
    const kk = groups.has(k) ? k : near ? near[0] : k;
    (groups.get(kk) || groups.set(kk, []).get(kk)!).push(d);
  }
  const members = new Map<string, Delivery[]>([...groups.values()].map(g => [g[0].id, g]));
  const plan = await planRoutes([...members.values()].map(g => ({ id: g[0].id, lat: g[0].lat!, lng: g[0].lng!, packages: g.reduce((a, d) => a + (d.packages || 1), 0) })), {
    base: sp, returnToBase: s.endAtBase && sp === s.base, capacity: s.tripCapacity, detour: s.detour, speedKmh: s.speedKmh, stopMin: model.stopMin, driveFactor: model.driveFactor, end: s.endAtBase ? s.base : null,
    current: o.onlyIfBetter ? [...members.keys()] : undefined,
  });
  // a meio do dia só muda a ordem se poupar tempo a sério (mudar por mudar só confunde)
  if (o.onlyIfBetter && !moved.size && plan.gain && plan.gain.cur - plan.gain.best < Math.max(1, plan.gain.cur * 0.04)) return null;
  let seq = 0, eta = 0;
  const trips: Cached['trips'] = [];
  for (let ti = 0; ti < plan.trips.length; ti++) {
    const t = plan.trips[ti];
    for (let k = 0; k < t.stops.length; k++) {
      const leg = t.legsMin[k] ?? 0;
      const g = members.get(t.stops[k]) || [];
      for (let gi = 0; gi < g.length; gi++) {
        const l = gi === 0 ? leg : 0;              // mesmo sítio: sem carro entre eles
        const st = gi === 0 ? model.stopMin : Math.min(model.stopMin, 1.5); // pacote extra na mesma porta
        eta += l + st;
        await patch<Delivery>(g[gi].id, { seq: seq++, trip: ti + 1, legMin: +l.toFixed(2), etaMin: +eta.toFixed(1), planStopMin: st });
      }
    }
    eta += t.backMin;
    const pts: LatLng[] = [...(sp ? [plan.start] : []), ...t.stops.map(id => { const d = pending.find(x => x.id === id)!; return { lat: d.lat!, lng: d.lng! }; })];
    const closed = s.endAtBase || ti < plan.trips.length - 1;
    if (closed && s.base) pts.push(s.base);
    const geo = await osrmRoute(pts);
    trips.push({ ids: t.stops.flatMap(id => (members.get(id) || []).map(d => d.id)), coords: geo?.coords || pts.map(p => [p.lng, p.lat]), km: geo?.km ?? t.km, min: (geo?.min ?? t.driveMin) + t.stopMin });
  }
  // compara com o Google (se houver chave): só o tempo de carro, sem as paradas
  let google: { min: number; km: number; via?: string } | null = null;
  try {
    let gm = 0, gk = 0, ok = true, via = 'Google';
    for (let ti = 0; ti < plan.trips.length && ok; ti++) {
      const t = plan.trips[ti];
      const pts: LatLng[] = [...(sp ? [plan.start] : []), ...t.stops.map(id => { const d = pending.find(x => x.id === id)!; return { lat: d.lat!, lng: d.lng! }; })];
      if ((s.endAtBase || ti < plan.trips.length - 1) && s.base) pts.push(s.base);
      const g = await googleRouteTime(pts); if (!g) ok = false; else { gm += g.min; gk += g.km; via = g.via || via; }
    }
    if (ok) google = { min: gm, km: gk, via };
  } catch { /* sem Google */ }
  const driveMin = plan.trips.reduce((a, t) => a + t.driveMin, 0);
  const startAt = date === today() ? new Date().toISOString() : (() => { const pl = o.plans?.find(p => p.date === date); const [h, m] = (pl?.startTime || '08:00').split(':').map(Number); const d = new Date(date + 'T00:00:00'); d.setHours(h || 8, m || 0, 0, 0); return d.toISOString(); })();
  const c: Cached = { at: new Date().toISOString(), source: plan.source, trips, sig: sigOf(base.map(d => (moved.has(d.id) ? { ...d, ...moved.get(d.id)! } : d))), startAt, start: sp && sp !== s.base ? { lat: sp.lat, lng: sp.lng, label: sp.label } : null, model: { stopMin: model.stopMin, driveFactor: model.driveFactor, samples: model.samples }, google, driveMin };
  await db.meta.put({ key, value: c });
  void autoTelemetry({ n: pending.length, appKm: trips.reduce((a, t) => a + t.km, 0), appMin: driveMin, extKm: google?.km, extMin: google?.min, via: google?.via, base: !!s.base, legsMin: plan.trips.flatMap(t => t.legsMin) });
  window.dispatchEvent(new CustomEvent('b2-route', { detail: { date } }));
  return { plan, cached: c };
}
