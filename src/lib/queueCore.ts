// Isolamento da fila, dos registos e das fotos por equipe e conta, sobre o banco local v1 (sem mudar o esquema).
// Sem imports em runtime de propósito: qa/queue-isolation.test.mjs corre este ficheiro em Node, sem rede e sem banco.
import type { AnyRec, BlobRow, Outbox, Session } from './db';

export type Ident = Pick<Session, 'userId' | 'teamId'>;
type Reply = { error: any };
export interface CoreDb { recs: any; outbox: any; blobs: any; meta: any; transaction: any }
/** Uma ida ao servidor. As três chamadas de rede usam o token da conta que abriu a ida, nunca o da conta que entrou depois. */
export interface Run {
  db: CoreDb;
  now: () => number;
  /** Lança SessionChanged se a sessão já não for a que abriu esta ida (mesmo que A tenha saído e voltado). */
  alive: () => void;
  members: () => Promise<Set<string>>;
  /** `data`: id e updated_at que ficaram no servidor. Com `data`, só conta como aceite a versão exata. */
  send: (rows: any[]) => Promise<Reply & { data?: any[] | null }>;
  page: (since: string) => Promise<Reply & { data: any[] | null }>;
  upload: (path: string, blob: Blob) => Promise<Reply>;
  report: (where: string, e: unknown) => void;
}

export const PAGE = 500;
export const BATCH = 200;
const MAX_WAIT = 3600_000;
const EPOCH = '1970-01-01T00:00:00Z';
/** Cursor novo: versões antigas apagavam registos e deixavam o cursor `pull:`, por isso cada equipe recebe tudo de novo uma vez. */
export const cursorKey = (team: string) => 'pull2:' + team;

export class SessionChanged extends Error {
  constructor() { super('A sessão mudou durante a sincronização'); this.name = 'SessionChanged'; }
}
export class OwnershipError extends Error {
  constructor(m = 'Este registo pertence a outra equipe') { super(m); this.name = 'OwnershipError'; }
}

// ---- erros -----------------------------------------------------------
export type ErrKind = 'sessao' | 'rede' | 'auth' | 'limite' | 'acesso' | 'servidor' | 'registo';
export function classify(e: any): ErrKind {
  if (e?.name === 'SessionChanged') return 'sessao';
  const msg = String(e?.message || e || ''), code = String(e?.code || ''), st = Number(e?.statusCode || e?.status || 0);
  if (e?.name === 'AuthRetryableFetchError' || (!/^57/.test(code) && /failed to fetch|networkerror|load failed|network request failed|fetch failed|timed? ?out|aborted|sem liga/i.test(msg))) return 'rede';
  if (st === 401 || /^PGRST30[0-3]$/.test(code) || /jwt|token.*expired|"?exp"? claim|refresh token|session.*missing/i.test(msg)) return 'auth';
  if (st === 429 || /too many requests|rate limit/i.test(msg)) return 'limite';
  if (code === '42501' || st === 403 || /row-level security|permission denied/i.test(msg)) return 'acesso';
  if (st === 408 || st >= 500 || /^(08|40|53|55|57|58)[0-9A-Z]{3}$/.test(code)) return 'servidor';
  return 'registo';
}
/** Não é defeito do registo: para a ida e deixa a fila como está. */
const stopsRun = (k: ErrKind) => k === 'sessao' || k === 'rede' || k === 'auth' || k === 'limite';
export const backoff = (tries: number) => Math.min(15000 * 2 ** Math.max(0, tries - 1), MAX_WAIT);
const failure = (prev: { tries?: number }, e: any, now: number) => {
  const tries = (prev.tries || 0) + 1;
  return { tries, next: now + backoff(tries), code: classify(e), err: String(e?.message || e).slice(0, 300) };
};
// relógio que andou para trás não pode prender a fila
const due = (x: { next?: number }, now: number) => !x.next || x.next <= now || x.next - now > MAX_WAIT;

/** Carimbo sempre maior do que o da versão editada: relógio atrasado não faz o servidor ignorar a alteração. */
export const stamp = (prev: string | undefined, now: number) => new Date(Math.max(now, (Date.parse(prev || '') || 0) + 1)).toISOString();

