import { useSyncExternalStore } from 'react';
import { getSession, mexeuEm } from './db';
import { supabase } from './sync';
import { today } from './format';
import { BUILD } from './version';
import { diffOrder, snapshot, whyOf, type LRow, type LStop } from './liveCore';

// "Ao vivo": só depois de a pessoa aceitar o convite, só com o app aberto na tela, e para na hora em que ela toca em Parar.
export type LiveStatus = 'convidada' | 'ativa' | 'recusada' | 'parada' | null;
interface St { status: LiveStatus; expires?: string | null; busy: boolean; ok: boolean }
let st: St = { status: null, busy: false, ok: true }; const subs = new Set<() => void>();
const set = (p: Partial<St>) => { st = { ...st, ...p }; subs.forEach(f => f()); };
export const useLive = () => useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, () => st, () => st);

let uid = '', watch: number | null = null, timer = 0, poll = 0, sending = false, lastPos: GeolocationPosition | null = null, gpsErr = '', lastSent = 0, lastKey = '';
let rows: LRow[] = [], route: LStop[] | null = null, routeSent = '', pendingOut = 0, why: { why: string; at: number } | null = null, coarse = false;
let queue: { at: string; kind: string; info: Record<string, unknown> }[] = [];
const on = () => st.status === 'ativa', front = () => document.visibilityState === 'visible';
const nav = () => /^#rotas\/nav/.test(location.hash);

/** Anota o gesto que vai mudar a ordem (otimizar, mover à mão…). Não guarda nem envia nada por si. */
export const liveWhy = (w: string) => { why = { why: w, at: Date.now() }; };
export function liveEvent(kind: string, info: Record<string, unknown> = {}) { if (on()) queue = [...queue, { at: new Date().toISOString(), kind, info }].slice(-60); }

async function rpc(name: string, args?: Record<string, unknown>) {
  const s = getSession(); if (!supabase || s?.mode !== 'cloud' || !navigator.onLine) throw new Error('offline');
  const who = s.userId; const { data, error } = await supabase.rpc(name, args); if (error) throw error;
  if (getSession()?.userId !== who) throw new Error('conta'); return data;
}
async function refresh() {
  if (!front() || !navigator.onLine || getSession()?.mode !== 'cloud') return;
  if (owed()) { void stopLive(); return; } // parou sem internet: avisa o servidor antes de mais nada
  try { const v = await rpc('live_mine') as { status: LiveStatus; expires: string | null } | null; const was = st.status; set({ status: v?.status ?? null, expires: v?.expires }); if (st.status === 'ativa' && was !== 'ativa') begin(); if (st.status !== 'ativa') halt(); } catch { /* tenta na próxima */ }
}
export async function answerLive(yes: boolean) {
  if (st.busy) return; set({ busy: true });
  try { const v = await rpc('live_answer', { p_yes: yes }) as { status: LiveStatus; expires: string }; set({ status: v.status, expires: v.expires }); if (yes) begin(); return true; }
  catch { void refresh(); return false; } finally { set({ busy: false }); }
}
/** Para primeiro aqui; o servidor é avisado a seguir (e, se faltar internet, assim que voltar). */
export async function stopLive() {
  halt(); set({ status: 'parada' }); mark(true);
  try { await rpc('live_stop'); mark(false); } catch { /* fica marcado para avisar depois */ }
}
const SK = () => 'b2-live-parar:' + uid;
const mark = (v: boolean) => { try { v ? localStorage.setItem(SK(), '1') : localStorage.removeItem(SK()); } catch { /* */ } };
const owed = () => { try { return localStorage.getItem(SK()) === '1'; } catch { return false; } };

function gps(run: boolean) {
  if (!run) { if (watch != null) navigator.geolocation.clearWatch(watch); watch = null; lastPos = null; return; }
  if (watch != null || !navigator.geolocation) return;
  watch = navigator.geolocation.watchPosition(p => { lastPos = p; gpsErr = ''; const bad = p.coords.accuracy > 120; if (!bad) ruimDesde = 0; else ruimDesde ||= Date.now(); if (bad !== coarse && (!bad || Date.now() - ruimDesde > 12000)) { coarse = bad; liveEvent('gps', { m: Math.round(p.coords.accuracy), bom: !bad }); } },
    e => { const t = e.code === 1 ? 'sem permissão' : e.code === 3 ? 'demorou a responder' : 'sem sinal'; if (t !== gpsErr) liveEvent('gps', { erro: t }); gpsErr = t; }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });
}
function begin() {
  if (!on() || timer) return; queue = []; route = snapshot(rows, today()); routeSent = ''; lastSent = 0; coarse = false; gpsErr = '';
  if (front()) gps(true); liveEvent('app', { v: BUILD, tela: location.hash.slice(1, 40) || 'inicio' });
  timer = window.setInterval(() => void push(), 4000); void push();
}
function halt() { clearInterval(timer); timer = 0; gps(false); queue = []; route = null; routeSent = ''; }

