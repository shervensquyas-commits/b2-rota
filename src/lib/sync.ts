import { createClient, type SupabaseClient, type RealtimeChannel } from '@supabase/supabase-js';
import { db, getSession, setSession, setAfterWrite, type AnyRec, type Session } from './db';

const URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const cloudReady = !!(URL && KEY);
export const supabase: SupabaseClient | null = cloudReady
  ? createClient(URL!, KEY!, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'b2rota-auth' } })
  : null;

export type SyncState = { status: 'off' | 'idle' | 'syncing' | 'offline' | 'error'; pending: number; last?: string; error?: string };
let state: SyncState = { status: cloudReady ? 'idle' : 'off', pending: 0 };
const subs = new Set<(s: SyncState) => void>();
function emit(p: Partial<SyncState>) { state = { ...state, ...p }; subs.forEach(f => f(state)); }
export function onSync(fn: (s: SyncState) => void) { subs.add(fn); fn(state); return () => { subs.delete(fn); }; }
export function syncState() { return state; }

// ---- auth / equipe ---------------------------------------------------
export async function signIn(email: string, password: string) {
  if (!supabase) throw new Error('Nuvem não configurada');
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw new Error(traduz(error.message));
}
export async function signUp(email: string, password: string) {
  if (!supabase) throw new Error('Nuvem não configurada');
  const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: location.origin } });
  if (error) throw new Error(traduz(error.message));
  if (!data.session) throw new Error('Conta criada. Confirme o e-mail que enviámos e depois entre.');
}
export async function resetPassword(email: string) {
  if (!supabase) throw new Error('Nuvem não configurada');
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: location.origin });
  if (error) throw new Error(traduz(error.message));
}

export async function myTeam(): Promise<{ team_id: string; name: string; invite_code: string; display_name: string } | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('my_team');
  if (error) throw new Error(traduz(error.message));
  return (data && data[0]) || null;
}
export async function createTeam(name: string, display: string) {
  const { data, error } = await supabase!.rpc('create_team', { p_name: name, p_display: display });
  if (error) throw new Error(traduz(error.message));
  return data as { id: string; name: string; invite_code: string };
}
export async function joinTeam(code: string, display: string) {
  const { data, error } = await supabase!.rpc('join_team', { p_code: code.trim().toUpperCase(), p_display: display });
  if (error) throw new Error(traduz(error.message));
  return data as { id: string; name: string; invite_code: string };
}
export async function teamMembers(): Promise<{ user_id: string; display_name: string }[]> {
  const s = getSession();
  if (!supabase || !s || s.mode !== 'cloud') return [];
  const { data } = await supabase.from('team_members').select('user_id, display_name').eq('team_id', s.teamId);
  return data || [];
}

export async function cloudSession(): Promise<Session | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  const u = data.session?.user;
  if (!u) return null;
  const t = await myTeam();
  if (!t) return { mode: 'cloud', userId: u.id, email: u.email, name: '', teamId: '' };
  return { mode: 'cloud', userId: u.id, email: u.email, name: t.display_name, teamId: t.team_id, teamName: t.name, inviteCode: t.invite_code };
}

export async function signOut() {
  stopRealtime();
  if (supabase) await supabase.auth.signOut().catch(() => {});
  await setSession(null);
}

function traduz(m: string) {
  const map: Record<string, string> = {
    'Invalid login credentials': 'E-mail ou senha incorretos.',
    'Email not confirmed': 'Confirme o seu e-mail antes de entrar (veja a caixa de entrada).',
    'User already registered': 'Este e-mail já tem conta. Use “Entrar”.',
    'Password should be at least 6 characters.': 'A senha precisa de pelo menos 6 caracteres.',
    'invalid_code': 'Código de convite não encontrado.',
  };
  for (const k in map) if (m.includes(k)) return map[k];
  if (/fetch|network/i.test(m)) return 'Sem ligação à internet. Tente de novo quando tiver rede.';
  return m;
}

// ---- sincronização ---------------------------------------------------
let running = false;
let timer: number | undefined;
let channel: RealtimeChannel | null = null;

export function scheduleSync(ms = 1200) {
  clearTimeout(timer);
  timer = window.setTimeout(() => { void syncNow(); }, ms);
}

async function countPending() { emit({ pending: await db.outbox.count() }); }

