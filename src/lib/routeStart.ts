// Resolve origem planejada sem confundir uma estimativa com GPS atual.
import type { Delivery, LatLng, Settings } from './db';
import type { StartChoice } from '../components/ZoneStart';
export class RouteStartError extends Error { constructor(message:string, readonly needsChoice=false){ super(message); } }; const validPt = (p: {lat?:number|null;lng?:number|null}|null|undefined): p is LatLng => !!p && Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat!)<=90 && Math.abs(p.lng!)<=180;
export type StartSource = 'gps' | 'base' | 'last' | 'map' | 'delivery' | 'free';
export interface StartResult { point: (LatLng & { label?: string }) | null; source: StartSource; label: string; fallback: boolean }
export interface StartArgs { choice: StartChoice; forceGps?: boolean; today: boolean; base: Settings['base']; all: Delivery[]; pending: Delivery[]; gps: () => Promise<(LatLng & { acc: number }) | null>; inside: (p: LatLng) => boolean; address: (d: Delivery) => string }
/** Margem máxima (m) para o GPS servir de origem da rota: acima disto pode ser o quarteirão errado. */
export const ROUTE_GPS_M = 120;
export const usableGps = (p: (LatLng & { acc: number }) | null, inside: (p: LatLng) => boolean, max = ROUTE_GPS_M) => validPt(p) && Number.isFinite(p.acc) && p.acc >= 0 && p.acc <= max && inside(p);
export function lastRouteStop(all:Delivery[],inside:(p:LatLng)=>boolean) { return all.filter(d=>d.status!=='pendente'&&d.doneAt&&validPt(d)&&inside(d)).sort((x,y)=>(y.doneAt||'').localeCompare(x.doneAt||''))[0]; }
export async function resolveRouteStart(a: StartArgs): Promise<StartResult> {
  const valid = (p: LatLng | null | undefined): p is LatLng => validPt(p) && a.inside(p);
  const base = (fallback = false): StartResult => {
    if (!valid(a.base)) throw new RouteStartError('A base está sem ponto válido. Escolha um início no mapa ou use GPS.');
    return { point: a.base, source: 'base', label: a.base.label || 'Base', fallback };
  };
  if (a.forceGps || a.choice.type === 'gps') {
    const p = await a.gps();
    if (!usableGps(p, a.inside)) throw new RouteStartError('GPS atual indisponível ou impreciso. Ative a localização e tente de novo ou escolha outro início. A rota anterior foi mantida.', true);
    return { point: { lat: p!.lat, lng: p!.lng, label: 'GPS atual' }, source: 'gps', label: 'GPS atual', fallback: false };
  }
  if (a.choice.type === 'base') return base();
  if (a.choice.type === 'last') {
    const last=lastRouteStop(a.all,a.inside);
    if(!last||!validPt(last)) throw new RouteStartError('Nenhuma última parada registrada com posição válida. Escolha outro início.',true);
    return { point:{lat:last.lat,lng:last.lng,label:'Última parada registrada'},source:'last',label:'Última parada registrada',fallback:false };
  }
  if (a.choice.type === 'mapa') {
    if (!valid(a.choice.point)) throw new RouteStartError('Ponto de saída inválido. Escolha de novo no mapa.');
    return { point: { ...a.choice.point, label: 'Ponto escolhido no mapa' }, source: 'map', label: 'Ponto escolhido no mapa', fallback: false };
  }
  if (a.choice.type === 'entrega') {
    const d = a.pending.find(x => x.id === (a.choice as {id:string}).id);
    if (!d || !validPt(d) || !a.inside(d)) throw new RouteStartError('A entrega inicial não está disponível nesta rota. Escolha outro início.');
    return { point: {lat:d.lat,lng:d.lng,label:a.address(d)}, source:'delivery', label:a.address(d), fallback:false };
  }
  if (a.today) {
    const p = await a.gps();
    if (usableGps(p,a.inside)) return { point: {lat:p!.lat,lng:p!.lng,label:'GPS atual'},source:'gps',label:'GPS atual',fallback:false };
    throw new RouteStartError('GPS atual indisponível ou impreciso. Tente de novo com localização precisa ou escolha Base, última parada ou um ponto no mapa. A rota anterior foi mantida.', true);
  }
  if (valid(a.base)) return base();
  if (a.base) throw new RouteStartError('A base está sem ponto válido. Escolha um início no mapa ou GPS.');
  return {point:null,source:'free',label:'Início livre (sem posição atual)',fallback:false};
}


