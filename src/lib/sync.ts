import { createClient, type SupabaseClient, type RealtimeChannel } from '@supabase/supabase-js';
import { db, dropSession, getSession, sessionRev, setSession, setAfterWrite, uid, type Session } from './db';
import { LOCAL_BACKUP_KEY, MIGRATE_KEY, OwnershipError, PAGE, SessionChanged, classify, localProof, moveLocal, newIntent, offerIntent, pullTeam, pushTeam, survey, uploadPhotos, type Ident, type Run } from './queueCore';

const URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const cloudReady = !!(URL && KEY);
export const supabase: SupabaseClient | null = cloudReady
  ? createClient(URL!, KEY!, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'b2rota-auth' } })
  : null;

// O cliente partilhado troca de token quando outra conta entra. Cada ida ao servidor usa um cliente preso
// ao token de quem a abriu: um pedido de A nunca sai com o token de B.
let pinned: { token: string; client: SupabaseClient } | null = null;
function clientFor(token: string): SupabaseClient {
  if (pinned?.token !== token) pinned = { token, client: createClient(URL!, KEY!, { accessToken: async () => token }) };
  return pinned.client;
}
/** Token da conta `who`, conferido com a sessão real do Supabase. */
async function clientOf(who: Pick<Ident, 'userId'>, alive: () => void): Promise<SupabaseClient> {
  const { data, error } = await supabase!.auth.getSession();
  alive();
  if (error) throw error;
  if (!data.session) throw Object.assign(new Error('Auth session missing'), { status: 401 });
  if (data.session.user.id !== who.userId) throw new SessionChanged();
  return clientFor(data.session.access_token);
}
/** Cliente para dados privados desta sessão: token da própria conta, ou anónimo no modo sem conta. Nunca o token de outra pessoa. */
export async function privateClient(s: Session, alive: () => void): Promise<SupabaseClient> {
  if (!supabase) throw new Error('Nuvem não configurada');
  return s.mode === 'cloud' ? clientOf(s, alive) : clientFor(KEY!);
}
const aliveSince = (rev: number) => () => { if (rev !== sessionRev()) throw new SessionChanged(); };

// pending/failed/conflicts são desta conta; held é o que está guardado à parte (sem dono conhecido ou de outro perfil sem conta)
export type SyncState = { status: 'off' | 'idle' | 'syncing' | 'offline' | 'error'; pending: number; failed?: number; held?: number; conflicts?: number; conflict?: string; last?: string; error?: string };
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
  const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + '/?confirmado=1' } });
  if (error) throw new Error(traduz(error.message));
  if (!data.session) throw new Error('Conta criada. Confirme o e-mail que enviamos e depois entre.');
}
export async function resendConfirmation(email: string) {
  if (!supabase) throw new Error('Nuvem não configurada');
  const { error } = await supabase.auth.resend({ type: 'signup', email, options: { emailRedirectTo: location.origin + '/?confirmado=1' } });
  if (error) throw new Error(traduz(error.message));
}
export async function resetPassword(email: string) {
  if (!supabase) throw new Error('Nuvem não configurada');
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: location.origin });
  if (error) throw new Error(traduz(error.message));
}

export async function myTeam(client: SupabaseClient | null = supabase): Promise<{ team_id: string; name: string; invite_code: string; display_name: string } | null> {
  if (!client) return null;
  const { data, error } = await client.rpc('my_team');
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
  const { data, error } = await supabase.auth.getSession();
  // rede fraca ao renovar o token não é "sem sessão"
  if (error && classify(error) !== 'auth') throw error;
  const u = data.session?.user;
  if (!u) return null;
  const t = await myTeam(clientFor(data.session!.access_token)); // a equipe é a desta conta, mesmo que outra entre agora
  if (!t) return { mode: 'cloud', userId: u.id, email: u.email, name: '', teamId: '' };
  return { mode: 'cloud', userId: u.id, email: u.email, name: t.display_name, teamId: t.team_id, teamName: t.name, inviteCode: t.invite_code };
}

