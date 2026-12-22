import type { Act } from '../components/Bot';
import { toast } from './store';

// Recados do mascote: qualquer parte do app chama botSay e ele aparece no canto para contar.
export interface Notice { id: number; key?: string; title?: string; text: string; act: Act; action?: { label: string; run: () => void }; sticky?: boolean; onClose?: () => void }
let list: Notice[] = []; let host = false; let n = 0; const subs = new Set<() => void>(); const ping = () => subs.forEach(f => f());
export const subNotices = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const notices = () => list;
export const setHost = (v: boolean) => { host = v; };
export const driving = () => /^#rotas\/nav/.test(location.hash);
/** Durante a navegação (ou sem mascote na tela) vira um aviso rápido, para não distrair quem dirige. */
export function botSay(x: Omit<Notice, 'id'>) {
  if (x.sticky && x.key && list.some(l => l.key === x.key)) return;
  if (!x.sticky && (!host || driving())) { toast(x.title ? `${x.title} — ${x.text}` : x.text, 'info', x.action); return; }
  if (x.key && list.some(l => l.key === x.key)) return;
  list = [...list, { ...x, id: ++n }].slice(-4); ping();
}
export function dropNotice(id: number) { list = list.filter(l => l.id !== id); ping(); }
export function dropKey(key: string) { if (list.some(l => l.key === key)) { list = list.filter(l => l.key !== key); ping(); } }
