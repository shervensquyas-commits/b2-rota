import Dexie, { type Table } from 'dexie';

export type Kind =
  | 'settings' | 'vehicle' | 'supplier' | 'delivery' | 'shift' | 'expense'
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
  returnState?: 'devolver' | 'devolvido'; // devolução à base / transportadora
  returnedAt?: string;
  returnedBy?: string;
}

export interface Supplier extends Base { kind: 'supplier'; name: string; pay: number; payLog?: { until: string; pay: number }[]; color: string; appName?: string; appLink?: string }
export interface Vehicle extends Base { kind: 'vehicle'; model: string; kmPerL: number; plate: string; year: string; fuel: 'gasolina' | 'etanol' | 'flex' | 'diesel'; odometer?: number; nextServiceKm?: number; nextServiceNote?: string; color?: string; body?: 'hatch' | 'sedan' | 'suv' | 'picape' | 'furgao' }
export interface Shift extends Base { kind: 'shift'; date: string; by: string; kmStart?: number; kmEnd?: number; startAt?: string; endAt?: string; pauses?: { from: string; to?: string }[] }
export type ExpenseCat = 'combustivel' | 'manutencao' | 'estacionamento' | 'alimentacao' | 'perda' | 'outros';
export interface Expense extends Base { kind: 'expense'; date: string; cat: ExpenseCat; amount: number; liters?: number; note: string; by: string }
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

export type AnyRec = RouteStop | Profile | Delivery | Supplier | Vehicle | Shift | Expense | Bill | Damage | Checklist | Plan | Settings;

export interface Outbox { id: string; at: number }
export interface Meta { key: string; value: any }
export interface BlobRow { id: string; blob: Blob; uploaded: boolean; recId: string }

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
const listeners = new Set<() => void>();
export function getSession() { return current; }
export function onSession(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }
export async function loadSession() {
  const row = await db.meta.get('session');
  current = row?.value ?? null;
  listeners.forEach(f => f());
  return current;
}
export async function setSession(s: Session | null) {
  current = s;
  if (s) await db.meta.put({ key: 'session', value: s });
  else await db.meta.delete('session');
  listeners.forEach(f => f());
}

// ---- escrita ---------------------------------------------------------
let afterWrite: () => void = () => {};
export function setAfterWrite(fn: () => void) { afterWrite = fn; }

export async function save<T extends AnyRec>(rec: Omit<T, 'team_id' | 'updated_at' | 'id'> & { id?: string }): Promise<T> {
  const s = getSession();
  const full = {
    ...rec,
    id: rec.id ?? uid(),
    team_id: s?.teamId ?? 'local',
    created_by: (rec as any).created_by ?? s?.userId,
    updated_at: new Date().toISOString(),
  } as unknown as T;
  await db.transaction('rw', db.recs, db.outbox, async () => {
    await db.recs.put(full);
    await db.outbox.put({ id: full.id, at: Date.now() });
  });
  afterWrite();
  return full;
}

export async function patch<T extends AnyRec>(id: string, changes: Partial<T>): Promise<void> {
  const cur = await db.recs.get(id);
  if (!cur) return;
  await save({ ...(cur as any), ...changes });
}

export async function remove(id: string) {
  const cur = await db.recs.get(id);
  if (!cur) return;
  await save({ ...(cur as any), deleted: true });
}

export async function all<T extends AnyRec>(kind: T['kind']): Promise<T[]> {
  const rows = await db.recs.where('kind').equals(kind).toArray();
  return rows.filter(r => !r.deleted) as T[];
}

export async function byDate<T extends AnyRec>(kind: T['kind'], from: string, to: string): Promise<T[]> {
  const rows = await db.recs.where('[kind+date]').between([kind, from], [kind, to], true, true).toArray();
  return rows.filter(r => !r.deleted) as T[];
}

export async function wipeLocal() {
  await db.transaction('rw', db.recs, db.outbox, db.meta, db.blobs, async () => {
    await db.recs.clear(); await db.outbox.clear(); await db.blobs.clear();
    const keep = await db.meta.get('ui');
    await db.meta.clear();
    if (keep) await db.meta.put(keep);
  });
}