export async function signOut() {
  stopRealtime();
  try { history.replaceState(null, '', location.pathname); } catch { /* */ }
  await Promise.race([import('./push').then(m => m.dropPush()), new Promise(r => setTimeout(r, 2500))]).catch(() => {});
  if (supabase) {
    const { error } = await supabase.auth.signOut().catch(e => ({ error: e }));
    // sem rede o Supabase não esquece a sessão, e quem abrisse o app a seguir entraria nesta conta
    if (error) try { localStorage.removeItem('b2rota-auth'); } catch { /* */ }
  }
  await dropSession();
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
  if (/fetch|network/i.test(m)) return 'Sem conexão à internet. Tente de novo quando tiver rede.';
  return m;
}

// ---- sincronização ---------------------------------------------------
let running = false, again = false;
let timer: number | undefined, countTimer: number | undefined;
let channel: RealtimeChannel | null = null, channelOf = '';

export function scheduleSync(ms = 1200) {
  clearTimeout(timer);
  timer = window.setTimeout(() => { void syncNow(); }, ms);
}

// conta só o que é desta conta: pendências de outras contas guardadas aqui não aparecem
async function countPending() {
  const s = getSession(), rev = sessionRev();
  const n = s?.teamId ? await survey(db, s) : { pending: 0, failed: 0, held: 0, conflicts: 0, conflict: undefined, error: undefined };
  if (rev === sessionRev()) emit({ pending: n.pending, failed: n.failed, held: n.held, conflicts: n.conflicts, conflict: n.conflict });
  return n;
}

export async function syncNow() {
  await countPending().catch(() => {});
  const s = getSession(), alive = aliveSince(sessionRev());
  if (!supabase || !s || s.mode !== 'cloud' || !s.teamId) { emit({ status: cloudReady ? 'idle' : 'off' }); return; }
  if (!navigator.onLine) { emit({ status: 'offline' }); return; }
  if (running) { again = true; return; }
  running = true; again = false;
  emit({ status: 'syncing', error: undefined });
  try {
    await step('enviar', alive, async () => { await pushTeam(await openRun(s, alive), s); });
    // fotos nunca travam o resto: as que falham continuam na fila e contam como pendentes
    try { await step('fotos', alive, async () => { await uploadPhotos(await openRun(s, alive), s); }); } catch (e) { if (classify(e) === 'sessao') throw e; }
    await step('receber', alive, async () => { await pullTeam(await openRun(s, alive), s); });
    const n = await countPending();
    alive();
    if (n.failed || n.conflicts) emit({ status: 'idle', error: n.error });
    else emit({ status: 'idle', last: new Date().toISOString() });
    netRetries = 0;
  } catch (e: any) {
    let moved = false; try { alive(); } catch { moved = true; }
    if (moved) { again = true; emit({ status: 'idle', error: undefined }); } // a conta mudou a meio: a fila ficou intacta
    else if (classify(e) === 'rede') {
      // sinal fraco / rede caiu a meio: não é erro do app, tenta de novo sozinho
      emit({ status: 'offline', error: undefined });
      netRetries = Math.min(netRetries + 1, 6);
      scheduleSync(Math.min(15000 * netRetries, 90000));
    } else emit({ status: navigator.onLine ? 'error' : 'offline', error: String(e?.message || e) });
  } finally {
    running = false;
    await countPending().catch(() => {});
    if (again) { again = false; scheduleSync(500); }
  }
}

let netRetries = 0;
async function step(name: string, alive: () => void, fn: () => Promise<void>) {
  try { await fn(); } catch (e0) {
    let e: any = e0;
    alive();
    // sessão caducada (celular esteve parado): renova e tenta de novo, sem mostrar erro
    if (classify(e) === 'auth' && supabase) {
      const { error } = await supabase.auth.refreshSession().catch(x => ({ error: x }));
      alive();
      if (!error) { try { await fn(); return; } catch (e2) { e = e2; } }
      else if (classify(error) === 'rede') e = error;
    }
    if (!['rede', 'sessao'].includes(classify(e))) void reportError(name, e);
    throw e;
  }
}

