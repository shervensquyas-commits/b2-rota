import Dexie, { type Table } from 'dexie';
import {canApplyAutomaticPin,canApplyManualEdit,pinAddressKey,samePinIdentity,type PinIdentity} from './geoSafety';
import { OwnershipError, belongs, findProfile, outboxOwner, ownsRec, rememberProfile, reviewConflict, stamp, wipeOwn } from './queueCore';

export type Kind =
  | 'settings' | 'vehicle' | 'supplier' | 'delivery' | 'shift' | 'recebido' | 'expense'
  | 'bill' | 'damage' | 'checklist' | 'plan' | 'profile' | 'routestop';

export interface Base {
  id: string;
  kind: Kind;
  team_id: string;
  updated_at: string;
  deleted?: boolean;
  created_by?: string;
}

export interface LatLng { lat: number; lng: number }
export interface Place extends LatLng { label: string }

export type DeliveryStatus = 'pendente' | 'entregue' | 'falhou';

export interface Delivery extends Base {
  kind: 'delivery';
  date: string;              // dia planejado (YYYY-MM-DD)
  status: DeliveryStatus;
  customer: string;
  phone: string;
  street: string;
  number: string;
  complement: string;
  district: string;
  city: string;
  cep: string;
  lat?: number;
  lng?: number;
  product: string;
  tracking: string;
  supplierId?: string;
  packages: number;
  notes: string;
  seq?: number;              // ordem na rota
  trip?: number;             // viagem (1, 2, 3...)
  doneAt?: string;
  doneBy?: string;
  failReason?: string;
  rescheduledFrom?: string;
  proofId?: string;          // foto da prova (blob local / storage)
  signature?: string;        // dataURL pequeno
  receiver?: string;
  geo?: 'num' | 'interp' | 'rua' | 'cep' | 'manual'; // precisão do ponto no mapa
  legMin?: number;          // previsão: minutos de carro desde a parada anterior (ao otimizar)
  etaMin?: number;          // previsão: minutos desde o início da rota até esta entrega (com paradas)
  planStopMin?: number;     // previsão usada para o tempo na porta
  arrivedAt?: string;       // real: chegou à porta (GPS a menos de ~60 m)
  avisadoEm?: string;       // cliente avisado no WhatsApp
  lugar?: string;           // onde o pacote está no carro
  dica?: string;            // o que saber desta casa na próxima vez
  proofLat?: number; proofLng?: number; proofAcc?: number; // onde estava o celular ao marcar
  etq?: number;             // número escrito no pacote ao carregar (não muda durante o dia)
  returnState?: 'devolver' | 'devolvido'; // devolução à base / transportadora
  returnedAt?: string;
  returnedBy?: string;
}

export interface Supplier extends Base { kind: 'supplier'; name: string; pay: number; payLog?: { until: string; pay: number }[]; color: string; appName?: string; appLink?: string }
export interface Vehicle extends Base { kind: 'vehicle'; model: string; kmPerL: number; plate: string; year: string; fuel: 'gasolina' | 'etanol' | 'flex' | 'diesel'; odometer?: number; nextServiceKm?: number; nextServiceNote?: string; color?: string; body?: 'hatch' | 'sedan' | 'suv' | 'picape' | 'furgao' }
export interface Shift extends Base { kind: 'shift'; date: string; by: string; kmStart?: number; kmEnd?: number; startAt?: string; endAt?: string; pauses?: { from: string; to?: string }[] }
export type ExpenseCat = 'combustivel' | 'manutencao' | 'estacionamento' | 'alimentacao' | 'perda' | 'outros';
export interface Expense extends Base { kind: 'expense'; date: string; cat: ExpenseCat; amount: number; liters?: number; note: string; by: string }
/** Dinheiro que caiu na conta. `ciclo` é o dia do pagamento; podem ser vários (pago em partes). */
export interface Recebido extends Base { kind: 'recebido'; ciclo: string; from: string; to: string; amount: number; date: string; by: string }
export interface Bill extends Base { kind: 'bill'; name: string; amount: number; due: string; paidAt?: string; monthly: boolean }
export type DamageType = 'pneu' | 'arranhao' | 'amassado' | 'vidro' | 'farol' | 'mecanico' | 'outro';
export interface Damage extends Base { kind: 'damage'; type: DamageType; note: string; cost: number; status: 'aberto' | 'resolvido'; date: string; p: [number, number, number]; n: [number, number, number] }
export interface Checklist extends Base { kind: 'checklist'; date: string; by: string; items: Record<string, boolean>; note: string }
export interface Profile extends Base { kind: 'profile'; name: string; photo: string }
export type StopType = 'abastecer' | 'comer' | 'livre';
/** Paragem na rota (não é entrega): abastecer, comer, paragem livre. Fica logo depois da entrega `afterId` (vazio = antes da primeira). */
export interface RouteStop extends Base { kind: 'routestop'; date: string; type: StopType; afterId: string; durMin: number; note: string; doneAt?: string; doneBy?: string }
export interface Plan extends Base { kind: 'plan'; date: string; count: number; startTime: string; notes: string }

