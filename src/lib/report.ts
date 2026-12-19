import { db, type Delivery } from './db';
import { supabase } from './sync';

// Envia relatórios de rota para o servidor. Se estiver sem internet, guarda e tenta de novo depois.
export const APP_VERSION = (import.meta.env.VITE_APP_VERSION as string) || '2026.12.19';
const QKEY = 'report-queue';

export interface RouteSnapshot {
  n: number; appKm: number; appMin: number; extKm?: number; extMin?: number; via?: string;
  legsMin?: number[]; start?: { lat: number; lng: number } | null; base?: boolean;
  stops?: { i: number; lat: number; lng: number; rua?: string; num?: string; bairro?: string; geo?: string; legMin?: number }[];
}

const device = () => (/android/i.test(navigator.userAgent) ? 'android' : /iphone|ipad/i.test(navigator.userAgent) ? 'ios' : 'web') + ' ' + Math.round(screen.width) + 'px';

const num = (v: any) => (Number.isFinite(+v) ? Math.round(+v * 100) / 100 : null);
async function post(body: any) {
  // grava direto na tabela do Supabase; se ainda não existir, fica pelo menos nos registos da Vercel
  if (supabase) {
    const { error } = await supabase.from('route_reports').insert({
      kind: body.kind, app_version: body.v, device: body.device, n_stops: body.n || 0,
      app_km: num(body.appKm), app_min: num(body.appMin), ext_km: num(body.extKm), ext_min: num(body.extMin),
      problems: body.problems || [], comment: body.comment || '', payload: body,
    });
    if (!error) return;
  }
  const r = await fetch('/api/report', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error('report ' + r.status);
}

async function enqueue(body: any) {
  const q = ((await db.meta.get(QKEY))?.value as any[]) || [];
  q.push(body); await db.meta.put({ key: QKEY, value: q.slice(-30) });
}

export async function flushReports() {
  if (!navigator.onLine) return;
  const q = ((await db.meta.get(QKEY))?.value as any[]) || [];
  if (!q.length) return;
  const left: any[] = [];
  for (const b of q) { try { await post(b); } catch { left.push(b); } }
  await db.meta.put({ key: QKEY, value: left });
}

async function send(body: any) {
  try { if (!navigator.onLine) throw new Error('offline'); await post(body); return true; } catch { await enqueue(body); return false; }
}

// Automático e anónimo: só números (sem moradas nem pontos). Ajuda a ver se as rotas pioram ou melhoram.
export async function autoTelemetry(s: RouteSnapshot) {
  try { if (localStorage.getItem('b2-telemetry') === 'off') return; } catch { /* */ }
  const legs = (s.legsMin || []).slice().sort((a, b) => b - a);
  void send({ kind: 'auto', v: APP_VERSION, device: device(), n: s.n, appKm: s.appKm, appMin: s.appMin, extKm: s.extKm, extMin: s.extMin, via: s.via, base: s.base,
    longLegs: legs.slice(0, 5).map(x => +x.toFixed(1)), over6: legs.filter(x => x > 6).length });
}

// Manual: a pessoa escolhe enviar, com as moradas (sem nomes de clientes nem telefones).
export async function manualReport(s: RouteSnapshot, problems: string[], comment: string) {
  return send({ kind: 'manual', v: APP_VERSION, device: device(), ...s, problems, comment: comment.slice(0, 1000) });
}

export function snapshotStops(ordered: Delivery[]) {
  return ordered.map((d, i) => ({ i: i + 1, lat: +d.lat!.toFixed(5), lng: +d.lng!.toFixed(5), rua: d.street, num: d.number, bairro: d.district, geo: (d as any).geo, legMin: d.legMin }));
}