const wire = (error: any, status: number) => error && { message: error.message, code: error.code, details: error.details, hint: error.hint, status };
/** Abre uma ida ao servidor presa a esta conta, a este token e a esta sessão. */
async function openRun(s: Session, alive: () => void): Promise<Run> {
  const client = await clientOf(s, alive);
  return {
    db, alive, now: () => Date.now(),
    report: (where, e) => { void reportError(where, e); },
    members: async () => {
      const { data, error, status } = await client.from('team_members').select('user_id').eq('team_id', s.teamId);
      if (error) throw wire(error, status); // sem a lista não se sabe quem é autor de quê
      return new Set((data || []).map((x: any) => x.user_id as string));
    },
    send: async rows => {
      // pede de volta o que ficou gravado: o servidor ignora em silêncio uma versão mais antiga do que a dele
      const { data, error, status } = await client.from('records').upsert(rows, { onConflict: 'id' }).select('id, updated_at');
      return { data: data || [], error: wire(error, status) };
    },
    page: async since => {
      const { data, error, status } = await client
        .from('records')
        .select('id, kind, team_id, updated_at, deleted, data, created_by, server_updated_at')
        .eq('team_id', s.teamId)
        .gt('server_updated_at', since)
        .order('server_updated_at', { ascending: true })
        .limit(PAGE);
      return { data, error: wire(error, status) };
    },
    upload: async (path, blob) => {
      const { error } = await client.storage.from('provas').upload(path, blob, { upsert: true, contentType: 'image/jpeg' });
      return { error };
    },
  };
}

// Guarda o erro no servidor (no máximo 1 vez por hora por tipo) para o administrador ver e corrigir
export async function reportError(where: string, e: unknown, extra = '') {
  try {
    const s = getSession(), alive = aliveSince(sessionRev());
    const any = e as any;
    const msg = String(any?.message || any?.error_description || e).slice(0, 500);
    const detail = [any?.code, any?.details, any?.hint].filter(Boolean).join(' | ').slice(0, 500) + extra.slice(0, 2500);
    const key = 'err:' + where + ':' + msg.slice(0, 60);
    const last = (await db.meta.get(key))?.value || 0;
    if (Date.now() - last < 3600_000 || !supabase) return;
    const client = s?.mode === 'cloud' ? await clientOf(s, alive) : supabase;
    await db.meta.put({ key, value: Date.now() });
    alive();
    await client.from('client_errors').insert({ where_: where, message: msg, detail, email: s?.email || '', name: s?.name || '', team_id: s?.teamId || '', ua: navigator.userAgent.slice(0, 160) });
  } catch { /* sem rede ou tabela */ }
}

/** Endereço da prova, só para a equipe da sessão. Se a conta mudar enquanto se procura, não devolve nada. */
export async function proofUrl(id: string): Promise<string | null> {
  const s = getSession(), alive = aliveSince(sessionRev());
  if (!s?.teamId) return null;
  try {
    const local = await localProof(db, id, s);
    alive();
    if (local) return URL_.createObjectURL(local.blob);
    if (!supabase || s.mode !== 'cloud') return null;
    const client = await clientOf(s, alive);
    const { data } = await client.storage.from('provas').createSignedUrl(`${s.teamId}/${id}.jpg`, 3600);
    alive();
    return data?.signedUrl ?? null;
  } catch { return null; }
}
const URL_ = window.URL;