async function push() {
  if (!on() || !front() || sending) return; if (!navigator.onLine) { set({ ok: false }); return; }
  if (st.expires && +new Date(st.expires) < Date.now()) { halt(); set({ status: 'parada' }); return; }
  const c = lastPos?.coords, fresh = !!lastPos && Date.now() - lastPos.timestamp < 60000;
  if (!fresh && !gpsErr && Date.now() - volta < 12000) return; // acabou de voltar: espera o GPS para não apagar a última posição
  const key = c ? c.latitude.toFixed(4) + c.longitude.toFixed(4) : '', now = Date.now(), r = route ? JSON.stringify(route) : '';
  if (now - lastSent < (key !== lastKey ? 7000 : 20000) && r === routeSent && !queue.length) return; // parada: um sinal a cada 20 s
  sending = true; const out = queue; queue = [];
  try {
    const p_pos = { ...(fresh && c ? { la: +c.latitude.toFixed(6), ln: +c.longitude.toFixed(6), acc: Math.round(c.accuracy), v: c.speed == null ? null : Math.round(c.speed * 3.6), b: c.heading, t: lastPos!.timestamp } : {}), erro: gpsErr || (fresh ? '' : 'à espera do GPS'), tela: nav() ? 'navegação' : location.hash.slice(1, 40) || 'inicio', fila: pendingOut, build: BUILD };
    const ok = await rpc('live_push', { p_pos, p_route: r !== routeSent && route ? { day: today(), stops: route } : null, p_events: out.length ? out : null });
    if (ok !== true) { halt(); set({ status: 'parada' }); return; } // encerrado pelo servidor ou pelo administrador
    lastSent = now; lastKey = key; routeSent = r; set({ ok: true });
  } catch { if (on()) queue = [...out, ...queue].slice(-60); set({ ok: false }); } finally { sending = false; }
}
/** Chamado sempre que as entregas mudam na tela. */
export function liveData(list: LRow[], out: number) {
  rows = list; pendingOut = out; if (!on() || !timer) return;
  const next = snapshot(list, today()), prev = route || next; route = next;
  const d = diffOrder(prev, next); if (d) liveEvent('ordem', { ...d, why: whyOf(why, Date.now(), mexeuEm, d) });
  for (const s of next) if (s.st !== 'pendente') { const o = prev.find(x => x.id === s.id); if (o?.st === 'pendente') liveEvent(s.st === 'entregue' ? 'entregue' : 'falhou', { a: s.a, era: prev.filter(x => x.st === 'pendente').findIndex(x => x.id === s.id) + 1 }); }
}
const APPS: [RegExp, string][] = [[/waze\.com/, 'Waze'], [/google\.com\/maps/, 'Google Maps'], [/wa\.me/, 'WhatsApp']];
let ruimDesde = 0, semNet = false, relogio = 0;
let volta = 0; // hora em que voltou de outro app
let saiu: { at: number; para: string } | null = null;
export function startLive(user: string) {
  // com outro app na frente o celular corta o GPS: anota para onde foi e avisa na hora, antes de a tela sumir
  const foi = (e: Event) => { const h = (e.target as HTMLElement).closest?.('a')?.href || '', x = APPS.find(k => k[0].test(h)); if (!on() || !x) return;
    let q = ''; if (x[1] !== 'WhatsApp') try { const u = new URL(h).searchParams; q = (u.get('q') || u.get('destination') || '').replace(/, [^,]* - [A-Z]{2}$/, ''); if (!/[a-z]/i.test(q)) q = ''; } catch { /* */ }
    saiu = { at: Date.now(), para: x[1] }; liveEvent('saiu', { para: x[1], a: q.slice(0, 70) }); void push(); };
  const troca = () => { if (!front()) saiu = saiu || { at: Date.now(), para: 'outro app' }; else if (saiu) { const s = Date.now() - saiu.at; if (s > 5000) { liveEvent('voltou', { de: saiu.para, s: Math.round(s / 1000) }); lastSent = 0; volta = Date.now(); } saiu = null; } };
  document.addEventListener('click', foi, true); document.addEventListener('visibilitychange', troca);
  uid = user; const vis = () => { if (front()) { if (owed()) void stopLive(); else void refresh(); if (on()) gps(true); } else gps(false); };
  const net = () => { if (navigator.onLine && owed()) void stopLive(); else if (navigator.onLine) void refresh(); 
    // com a tela apagada o celular corta a internet da página: só conta se faltar com o app à vista
    clearTimeout(relogio); if (navigator.onLine) { if (semNet) { semNet = false; liveEvent('internet', { on: true }); } } else relogio = window.setTimeout(() => { if (!navigator.onLine && front() && !semNet) { semNet = true; liveEvent('internet', { on: false }); } }, 6000); };
  let was = nav(); const hash = () => { if (nav() !== was) { was = nav(); liveEvent('navegar', { on: was }); } };
  const err = (e: Event) => { const t = (e as CustomEvent).detail; liveEvent('aviso', { t: String(t).slice(0, 160) }); };
  document.addEventListener('visibilitychange', vis); addEventListener('online', net); addEventListener('offline', net); addEventListener('hashchange', hash); addEventListener('b2-aviso', err);
  poll = window.setInterval(() => void refresh(), 60000); vis();
  return () => { document.removeEventListener('click', foi, true); document.removeEventListener('visibilitychange', troca); document.removeEventListener('visibilitychange', vis); removeEventListener('online', net); removeEventListener('offline', net); removeEventListener('hashchange', hash); removeEventListener('b2-aviso', err); clearInterval(poll); halt(); set({ status: null, busy: false }); };
}
