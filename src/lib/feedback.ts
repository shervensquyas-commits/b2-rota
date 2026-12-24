import { db, getSession } from './db';
import { supabase } from './sync';
import { APP_VERSION } from './report';

export type FeedbackKind = 'problema' | 'sugestao' | 'duvida';
export const AREAS = ['Rotas e mapa', 'Ler a lista (foto/PDF)', 'Entregas', 'Navegação', 'Financeiro', 'Carro', 'Conta e equipe', 'Outro'] as const;
export const STATUS_LABEL: Record<string, string> = { novo: 'Recebido', analise: 'Em análise', resolvido: 'Resolvido', arquivado: 'Arquivado' };

export interface FeedbackRow { id?: number; created_at?: string; kind: FeedbackKind; area: string; message: string; status?: string; admin_note?: string | null; image?: string | null }

const QKEY = 'feedback-queue';
const device = () => (/android/i.test(navigator.userAgent) ? 'Android' : /iphone|ipad/i.test(navigator.userAgent) ? 'iPhone' : 'Computador') + ` · ${Math.round(screen.width)}×${Math.round(screen.height)}`;

async function insert(row: any) {
  if (!supabase) throw new Error('sem nuvem');
  const { error } = await supabase.from('feedback').insert(row);
  if (error) throw error;
}

export async function sendFeedback(f: { kind: FeedbackKind; area: string; message: string; image?: string; screen?: string }) {
  const s = getSession();
  const row = { kind: f.kind, area: f.area, message: f.message.slice(0, 4000), image: f.image || null, screen: f.screen || '', app_version: APP_VERSION, device: device(), name: s?.name || '', email: s?.email || '', team: s?.teamName || '' };
  try { if (!navigator.onLine) throw new Error('offline'); await insert(row); return true; }
  catch {
    const q = ((await db.meta.get(QKEY))?.value as any[]) || [];
    q.push({ ...row, _u: s?.userId }); await db.meta.put({ key: QKEY, value: q.slice(-20) });
    return false;
  }
}

export async function flushFeedback() {
  if (!navigator.onLine) return;
  const q = ((await db.meta.get(QKEY))?.value as any[]) || [];
  if (!q.length) return;
  const left: any[] = [];
  // o servidor dá a autoria a quem envia: a sugestão de outra conta espera que ela volte a entrar
  const own = (r: any) => { const s = getSession(); return !!s && (r._u ? r._u === s.userId : !!r.email && r.email === s.email); };
  for (const r of q) { if (!own(r)) { left.push(r); continue; } const { _u, ...row } = r; try { await insert(row); } catch { left.push(r); } }
  await db.meta.put({ key: QKEY, value: left });
}

export async function myFeedback(): Promise<FeedbackRow[]> {
  if (!supabase || getSession()?.mode !== 'cloud') return [];
  const { data } = await supabase.from('feedback').select('id, created_at, kind, area, message, status, admin_note').order('created_at', { ascending: false }).limit(30);
  return (data as FeedbackRow[]) || [];
}