export interface Goals {
  profitDay: number; profitWeek: number; profitMonth: number;
  delDay: number; delWeek: number; delMonth: number;
  spendWeek: number; spendMonth: number;
}

export interface Settings extends Base {
  kind: 'settings';
  onboarded: boolean;
  fuelPrice: number;
  fuelRegion: string;
  maintPerKm: number;
  payDefault: number;
  payLog?: { until: string; pay: number }[]; // valores antigos
  payHolidayX?: number;                 // feriado: multiplicador que a equipe definiu
  payDays?: Record<number, number>;     // dia da semana (0=domingo) → multiplicador
  payDates?: Record<string, number>;    // data combinada → multiplicador
  speedKmh: number;
  stopMin: number;
  learnSince?: string;   // aprendizagem do tempo só conta a partir daqui (botão “Recomeçar”)
  detour: number;
  tripCapacity: number;
  endAtBase: boolean;
  autoReorder?: boolean; // reorganiza ao terminar cada entrega (ligado por omissão)
  nearAlert?: boolean;   // avisa ao chegar perto (ligado por omissão)
  base: Place | null;
  goals: Goals;
  hoursPerDay: number;
  daysPerWeek: number;
  minPerHour: number;
  splitMode: 'entregas' | 'metade';
  fuelAuto?: boolean;
  fuelRef?: string;
  payCycle?: 'semanal' | 'mensal';
  payWeekday?: number;
  payMonthDay?: number;
}

export type AnyRec = Recebido | RouteStop | Profile | Delivery | Supplier | Vehicle | Shift | Expense | Bill | Damage | Checklist | Plan | Settings;

// Campos opcionais e sem índice: o esquema continua na versão 1 e as linhas antigas continuam válidas.
/** Envio recusado: continua na fila e volta a tentar depois de `next`. */
export interface Failure { tries?: number; next?: number; err?: string; code?: string }
/** `v` identifica cada gravação; `team`/`by` são a equipe e a conta de quem gravou. `conflict` = chave em `meta` com a versão desta pendência: não segue sozinha. */
export interface Outbox extends Failure { id: string; at: number; v?: string; team?: string; by?: string; conflict?: string }
export interface Meta { key: string; value: any }
export interface BlobRow extends Failure { id: string; blob: Blob; uploaded: boolean; recId: string; teamId?: string; ownerId?: string }

class B2DB extends Dexie {
  recs!: Table<AnyRec, string>;
  outbox!: Table<Outbox, string>;
  meta!: Table<Meta, string>;
  blobs!: Table<BlobRow, string>;
  constructor() {
    super('b2rota');
    this.version(1).stores({
      recs: 'id, kind, [kind+date], updated_at, team_id',
      outbox: 'id, at',
      meta: 'key',
      blobs: 'id, uploaded, recId',
    });
  }
}

export const db = new B2DB();