export function startRealtime() {
  const s = getSession();
  if (!supabase || !s || s.mode !== 'cloud' || !s.teamId) return;
  const who = s.userId + '|' + s.teamId;
  if (channel && channelOf === who) return;
  stopRealtime(); // canal de outra conta
  channelOf = who;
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
  setAfterWrite(() => { clearTimeout(countTimer); countTimer = window.setTimeout(() => { void countPending().catch(() => {}); }, 150); scheduleSync(); });
  window.addEventListener('online', () => scheduleSync(200));
  window.addEventListener('offline', () => emit({ status: 'offline' }));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') scheduleSync(300); });
  window.setInterval(() => scheduleSync(0), 60_000);
  supabase?.auth.onAuthStateChange((ev, auth) => {
    const cur = getSession();
    if (cur?.mode !== 'cloud') return;
    if (ev === 'SIGNED_OUT') { stopRealtime(); void dropSession(); }
    else if (auth?.user && auth.user.id !== cur.userId) {
      // outra aba entrou com outra conta: esconde já os dados desta e abre os da conta certa
      stopRealtime(); void dropSession();
      const rev = sessionRev();
      setTimeout(() => { void cloudSession().then(f => (f && rev === sessionRev() ? setSession({ ...f, name: f.name || (f.email || '').split('@')[0] }) : undefined)).catch(() => {}); }, 0);
    }
  });
}


// ---- passar os dados de "só neste aparelho" para a conta na nuvem ----------
// Só com três passos: a pessoa pede no modo sem conta, entra, e confirma já com a conta e a equipe à vista.
// Entrar ou abrir o app nunca move nem apaga dados de ninguém.
/** Há um pedido por concluir? Só serve para o ecrã de entrada oferecer "voltar ao app". */
export async function wantsMigration() { return !!(await db.meta.get(MIGRATE_KEY))?.value; }
// a pessoa toca em "Criar conta" a partir do modo sem conta: guarda a sessão local para poder voltar atrás
export async function startUpgrade() {
  const s = getSession(); if (!s || s.mode !== 'local') return;
  await db.meta.bulkPut([{ key: LOCAL_BACKUP_KEY, value: s }, { key: MIGRATE_KEY, value: newIntent(s, uid(), Date.now()) }]);
  try { localStorage.setItem('b2-pending-name', s.name); } catch { /* */ }
  await setSession(null);
}
export async function cancelUpgrade() {
  const b = (await db.meta.get(LOCAL_BACKUP_KEY))?.value as Session | undefined;
  await db.meta.delete(MIGRATE_KEY);
  if (b) await setSession(b);
}

export interface MigrationOffer { id: string; from: string; count: number; userId: string; teamId: string; email: string; teamName: string }
/** O que mostrar na confirmação: de quem são os dados, quantos, e para que conta e equipe vão. */
export async function migrationOffer(): Promise<MigrationOffer | null> {
  const s = getSession(), rev = sessionRev();
  if (s?.mode !== 'cloud' || !s.teamId) return null;
  const it = await offerIntent(db, s, Date.now());
  if (!it || rev !== sessionRev()) return null;
  return { id: it.id, from: it.name, count: it.count, userId: s.userId, teamId: s.teamId, email: s.email || s.name, teamName: s.teamName || '' };
}
/** "Sim": conhece primeiro o que a equipe já tem na nuvem, para não o substituir. Sem rede ou com dúvida, nada passa. */
export async function confirmMigration(o: MigrationOffer): Promise<number> {
  const s = getSession(), alive = aliveSince(sessionRev());
  if (s?.mode !== 'cloud' || s.userId !== o.userId || s.teamId !== o.teamId) throw new OwnershipError('A conta mudou. Nada foi transferido.');
  for (let i = 0; running && i < 150; i++) await new Promise(r => setTimeout(r, 200));
  alive();
  if (running) throw new Error('A sincronização ainda está a decorrer. Tente de novo.');
  running = true;
  try {
    await step('receber', alive, async () => { await pullTeam(await openRun(s, alive), s); });
    const n = await moveLocal(db, o.id, s, Date.now(), uid, alive);
    if (n === null) throw new OwnershipError('O pedido já não é válido. Nada foi transferido.');
    return n;
  } catch (e: any) { throw new Error(traduz(String(e?.message || e))); }
  finally { running = false; scheduleSync(200); }
}