// ---- dono ------------------------------------------------------------
/** `by` vazio = gravado por uma versão antiga: sabe-se a equipe, não a pessoa. null = dono desconhecido, fica guardado e não segue. */
export type Owner = { team: string; by?: string } | null;
/** No modo sem conta todos os perfis têm a equipe "local": aí quem separa é o autor do registo. */
const LOCAL = 'local';
export const ownsRec = (r: { team_id: string; created_by?: string }, s: Ident) => !!s.teamId && r.team_id === s.teamId && (s.teamId !== LOCAL || (!!s.userId && r.created_by === s.userId));
export function outboxOwner(b: Outbox, rec: AnyRec | undefined): Owner {
  if (!rec?.team_id || (b.team && b.team !== rec.team_id)) return null;
  if (rec.team_id === LOCAL) return !rec.created_by || (b.by && b.by !== rec.created_by) ? null : { team: LOCAL, by: rec.created_by };
  return { team: rec.team_id, by: b.by };
}
/** Foto antiga: só uma ligação nos dois sentidos (foto → registo e registo → foto), e única, prova a equipe. */
export function blobOwner(b: Pick<BlobRow, 'id' | 'recId' | 'teamId' | 'ownerId'>, rec: AnyRec | undefined, linked: AnyRec[]): Owner {
  if (b.teamId) {
    if (rec && rec.team_id !== b.teamId) return null;
    if (b.teamId === LOCAL && (!b.ownerId || (rec && rec.created_by !== b.ownerId))) return null;
    return { team: b.teamId, by: b.ownerId };
  }
  const r = linked.length === 1 && linked[0].id === b.recId ? linked[0] : null;
  if (!r?.team_id) return null;
  return r.team_id !== LOCAL ? { team: r.team_id } : r.created_by ? { team: LOCAL, by: r.created_by } : null;
}
export const belongs = (o: Owner, s: Ident) => !!o && !!s.teamId && o.team === s.teamId && (o.by ? o.by === s.userId : s.teamId !== LOCAL);

async function blobOwners(db: CoreDb, rows: BlobRow[]): Promise<Owner[]> {
  if (!rows.length) return [];
  const recs = (await db.recs.bulkGet(rows.map(b => b.recId || ''))) as (AnyRec | undefined)[];
  const linked = new Map<string, AnyRec[]>();
  if (rows.some(b => !b.teamId)) for (const r of (await db.recs.where('kind').equals('delivery').toArray()) as any[]) {
    if (r.proofId) linked.set(r.proofId, [...(linked.get(r.proofId) || []), r]);
  }
  return rows.map((b, i) => blobOwner(b, recs[i], linked.get(b.id) || []));
}
/** A foto guardada neste aparelho, só se for da equipe da sessão (a equipe partilha as provas, como no servidor) ou do próprio perfil sem conta. */
export async function localProof(db: CoreDb, id: string, s: Ident): Promise<BlobRow | null> {
  const b = (await db.blobs.get(id)) as BlobRow | undefined;
  if (!b || !s.teamId) return null;
  const [o] = await blobOwners(db, [b]);
  return o?.team === s.teamId && (s.teamId !== LOCAL || belongs(o, s)) ? b : null;
}

// ---- conflitos -------------------------------------------------------
/** Conflitos por rever, por equipe. O original e a versão da nuvem ficam em `key` e nunca são apagados, mesmo depois de revistos. */
export interface ConflictRef { key: string; id: string; by?: string; label: string }
const conflictsKey = (team: string) => 'conflitos:' + team;
const conflictLabel = (r: any) => (r.kind === 'delivery' ? [r.street, r.number].filter(Boolean).join(', ') || r.customer || 'entrega'
  : ({ settings: 'configurações', vehicle: 'carro', supplier: 'empresa', shift: 'turno', expense: 'despesa', bill: 'conta', damage: 'avaria', plan: 'plano do dia', profile: 'perfil', routestop: 'paragem' } as Record<string, string>)[r.kind] || 'registo');
