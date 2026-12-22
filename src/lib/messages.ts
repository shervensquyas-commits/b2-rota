import { useSyncExternalStore } from 'react';
import { db, getSession } from './db';
import { supabase } from './sync';
import type { Act } from '../components/Bot';

export type MsgKind = 'aviso' | 'manutencao' | 'novidade' | 'elogio';
export interface Msg { id: number; at: string; kind: MsgKind; title: string; body: string; starts: string | null; ends: string | null; read: boolean }
export const KINDS: Record<MsgKind, { l: string; i: string; act: Act }> = { aviso: { l: 'Aviso', i: 'bell', act: 'carta' }, manutencao: { l: 'Manutenção', i: 'wrench', act: 'pensa' }, novidade: { l: 'Novidade', i: 'sparkle', act: 'entrega' }, elogio: { l: 'Elogio', i: 'flag', act: 'pulo' } };

let list: Msg[] = []; const subs = new Set<() => void>(); const key = () => 'recados:' + (getSession()?.userId || '');
const set = (l: Msg[]) => { if (JSON.stringify(l) === JSON.stringify(list)) return; list = l; subs.forEach(f => f()); };
export const useMessages = () => useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, () => list, () => list);

export async function loadMessages() {
  if (getSession()?.mode !== 'cloud' || !supabase) { set([]); return; }
  const k = key(), saved = ((await db.meta.get(k))?.value as { l: Msg[]; done: number[] }) || { l: [], done: [] };
  let l = saved.l;
  if (navigator.onLine) {
    try {
      for (const id of saved.done) await supabase.rpc('read_message', { p_id: id }).then(r => { if (r.error) throw r.error; }); // lidos sem internet
      const { data, error } = await supabase.rpc('my_messages'); if (error) throw error;
      l = (data as Msg[]) || []; await db.meta.put({ key: k, value: { l, done: [] } });
    } catch { l = saved.l.map(m => (saved.done.includes(m.id) ? { ...m, read: true } : m)); }
  } else l = l.map(m => (saved.done.includes(m.id) ? { ...m, read: true } : m));
  if (k === key()) set(l);
}
export async function markRead(id: number) {
  const k = key(); set(list.map(m => (m.id === id ? { ...m, read: true } : m)));
  const v = ((await db.meta.get(k))?.value as any) || { l: list, done: [] }; await db.meta.put({ key: k, value: { l: v.l, done: [...new Set([...v.done, id])] } });
  void loadMessages();
}
const hm = (s: string) => new Date(s).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
/** "hoje, das 22:00 às 22:10" */
export function windowText(m: Pick<Msg, 'starts' | 'ends'>) {
  if (!m.starts || !m.ends) return ''; const d = new Date(m.starts), n = new Date(), day = (x: Date) => x.toDateString(), t = new Date(+n + 864e5);
  const when = day(d) === day(n) ? 'Hoje' : day(d) === day(t) ? 'Amanhã' : d.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' });
  return `${when[0].toUpperCase() + when.slice(1)}, das ${hm(m.starts)} às ${hm(m.ends)}.`;
}
export const maintNow = (l: Msg[], t = Date.now()) => l.find(m => m.kind === 'manutencao' && +new Date(m.starts!) <= t && +new Date(m.ends!) > t);
export const maintSoon = (l: Msg[], t = Date.now()) => l.find(m => m.kind === 'manutencao' && +new Date(m.starts!) > t && +new Date(m.starts!) - t < 60 * 60e3);
export const inMaint = () => maintNow(list);
export const clock = hm;