export function uid(): string {
  if (crypto.randomUUID) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

// ---- sessão ----------------------------------------------------------
export interface Session {
  mode: 'cloud' | 'local';
  userId: string;
  name: string;          // nome de exibição (Bárbara, Beatriz…)
  email?: string;
  teamId: string;
  teamName?: string;
  inviteCode?: string;
}

let current: Session | null = null;
let rev = 0; // sobe a cada troca de conta, equipe ou modo: A → B → A não é a mesma sessão
const listeners = new Set<() => void>();
export function getSession() { return current; }
export function sessionRev() { return rev; }
export const sameIdentity = (a: Session | null, b: Session | null) => a === b || (!!a && !!b && a.mode === b.mode && a.userId === b.userId && a.teamId === b.teamId);
function become(s: Session | null) { if (!sameIdentity(current, s)) rev++; current = s; }
export function onSession(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }
export async function loadSession() {
  const row = await db.meta.get('session');
  become(row?.value ?? null);
  if (current?.mode === 'local') await rememberProfile(db, current).catch(() => {});
  listeners.forEach(f => f());
  return current;
}
export async function setSession(s: Session | null) {
  become(s);
  if (s) await db.meta.put({ key: 'session', value: s });
  else await db.meta.delete('session');
  if (s?.mode === 'local') await rememberProfile(db, s).catch(() => {});
  listeners.forEach(f => f());
}
/** Perfil sem conta já usado neste aparelho com este nome (o modo sem conta não tem senha). */
export const localProfile = (name: string) => findProfile(db, name);
/** Esta aba deixou de ter sessão. Só apaga a sessão guardada se for a mesma: outra aba pode já ter entrado com outra conta. */
export async function dropSession() {
  const me = current; if (!me) return;
  become(null);
  listeners.forEach(f => f());
  await db.transaction('rw', db.meta, async () => {
    if ((await db.meta.get('session'))?.value?.userId === me.userId) await db.meta.delete('session');
  });
}
/** O registo é da equipe da sessão atual (ou, no modo sem conta, deste perfil)? */
export const mine = (r: { team_id: string; created_by?: string }) => !!current && ownsRec(r, current);

// O iPhone às vezes derruba a ligação ao banco quando o app volta de segundo plano. A transação é tudo ou nada: repetir é seguro.
export const bancoCaiu = (e: any) => /in-progress transaction|Connection to Indexed Database server lost|UnknownError|database connection is closing/i.test(`${e?.name} ${e?.message} ${e?.inner?.name || ''}`);
export async function firme<T>(fn: () => PromiseLike<T>, vezes = 3): Promise<T> {
  for (let i = 1; ; i++) try { return await fn(); } catch (e) { if (i >= vezes || !bancoCaiu(e)) throw e; await new Promise(r => setTimeout(r, 250 * i)); }
}
/** Última vez que ESTE celular mexeu numa entrega (o que chega da sincronização não passa por aqui). */
export let mexeuEm = 0;

// ---- escrita ---------------------------------------------------------
let afterWrite: () => void = () => {};
export function setAfterWrite(fn: () => void) { afterWrite = fn; }

function writer(): Session {
  if (!current?.teamId) throw new OwnershipError('Sem sessão: a alteração não foi gravada');
  return current;
}
/** Dentro de uma transação de recs + outbox + meta. Um registo nunca muda de equipe nem, no modo sem conta, de perfil. */
async function write<T extends AnyRec>(rec: any, s: Session, auto: boolean): Promise<T> {
  const id: string = rec.id ?? uid(), cur = await db.recs.get(id), local = s.teamId === 'local';
  if ((cur && !ownsRec(cur, s)) || (rec.team_id && rec.team_id !== s.teamId)) throw new OwnershipError();
  if (local && rec.team_id && rec.created_by && rec.created_by !== s.userId) throw new OwnershipError();
  const created_by = local ? s.userId : rec.created_by ?? (cur ? cur.created_by : s.userId);
  const full = { ...rec, id, team_id: s.teamId, created_by, updated_at: stamp(cur?.updated_at, Date.now()) } as T;
  await db.recs.put(full); if (full.kind === 'delivery') mexeuEm = Date.now();
  await db.outbox.put({ id, at: Date.now(), v: uid(), team: s.teamId, by: s.userId });
  if (!auto) await reviewConflict(db, id, s);
  return full;
}

/** `auto`: alteração feita pelo app, sem a pessoa a ver o registo. Não conta como revisão de um conflito. */
export async function save<T extends AnyRec>(rec: Omit<T, 'team_id' | 'updated_at' | 'id'> & { id?: string }, auto = false): Promise<T> {
  const s = writer();
  rec = { ...rec, id: rec.id ?? uid() }; // o mesmo código se precisar repetir
  const full = await firme(() => db.transaction('rw', db.recs, db.outbox, db.meta, () => write<T>(rec, s, auto)));
  afterWrite();
  return full;
}

export async function patch<T extends AnyRec>(id: string, changes: Partial<T>, auto = false): Promise<void> {
  const s = writer();
  const done = await firme(() => db.transaction('rw', db.recs, db.outbox, db.meta, async () => {
    const cur = await db.recs.get(id);
    if (!cur) return false;
    await write({ ...(cur as any), ...changes }, s, auto);
    return true;
  }));
  if (done) afterWrite();
}

/** Várias mudanças de uma vez: ou ficam todas, ou nenhuma. */
export async function patchMany(list: { id: string; changes: Partial<Delivery> }[]): Promise<void> {
  if (!list.length) return; const s = writer();
  await firme(() => db.transaction('rw', db.recs, db.outbox, db.meta, async () => { for (const x of list) { const cur = await db.recs.get(x.id); if (cur) await write({ ...(cur as any), ...x.changes }, s, false); } }));
  afterWrite();
}

/** Id fixo da sessão (settings:…, vehicle:…, profile:…:nome). Se já for de outro perfil sem conta deste aparelho, usa um próprio. */
export async function fixedId(kind: 'settings' | 'vehicle' | 'profile', name = ''): Promise<string> {
  const s = writer(), id = `${kind}:${s.teamId}${name ? ':' + name : ''}`;
  if (s.teamId !== 'local') return id;
  const cur = await db.recs.get(id);
  return !cur || ownsRec(cur, s) ? id : `${id}:${s.userId}`;
}

/** Guarda a foto de prova já ligada ao registo, à equipe e a quem a tirou. */
export async function addProof(rec: Base, blob: Blob): Promise<string> {
  const s = writer();
  if (!ownsRec(rec, s)) throw new OwnershipError();
  const id = uid();
  await db.blobs.put({ id, blob, uploaded: false, recId: rec.id, teamId: s.teamId, ownerId: s.userId });
  return id;
}

/** Compare-and-set only map fields; an asynchronous lookup must not overwrite manual or changed records. */
export async function patchDeliveryGeoIfCurrent(original:Delivery,point:{lat:number;lng:number;geo:Delivery['geo']},session:PinIdentity,onApplied?:(saved:Delivery)=>void):Promise<boolean>{
  const box:{saved?:Delivery}={}; // versão que ESTA correção gravou: quem calcula a seguir não a confunde com outra
  if(!samePinIdentity(getSession(),session)||!Number.isFinite(point.lat)||!Number.isFinite(point.lng)||Math.abs(point.lat)>90||Math.abs(point.lng)>180)return false;
  const owner=getSession()!, epoch=sessionRev();
  const applied=await firme(()=>db.transaction('rw',db.recs,db.outbox,db.meta,async()=>{
    const record=await db.recs.get(original.id) as Delivery|undefined;
    const pending=await db.outbox.get(original.id);
    if(sessionRev()!==epoch||!samePinIdentity(getSession(),session)||!record||!ownsRec(record,owner)||!ownsRec(original,owner)||pending?.conflict||!canApplyAutomaticPin(record,original,session.teamId))return false;
    box.saved=await write<Delivery>({...record,...point},owner,true);return true;
  }));
  if(applied){if(box.saved)onApplied?.(box.saved);afterWrite();}return applied;
}

/** A ordem calculada já não serve: algo mudou entretanto. Nada foi gravado. */
export class RouteChanged extends Error {
  /** Só mudou a lista: vale a pena calcular outra vez. */ refaz: boolean;
  constructor(m?: string) { super(m || 'As entregas mudaram durante o cálculo. A ordem ficou como estava: tente de novo.'); this.refaz = !m; this.name = 'RouteChanged'; }
}
export type RouteFields = Required<Pick<Delivery, 'seq' | 'trip' | 'legMin' | 'etaMin' | 'planStopMin'>>;
/** `day` = todas as entregas do dia com que se calculou; `before` = rota guardada quando o cálculo começou. */
export interface RouteCommit { owner: Session; epoch: number; date: string; day: Delivery[]; steps: { id: string; fields: RouteFields }[]; cache: { key: string; before: unknown; value: unknown }; allow?: () => boolean }
const sameStop = (a: Delivery, b: Delivery) => a.status === b.status && a.date === b.date && a.lat === b.lat && a.lng === b.lng
  && (b.status !== 'pendente' || (a.updated_at === b.updated_at && a.geo === b.geo && pinAddressKey(a) === pinAddressKey(b)));
/** Grava a ordem inteira, as pendências e a rota guardada, ou nada. Sem rede cá dentro. false = `allow` já não deixa. */
export async function commitRoute(o: RouteCommit): Promise<boolean> {
  let held = false;
  const check = () => {
    if (o.allow && !o.allow()) { held = true; throw new RouteChanged(); }
    if (rev !== o.epoch || !sameIdentity(current, o.owner)) throw new RouteChanged('A conta mudou durante o cálculo. A ordem não foi gravada.');
  };
  try {
    check();
    await db.transaction('rw', db.recs, db.outbox, db.meta, async () => {
      check();
      const s = writer(), day = new Map(o.day.map(d => [d.id, d]));
      if (JSON.stringify((await db.meta.get(o.cache.key))?.value ?? null) !== JSON.stringify(o.cache.before ?? null)) throw new RouteChanged();
      const now = (await db.recs.where('[kind+date]').equals(['delivery', o.date]).toArray()).filter(r => !r.deleted && ownsRec(r, s)) as Delivery[];
      if (now.length !== day.size || now.some(r => !day.has(r.id) || !sameStop(r, day.get(r.id)!))) throw new RouteChanged();
      const fresh = new Map(now.map(r => [r.id, r]));
      if (new Set(o.steps.map(x => x.id)).size !== o.steps.length) throw new RouteChanged();
      for (const x of o.steps) {
        const rec = fresh.get(x.id), box = await db.outbox.get(x.id);
        if (rec?.status !== 'pendente') throw new RouteChanged();
        if (box?.conflict) throw new RouteChanged('Há uma entrega em conflito nesta rota. Reveja-a antes de refazer a ordem.');
        if (box && !belongs(outboxOwner(box, rec), s)) throw new RouteChanged('Há uma alteração de outra conta por enviar nesta rota. A ordem ficou como estava.');
      }
      for (const x of o.steps) await write<Delivery>({ ...fresh.get(x.id)!, ...x.fields }, s, true);
      await db.meta.put({ key: o.cache.key, value: o.cache.value });
      check();
    });
  } catch (e) { if (held) return false; throw e; }
  afterWrite();
  return true;
}

type DeliveryEditable=Pick<Delivery,'date'|'customer'|'phone'|'street'|'number'|'complement'|'district'|'city'|'cep'|'product'|'tracking'|'supplierId'|'packages'|'notes'|'lat'|'lng'|'geo'>;
/** Reject a stale form rather than restoring old order, status, proof or account identity. */
export async function editDeliveryIfCurrent(original:Delivery,fields:DeliveryEditable,session:PinIdentity):Promise<Delivery|null>{
 if(!samePinIdentity(getSession(),session))return null;
 const owner=getSession()!,epoch=sessionRev();
 const rec=await db.transaction('rw',db.recs,db.outbox,db.meta,async()=>{
   const record=await db.recs.get(original.id) as Delivery|undefined;
   if(sessionRev()!==epoch||!samePinIdentity(getSession(),session)||!record||!ownsRec(record,owner)||!ownsRec(original,owner)||!canApplyManualEdit(record,original,session.teamId))return null;
   return write<Delivery>({...record,...fields},owner,false);
 });
 if(rec)afterWrite();return rec;
}
export async function remove(id: string) {
  const cur = await db.recs.get(id);
  if (!cur) return;
  await save({ ...(cur as any), deleted: true });
}

export async function all<T extends AnyRec>(kind: T['kind']): Promise<T[]> {
  const rows = await db.recs.where('kind').equals(kind).toArray();
  return rows.filter(r => !r.deleted && mine(r)) as T[];
}

export async function byDate<T extends AnyRec>(kind: T['kind'], from: string, to: string): Promise<T[]> {
  const rows = await db.recs.where('[kind+date]').between([kind, from], [kind, to], true, true).toArray();
  return rows.filter(r => !r.deleted && mine(r)) as T[];
}

/** Limpa só a cópia da sessão atual (regras em wipeOwn). Sem sessão, não apaga nada. */
export async function wipeLocal() {
  if (current) await wipeOwn(db, current);
}