/** A pessoa voltou a editar o registo: o aviso sai, as duas versões continuam guardadas. Dentro de uma transação com `meta`. */
export async function reviewConflict(db: Pick<CoreDb, 'meta'>, id: string, s: Ident) {
  const key = conflictsKey(s.teamId), list = ((await db.meta.get(key))?.value || []) as ConflictRef[];
  const left = list.filter(c => c.id !== id || (!!c.by && c.by !== s.userId));
  if (left.length !== list.length) await db.meta.put({ key, value: left });
}

// ---- estado ----------------------------------------------------------
/**
 * pending/failed/conflicts = desta conta. held = só a contagem do que está guardado à parte: sem dono conhecido
 * e, no modo sem conta, de outro perfil deste aparelho.
 */
export async function survey(db: CoreDb, s: Ident) {
  const box = (await db.outbox.toArray()) as Outbox[];
  const recs = (await db.recs.bulkGet(box.map(b => b.id))) as (AnyRec | undefined)[];
  const photos = ((await db.blobs.toArray()) as BlobRow[]).filter(b => !b.uploaded);
  const all: { x: Outbox | BlobRow; o: Owner }[] = [
    ...box.map((x, i) => ({ x, o: outboxOwner(x, recs[i]) })),
    ...(await blobOwners(db, photos)).map((o, i) => ({ x: photos[i], o })),
  ];
  const own = all.filter(a => belongs(a.o, s)), bad = own.filter(a => a.x.tries);
  const apart = all.filter(a => !a.o || (s.teamId === LOCAL && a.o.team === LOCAL && !belongs(a.o, s))).length;
  const reports = (((await db.meta.get(REPORT_KEY))?.value || []) as any[]).filter(r => !r?._q?.userId && r?.kind !== 'auto').length;
  const conflicts = (((await db.meta.get(conflictsKey(s.teamId)))?.value || []) as ConflictRef[]).filter(c => !c.by || c.by === s.userId);
  return { pending: own.length, failed: bad.length, held: apart + reports, conflicts: conflicts.length, conflict: conflicts[0]?.label, error: bad[0]?.x.err };
}