export async function syncNow() {
  const s = getSession();
  await countPending();
  if (!supabase || !s || s.mode !== 'cloud' || !s.teamId) { emit({ status: cloudReady ? 'idle' : 'off' }); return; }
  if (!navigator.onLine) { emit({ status: 'offline' }); return; }
  if (running) return;
  running = true;
  emit({ status: 'syncing', error: undefined });
  try {
    await push(s);
    await uploadBlobs(s);
    await pull(s);
    emit({ status: 'idle', last: new Date().toISOString() });
  } catch (e: any) {
    emit({ status: navigator.onLine ? 'error' : 'offline', error: String(e?.message || e) });
  } finally {
    running = false;
    await countPending();
  }
}

async function push(s: Session) {
  for (;;) {
    const box = await db.outbox.orderBy('at').limit(200).toArray();
    if (!box.length) return;
    const recs = (await db.recs.bulkGet(box.map(b => b.id))).filter(Boolean) as AnyRec[];
    const rows = recs.map(r => {
      const { id, kind, team_id, updated_at, deleted, created_by, ...data } = r as any;
      return { id, kind, team_id: s.teamId, updated_at, deleted: !!deleted, data, created_by: created_by && /^[0-9a-f-]{36}$/.test(created_by) ? created_by : s.userId };
    });
    if (rows.length) {
      const { error } = await supabase!.from('records').upsert(rows, { onConflict: 'id' });
      if (error) throw error;
    }
    // só remove do outbox o que não mudou durante o envio
    await db.transaction('rw', db.outbox, async () => {
      for (const b of box) {
        const cur = await db.outbox.get(b.id);
        if (cur && cur.at === b.at) await db.outbox.delete(b.id);
      }
    });
  }
}

async function pull(s: Session) {
  const key = 'pull:' + s.teamId;
  let since: string = (await db.meta.get(key))?.value ?? '1970-01-01T00:00:00Z';
  for (;;) {
    const { data, error } = await supabase!
      .from('records')
      .select('id, kind, team_id, updated_at, deleted, data, created_by, server_updated_at')
      .eq('team_id', s.teamId)
      .gt('server_updated_at', since)
      .order('server_updated_at', { ascending: true })
      .limit(500);
    if (error) throw error;
    if (!data || !data.length) break;
    await db.transaction('rw', db.recs, db.outbox, async () => {
      for (const row of data) {
        const pending = await db.outbox.get(row.id);
        const local = await db.recs.get(row.id);
        if (pending && local && local.updated_at > row.updated_at) continue;
        const rec = { ...(row.data || {}), id: row.id, kind: row.kind, team_id: row.team_id, updated_at: row.updated_at, deleted: row.deleted, created_by: row.created_by } as AnyRec;
        if (!local || local.updated_at <= row.updated_at) await db.recs.put(rec);
      }
    });
    since = data[data.length - 1].server_updated_at;
    await db.meta.put({ key, value: since });
    if (data.length < 500) break;
  }
}

// fotos de prova de entrega → Storage
async function uploadBlobs(s: Session) {
  const rows = await db.blobs.where('uploaded').equals(0 as any).toArray().catch(() => []);
  const pending = rows.length ? rows : (await db.blobs.toArray()).filter(b => !b.uploaded);
  for (const b of pending) {
    const path = `${s.teamId}/${b.id}.jpg`;
    const { error } = await supabase!.storage.from('provas').upload(path, b.blob, { upsert: true, contentType: 'image/jpeg' });
    if (error && !/exists/i.test(error.message)) throw error;
    await db.blobs.update(b.id, { uploaded: true });
  }
}

export async function proofUrl(id: string): Promise<string | null> {
  const local = await db.blobs.get(id);
  if (local) return URL_.createObjectURL(local.blob);
  const s = getSession();
  if (!supabase || !s || s.mode !== 'cloud') return null;
  const { data } = await supabase.storage.from('provas').createSignedUrl(`${s.teamId}/${id}.jpg`, 3600);
  return data?.signedUrl ?? null;
}
const URL_ = window.URL;

export function startRealtime() {
  const s = getSession();
  if (!supabase || !s || s.mode !== 'cloud' || !s.teamId || channel) return;
  channel = supabase
    .channel('records-' + s.teamId)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'records', filter: `team_id=eq.${s.teamId}` }, () => scheduleSync(400))
    .subscribe();
}
export function stopRealtime() {
  if (channel && supabase) supabase.removeChannel(channel);
  channel = null;
}

export function initSync() {
  setAfterWrite(() => { void countPending(); scheduleSync(); });
  window.addEventListener('online', () => scheduleSync(200));
  window.addEventListener('offline', () => emit({ status: 'offline' }));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') scheduleSync(300); });
  window.setInterval(() => scheduleSync(0), 60_000);
  supabase?.auth.onAuthStateChange((ev) => {
    if (ev === 'SIGNED_OUT') { void setSession(null); }
  });
}