// ---- enviar ----------------------------------------------------------
export async function pushTeam(c: Run, s: Ident) {
  const { db } = c, tried = new Set<string>(), out = { sent: 0, failed: 0 };
  const token = (b: Outbox) => `${b.id}|${b.at}|${b.v || ''}`;
  // só sai da fila a versão que o servidor aceitou, e só enquanto a sessão for a mesma
  const ack = (list: Outbox[]) => db.transaction('rw', db.outbox, async () => {
    c.alive();
    for (const b of list) {
      const cur = (await db.outbox.get(b.id)) as Outbox | undefined;
      c.alive();
      if (cur && !cur.conflict && token(cur) === token(b)) await db.outbox.delete(b.id);
    }
  }).then(() => { out.sent += list.length; });
  const keep = async (b: Outbox, kind: string, e: any, quiet = false) => {
    c.alive(); out.failed++; if (!quiet) c.report('registo ' + kind, e);
    await db.transaction('rw', db.outbox, async () => {
      const cur = (await db.outbox.get(b.id)) as Outbox | undefined;
      c.alive();
      if (cur && token(cur) === token(b)) await db.outbox.put({ ...cur, ...failure(cur, e, c.now()) });
    });
  };
  // o servidor responde "sem erro" mesmo quando ignora uma versão mais antiga do que a dele: isso não é confirmação
  const settle = async (items: { b: Outbox; row: any }[], data: any[] | null | undefined) => {
    const kept = (x: { row: any }) => Array.isArray(data) && data.some(d => d?.id === x.row.id && Date.parse(d.updated_at) === Date.parse(x.row.updated_at));
    await ack(items.filter(kept).map(x => x.b));
    for (const x of items) if (!kept(x)) await keep(x.b, x.row.kind, { message: 'A versão enviada não foi confirmada pelo servidor' }, true);
  };
  let members: Set<string> | null = null;
  for (;;) {
    c.alive();
    const now = c.now();
    const box = ((await db.outbox.orderBy('at').toArray()) as Outbox[])
      .filter(b => !b.conflict && !tried.has(token(b)) && due(b, now) && (!b.team || b.team === s.teamId) && (!b.by || b.by === s.userId)).slice(0, BATCH);
    if (!box.length) return out;
    box.forEach(b => tried.add(token(b)));
    const recs = (await db.recs.bulkGet(box.map(b => b.id))) as (AnyRec | undefined)[];
    // de outra equipe ou sem registo: fica na fila, sem ser enviado nem apagado
    const mine = box.map((b, i) => ({ b, r: recs[i] as any })).filter(x => belongs(outboxOwner(x.b, x.r), s));
    if (!mine.length) continue;
    c.alive();
    if (!members) {
      members = await c.members();
      c.alive();
      if (!members.has(s.userId)) throw Object.assign(new Error('Esta conta não tem acesso à equipe'), { code: '42501' });
    }
    const known = members;
    const items = mine.map(({ b, r }) => {
      const { id, kind, team_id, updated_at, deleted, created_by, ...data } = r;
      // autor que não é da equipe (ex.: modo sem conta) segue vazio: quem envia não passa a ser o autor
      return { b, row: { id, kind, team_id, updated_at, deleted: !!deleted, data, created_by: created_by && known.has(created_by) ? created_by : null } };
    });
    const { error, data } = await c.send(items.map(x => x.row));
    c.alive();
    if (!error) { await settle(items, data); continue; }
    if (stopsRun(classify(error))) throw error;
    if (items.length === 1) { await keep(items[0].b, items[0].row.kind, error); continue; }
    // um registo com problema não trava os outros: um a um, confirmando cada um na hora
    c.report('enviar-lote', error);
    let ok = 0, refused = 0;
    for (const { b, row } of items) {
      c.alive();
      const { error: e1, data: d1 } = await c.send([row]);
      c.alive();
      if (!e1) { ok++; await settle([{ b, row }], d1); continue; }
      const k = classify(e1);
      if (stopsRun(k)) throw e1;
      await keep(b, row.kind, e1);
      // tudo recusado: é o acesso ou o servidor. Para aqui; os já tentados esperam e os seguintes têm vez depois
      if (!ok && (k === 'acesso' || k === 'servidor') && ++refused >= 3) throw e1;
    }
  }
}

// ---- fotos de prova --------------------------------------------------
export async function uploadPhotos(c: Run, s: Ident) {
  const { db } = c, out = { sent: 0, failed: 0 };
  c.alive();
  const rows = ((await db.blobs.toArray()) as BlobRow[]).filter(b => !b.uploaded && due(b, c.now()));
  const owners = await blobOwners(db, rows);
  const write = (id: string, change: (cur: BlobRow) => BlobRow) => db.transaction('rw', db.blobs, async () => {
    const cur = (await db.blobs.get(id)) as BlobRow | undefined;
    c.alive();
    if (cur) await db.blobs.put(change(cur));
  });
  for (let i = 0; i < rows.length; i++) {
    const b = rows[i], o = owners[i];
    if (!o || !belongs(o, s)) continue;
    c.alive();
    const { error } = await c.upload(`${o.team}/${b.id}.jpg`, b.blob);
    c.alive();
    if (error && !/already exists/i.test(String(error.message))) {
      if (stopsRun(classify(error))) throw error;
      out.failed++; c.report('foto', error);
      await write(b.id, cur => ({ ...cur, ...failure(cur, error, c.now()) }));
      continue;
    }
    await write(b.id, cur => {
      const { tries, next, err, code, ...rest } = cur;
      return { ...rest, uploaded: true, teamId: o.team };
    });
    out.sent++;
  }
  return out;
}

// ---- receber ---------------------------------------------------------
export async function pullTeam(c: Run, s: Ident) {
  const { db } = c, key = cursorKey(s.teamId);
  let saved: string | null = (await db.meta.get(key))?.value ?? null, got = 0;
  for (;;) {
    c.alive();
    const { data, error } = await c.page(saved ?? EPOCH);
    c.alive();
    if (error) throw error;
    if (!data || !data.length) return got;
    const last: string = data[data.length - 1].server_updated_at;
    const applied = await db.transaction('rw', db.recs, db.outbox, db.meta, async () => {
      // outra aba avançou, ou a cópia local foi limpa entretanto: não mexe no cursor
      if (((await db.meta.get(key))?.value ?? null) !== saved) return false;
      for (const row of data) {
        c.alive();
        if (row.team_id !== s.teamId) continue;
        const local = (await db.recs.get(row.id)) as AnyRec | undefined;
        if (local) {
          if (local.team_id !== s.teamId) continue; // o mesmo id guardado para outra conta: nunca é substituído
          const mine = Date.parse(local.updated_at) || 0, theirs = Date.parse(row.updated_at) || 0;
          const pending = (await db.outbox.get(row.id)) as Outbox | undefined;
          if (mine > theirs || (pending && mine === theirs)) continue;
          // conflito: o ecrã mostra a versão da nuvem; a daqui fica guardada, a pendência presa a ela e fora do envio
          if (pending && !pending.conflict) {
            const ref: ConflictRef = { key: `conflito:${s.teamId}:${row.id}:${local.updated_at}`, id: row.id, by: pending.by, label: conflictLabel(local) };
            await db.meta.put({ key: ref.key, value: { at: c.now(), local, remote: row, by: pending.by } });
            const list = ((await db.meta.get(conflictsKey(s.teamId)))?.value || []) as ConflictRef[];
            await db.meta.put({ key: conflictsKey(s.teamId), value: [...list.filter(x => x.key !== ref.key), ref] });
            const { tries, next, err, code, ...entry } = pending;
            await db.outbox.put({ ...entry, conflict: ref.key });
          }
        }
        await db.recs.put({ ...(row.data || {}), id: row.id, kind: row.kind, team_id: row.team_id, updated_at: row.updated_at, deleted: row.deleted, created_by: row.created_by });
      }
      c.alive();
      await db.meta.put({ key, value: last });
      return true;
    });
    if (!applied) return got;
    got += data.length; saved = last;
    if (data.length < PAGE) return got;
  }
}

// ---- "só neste aparelho" → conta: só com pedido e confirmação -----------
export const MIGRATE_KEY = 'migrate-from-local';
export const LOCAL_BACKUP_KEY = 'local-session-backup';
export const INTENT_TTL = 24 * 3600_000;
/** Nasce no modo sem conta (`local` = quem pediu) e prende-se à primeira conta a que é proposto. O valor antigo (só uma data) não autoriza nada. */
export interface Intent { v: 2; id: string; local: string; name: string; at: number; target?: Ident }
export const newIntent = (p: Pick<Session, 'userId' | 'name'>, id: string, now: number): Intent => ({ v: 2, id, local: p.userId, name: p.name, at: now });
function usable(it: any, who: Ident, now: number): it is Intent {
  if (!it || it.v !== 2 || !it.id || !it.local || !(now >= it.at && now - it.at <= INTENT_TTL)) return false;
  if (!who.userId || !who.teamId || who.teamId === 'local') return false;
  return !it.target || (it.target.userId === who.userId && it.target.teamId === who.teamId);
}
const localOf = async (db: CoreDb, person: string) => ((await db.recs.where('team_id').equals('local').toArray()) as AnyRec[]).filter(r => r.created_by === person);

export async function offerIntent(db: CoreDb, who: Ident, now: number): Promise<(Intent & { count: number }) | null> {
  return db.transaction('rw', db.recs, db.meta, async () => {
    const it = (await db.meta.get(MIGRATE_KEY))?.value;
    if (!usable(it, who, now)) return null;
    const count = (await localOf(db, it.local)).length;
    if (!count) return null;
    const bound: Intent = { ...it, target: { userId: who.userId, teamId: who.teamId } };
    await db.meta.put({ key: MIGRATE_KEY, value: bound });
    return { ...bound, count };
  });
}
/** Registos, fila, fotos e o próprio pedido mudam na mesma transação. null = não autorizado, nada mudou. */
export async function moveLocal(db: CoreDb, intentId: string, who: Ident, now: number, ver: () => string, alive: () => void): Promise<number | null> {
  return db.transaction('rw', db.recs, db.outbox, db.blobs, db.meta, async () => {
    const it = (await db.meta.get(MIGRATE_KEY))?.value;
    if (!usable(it, who, now) || it.id !== intentId || !it.target) return null;
    const pend = ((await db.blobs.toArray()) as BlobRow[]).filter(b => !b.uploaded);
    const owners = await blobOwners(db, pend);
    const moved = new Map<string, string>();
    for (const r of await localOf(db, it.local)) {
      alive();
      // ids fixos como settings:local / vehicle:local passam a ser da equipe
      // (o segundo perfil do aparelho usa settings:local:<perfil>)
      const fixed = /^(settings|vehicle):local:/.test(r.id) ? r.id.split(':')[0] + ':local' : r.id.endsWith(':' + it.local) ? r.id.slice(0, -it.local.length - 1) : r.id;
      const id = fixed.replace(/(^|:)local(:|$)/, `$1${who.teamId}$2`);
      if (id !== r.id) {
        if (await db.recs.get(id)) continue; // a equipe já tem o dela: não o substitui, e o local fica guardado
        await db.recs.delete(r.id); await db.outbox.delete(r.id);
      }
      await db.recs.put({ ...r, id, team_id: who.teamId, created_by: who.userId, updated_at: stamp(r.updated_at, now) });
      await db.outbox.put({ id, at: now, v: ver(), team: who.teamId, by: who.userId });
      moved.set(r.id, id);
    }
    for (let i = 0; i < pend.length; i++) {
      const to = moved.get(pend[i].recId);
      if (to && owners[i]?.team === 'local') await db.blobs.put({ ...pend[i], recId: to, teamId: who.teamId, ownerId: who.userId });
    }
    alive();
    await db.meta.delete(MIGRATE_KEY);
    if ((await db.meta.get(LOCAL_BACKUP_KEY))?.value?.userId === it.local) await db.meta.delete(LOCAL_BACKUP_KEY);
    return moved.size;
  });
}

// ---- perfis sem conta ------------------------------------------------
export const PROFILES_KEY = 'local-profiles';
/** Guarda quem usa o modo sem conta, para a mesma pessoa voltar ao próprio perfil depois de sair. */
export async function rememberProfile(db: CoreDb, s: Session) {
  if (s.mode !== 'local' || !s.userId) return;
  await db.transaction('rw', db.meta, async () => {
    const list = ((await db.meta.get(PROFILES_KEY))?.value || []) as Session[];
    if (list.some(p => p.userId === s.userId && p.name === s.name)) return;
    await db.meta.put({ key: PROFILES_KEY, value: [...list.filter(p => p.userId !== s.userId), s] });
  });
}
/** O perfil com este nome, se houver só um. */
export async function findProfile(db: CoreDb, name: string): Promise<Session | null> {
  const same = (((await db.meta.get(PROFILES_KEY))?.value || []) as Session[]).filter(p => p.name.trim().toLowerCase() === name.trim().toLowerCase());
  return same.length === 1 ? same[0] : null;
}

// ---- relatórios de rota em fila --------------------------------------
export const REPORT_KEY = 'report-queue';
type Who = Pick<Session, 'mode' | 'userId' | 'teamId'>;
/** `_q` é só deste aparelho: nunca segue para o servidor. */
const ownReport = (r: any, s: Who) => !!r?._q?.userId && r._q.mode === s.mode && r._q.userId === s.userId && r._q.teamId === s.teamId;
export async function enqueueReport(db: CoreDb, body: any, s: Who | null, id: string) {
  await db.transaction('rw', db.meta, async () => {
    let q = ((await db.meta.get(REPORT_KEY))?.value || []) as any[];
    q = [...q, s ? { ...body, _q: { id, mode: s.mode, userId: s.userId, teamId: s.teamId } } : body];
    // só os números automáticos desta conta têm limite; relatórios feitos à mão e os de outras contas nunca caem
    const autos = q.filter(r => r?.kind === 'auto' && !!s && ownReport(r, s)), drop = new Set(autos.slice(0, Math.max(0, autos.length - 30)));
    await db.meta.put({ key: REPORT_KEY, value: q.filter(r => !drop.has(r)) });
  });
}
/** Envia só os relatórios desta conta, um a um. Sai da fila apenas o que foi aceite, enquanto a sessão for a mesma. Os antigos, sem dono, ficam. */
export async function flushReportQueue(c: { db: CoreDb; now: () => number; alive: () => void; post: (body: any) => Promise<void> }, s: Who) {
  const read = async () => ((await c.db.meta.get(REPORT_KEY))?.value || []) as any[];
  const change = (id: string, f: (r: any) => any[]) => c.db.transaction('rw', c.db.meta, async () => {
    const q = await read();
    c.alive();
    await c.db.meta.put({ key: REPORT_KEY, value: q.flatMap(r => (r?._q?.id === id ? f(r) : [r])) });
  });
  const ids = (await read()).filter(r => ownReport(r, s) && due(r._q, c.now())).map(r => r._q.id as string);
  let sent = 0;
  for (const id of ids) {
    const item = (await read()).find(r => r?._q?.id === id);
    c.alive();
    if (!item) continue; // outra aba já o enviou
    const { _q, ...body } = item;
    try { await c.post(body); } catch (e) {
      c.alive();
      if (stopsRun(classify(e))) return sent;
      await change(id, r => [{ ...r, _q: { ...r._q, ...failure(r._q, e, c.now()) } }]);
      continue;
    }
    c.alive();
    await change(id, () => []);
    sent++;
  }
  return sent;
}

// ---- limpar ----------------------------------------------------------
/** Limpa a cópia da sessão atual. Na nuvem fica o que ainda não foi enviado; dados de outras contas e itens sem dono ficam sempre. */
export async function wipeOwn(db: CoreDb, s: Pick<Session, 'mode' | 'userId' | 'teamId'>) {
  if (!s.teamId) return;
  const cloud = s.mode === 'cloud';
  await db.transaction('rw', db.recs, db.outbox, db.blobs, db.meta, async () => {
    const blobs = (await db.blobs.toArray()) as BlobRow[], owners = await blobOwners(db, blobs);
    const goneBlobs = blobs.filter((b, i) => (cloud ? owners[i]?.team === s.teamId && b.uploaded : belongs(owners[i], s))).map(b => b.id);
    const keep = new Set<string>();
    // no modo sem conta sai só o que é deste perfil; o de outro perfil e o sem autor ficam
    for (const b of (await db.outbox.toArray()) as Outbox[]) if (cloud || (b.by && b.by !== s.userId)) keep.add(b.id);
    if (cloud) for (const b of blobs) if (!b.uploaded) keep.add(b.recId); // é o registo que diz de quem é a foto
    const gone = ((await db.recs.where('team_id').equals(s.teamId).toArray()) as AnyRec[]).filter(r => ownsRec(r, s) && !keep.has(r.id)).map(r => r.id);
    await db.recs.bulkDelete(gone);
    if (!cloud) await db.outbox.bulkDelete(gone);
    await db.blobs.bulkDelete(goneBlobs);
    for (const m of (await db.meta.toArray()) as { key: string; value: any }[]) {
      const [kind, owner, profile] = m.key.split(':');
      if (!cloud && (m.key === REPORT_KEY || m.key === PROFILES_KEY) && Array.isArray(m.value)) {
        const left = m.value.filter((x: any) => (m.key === REPORT_KEY ? !ownReport(x, s) : x?.userId !== s.userId));
        if (left.length !== m.value.length) await db.meta.put({ ...m, value: left });
        continue;
      }
      const own = m.key === 'session' ? m.value?.userId === s.userId
        : kind === 'route' && !cloud ? owner === s.teamId && profile === s.userId
        : ['pull', 'pull2', 'route', 'fuel-check'].includes(kind) ? owner === s.teamId
        : kind === 'recados' ? owner === s.userId
        : ['geo8', 'cepq', 'here'].includes(kind); // moradas e posição em cache: voltam a ser obtidas
      if (own) await db.meta.delete(m.key);
    }
  });
}
