import { payRate } from './pay';
import type { Bill, Delivery, Expense, Settings, Shift, Supplier, Vehicle, Damage } from './db';
import { addDays, daysBetween, monthRange, parseIso, sum, today, weekRange } from './format';

// sem metas inventadas: cada pessoa define as suas (0 = ainda não definida)
export const DEFAULT_GOALS = {
  profitDay: 0, profitWeek: 0, profitMonth: 0,
  delDay: 0, delWeek: 0, delMonth: 0,
  spendWeek: 0, spendMonth: 0,
};

// só faz previsões quando já há trabalho real registado (2+ dias com entregas feitas)
export function hasHistory(c: { deliveries: Delivery[] }) {
  return new Set(c.deliveries.filter(d => d.status === 'entregue').map(d => d.date)).size >= 2;
}

export function defaultSettings(teamId: string): Omit<Settings, 'updated_at'> {
  return {
    id: 'settings:' + teamId, kind: 'settings', team_id: teamId, onboarded: false,
    fuelPrice: 6.52, fuelRegion: 'Três Lagoas', maintPerKm: 0.25, payDefault: 3,
    speedKmh: 28, stopMin: 4, detour: 1.3, tripCapacity: 80, endAtBase: true, base: null,
    goals: { ...DEFAULT_GOALS }, hoursPerDay: 8, daysPerWeek: 6, minPerHour: 12, splitMode: 'entregas',
    fuelAuto: true, payCycle: 'semanal', payWeekday: 3, payMonthDay: 5,
  };
}

export interface Ctx {
  settings: Settings;
  vehicle: Vehicle | null;
  suppliers: Supplier[];
  deliveries: Delivery[];
  shifts: Shift[];
  expenses: Expense[];
  bills: Bill[];
  damages: Damage[];
}

export const kmPerL = (c: Ctx) => c.vehicle?.kmPerL || 12;
export const fuelPerKm = (c: Ctx) => c.settings.fuelPrice / kmPerL(c);
export const costPerKm = (c: Ctx) => fuelPerKm(c) + c.settings.maintPerKm;

/** Pacotes desta entrega. Vários no mesmo endereço = uma parada, mas cada pacote conta e é pago. */
export const units = (d: Delivery) => Math.max(1, Math.round(d.packages || 1));
export const unitsOf = (l: Delivery[]) => sum(l, units);

export function payFor(d: Delivery, c: Ctx) {
  return payRate(d.date, d.supplierId, c).rate * units(d);
}

const inRange = (date: string, a: string, b: string) => date >= a && date <= b;

// km do dia: hodômetro (km final − inicial) quando houver; senão, estimativa
export function dayKm(date: string, c: Ctx, estimate = 0) {
  const sh = c.shifts.filter(s => s.date === date && s.kmStart != null && s.kmEnd != null && s.kmEnd! > s.kmStart!);
  if (sh.length) return { km: sum(sh, s => s.kmEnd! - s.kmStart!), real: true };
  return { km: estimate, real: false };
}
export function dayMinutes(date: string, c: Ctx) {
  const sh = c.shifts.filter(s => s.date === date && s.startAt && s.endAt);
  return sum(sh, s => shiftMinutes(s));
}
export function shiftMinutes(s: Shift, now = Date.now()) {
  if (!s.startAt) return 0;
  const end = s.endAt ? new Date(s.endAt).getTime() : now;
  let m = (end - new Date(s.startAt).getTime()) / 60000;
  for (const p of s.pauses || []) m -= ((p.to ? new Date(p.to).getTime() : end) - new Date(p.from).getTime()) / 60000;
  return Math.max(0, m);
}

// km por entrega aprendido do histórico (dias com hodômetro); senão 1,6 km
export function learnedKmPerDelivery(c: Ctx) {
  const days = new Map<string, number>();
  for (const d of c.deliveries) if (d.status === 'entregue') days.set(d.date, (days.get(d.date) || 0) + units(d));
  let km = 0, n = 0;
  for (const [date, cnt] of days) { const k = dayKm(date, c); if (k.real && cnt) { km += k.km; n += cnt; } }
  return n >= 10 ? { v: km / n, learned: true, days: days.size } : { v: 1.6, learned: false, days: 0 };
}
export function learnedMinPerDelivery(c: Ctx) {
  const days = new Map<string, number>();
  for (const d of c.deliveries) if (d.status === 'entregue') days.set(d.date, (days.get(d.date) || 0) + units(d));
  let m = 0, n = 0;
  for (const [date, cnt] of days) { const mm = dayMinutes(date, c); if (mm > 0 && cnt) { m += mm; n += cnt; } }
  return n >= 10 ? { v: m / n, learned: true } : null;
}

export interface Period {
  from: string; to: string;
  delivered: number; failed: number; pending: number; packages: number;
  revenue: number; km: number; kmReal: boolean;
  fuel: number; maintProvision: number; maintSpent: number; maintOver: number;
  extras: number; losses: number; refuels: number; refuelLiters: number;
  profit: number; minutes: number; perHour: number;
  byCat: Record<string, number>;
  byPerson: Record<string, { n: number; rev: number }>;
  billsPaid: number; billsDue: number; leftover: number;
  spending: number; // gasto total (combustível + manutenção + extras + perdas)
}

export function period(from: string, to: string, c: Ctx): Period {
  const dels = c.deliveries.filter(d => inRange(d.date, from, to));
  const done = dels.filter(d => d.status === 'entregue');
  const revenue = sum(done, d => payFor(d, c));
  const kpd = learnedKmPerDelivery(c).v;
  // km: por dia, real quando houver; senão estimativa por entrega
  const days = new Set(done.map(d => d.date));
  c.shifts.filter(s => inRange(s.date, from, to)).forEach(s => days.add(s.date));
  let km = 0, allReal = true;
  for (const day of days) {
    const cnt = unitsOf(done.filter(d => d.date === day));
    const k = dayKm(day, c, cnt * kpd);
    km += k.km; if (!k.real) allReal = false;
  }
  const fuel = km * fuelPerKm(c);
  const maintProvision = km * c.settings.maintPerKm;
  const ex = c.expenses.filter(e => inRange(e.date, from, to));
  const byCat: Record<string, number> = {};
  for (const e of ex) byCat[e.cat] = (byCat[e.cat] || 0) + e.amount;
  const damagesPaid = sum(c.damages.filter(d => d.status === 'resolvido' && inRange(d.date, from, to)), d => d.cost);
  const maintSpent = (byCat.manutencao || 0) + damagesPaid;
  const maintOver = Math.max(0, maintSpent - maintProvision);
  const extras = (byCat.estacionamento || 0) + (byCat.alimentacao || 0) + (byCat.outros || 0);
  const losses = byCat.perda || 0;
  const refuels = byCat.combustivel || 0;
  const refuelLiters = sum(ex.filter(e => e.cat === 'combustivel'), e => e.liters || 0);
  const profit = revenue - fuel - maintProvision - maintOver - extras - losses;
  let minutes = 0; for (const day of days) minutes += dayMinutes(day, c);
  const byPerson: Record<string, { n: number; rev: number }> = {};
  for (const d of done) { const k = d.doneBy || '—'; byPerson[k] = byPerson[k] || { n: 0, rev: 0 }; byPerson[k].n += units(d); byPerson[k].rev += payFor(d, c); }
  const bp = c.bills.filter(b => b.paidAt && inRange(b.paidAt.slice(0, 10), from, to));
  const bd = c.bills.filter(b => !b.paidAt && inRange(b.due, from, to));
  const billsPaid = sum(bp, b => b.amount);
  return {
    from, to, delivered: unitsOf(done), failed: unitsOf(dels.filter(d => d.status === 'falhou')),
    pending: unitsOf(dels.filter(d => d.status === 'pendente')), packages: unitsOf(done),
    revenue, km, kmReal: allReal && days.size > 0, fuel, maintProvision, maintSpent, maintOver, extras, losses,
    refuels, refuelLiters, profit, minutes, perHour: minutes > 0 ? profit / (minutes / 60) : 0, byCat, byPerson,
    billsPaid, billsDue: sum(bd, b => b.amount), leftover: profit - billsPaid,
    spending: fuel + maintProvision + maintOver + extras + losses,
  };
}

export const periodToday = (c: Ctx) => period(today(), today(), c);
export const periodWeek = (c: Ctx) => { const [a, b] = weekRange(); return period(a, b, c); };
export const periodMonth = (c: Ctx) => { const [a, b] = monthRange(); return period(a, b, c); };

// dias de trabalho restantes no período (para previsão de metas)
export function workDaysLeft(to: string, c: Ctx) {
  const t = today();
  const left = Math.max(0, daysBetween(t, to) + 1);
  return Math.round(left * (c.settings.daysPerWeek / 7) * 10) / 10;
}

export function goalForecast(p: Period, target: number, kind: 'profit' | 'deliveries', c: Ctx) {
  const have = kind === 'profit' ? p.profit : p.delivered;
  const left = workDaysLeft(p.to, c);
  const perDel = p.delivered ? p.profit / p.delivered : (c.settings.payDefault - learnedKmPerDelivery(c).v * costPerKm(c));
  const missing = Math.max(0, target - have);
  const delNeeded = kind === 'profit' ? (perDel > 0 ? Math.ceil(missing / perDel) : Infinity) : missing;
  const perDay = left > 0 ? delNeeded / left : delNeeded;
  return { have, target, pct: target > 0 ? Math.min(1, Math.max(0, have / target)) : 0, missing, left, delNeeded, perDay, perDel };
}

// ---- conselheiro de capacidade ---------------------------------------
export interface Eval {
  n: number; km: number; minutes: number; fuel: number; maint: number; cost: number;
  revenue: number; profit: number; perHour: number; perDel: number; liters: number;
}
export function advisorBase(c: Ctx) {
  const k = learnedKmPerDelivery(c);
  const m = learnedMinPerDelivery(c);
  const done = c.deliveries.filter(d => d.status === 'entregue');
  const avgPay = done.length ? sum(done, d => payFor(d, c)) / unitsOf(done) : c.settings.payDefault;
  const byDay = new Map<string, number>();
  done.forEach(d => byDay.set(d.date, (byDay.get(d.date) || 0) + units(d)));
  const ref = byDay.size ? Math.max(20, sum([...byDay.values()], x => x) / byDay.size) : 50;
  return { kmPerDel: k.v, learned: k.learned, minPerDel: m?.v ?? null, avgPay, refN: ref };
}
export function evalN(n: number, c: Ctx, base = advisorBase(c)): Eval {
  // mais entregas no mesmo bairro = menos km por entrega (densidade)
  const density = Math.min(1.4, Math.max(0.6, Math.pow(base.refN / Math.max(1, n), 0.25)));
  const km = n * base.kmPerDel * density + (n > c.settings.tripCapacity ? Math.ceil(n / c.settings.tripCapacity - 1) * 6 : 0);
  const driveMin = (km / c.settings.speedKmh) * 60;
  const minutes = base.minPerDel ? n * base.minPerDel * Math.sqrt(density) : driveMin + n * c.settings.stopMin;
  const fuel = km * fuelPerKm(c);
  const maint = km * c.settings.maintPerKm;
  const revenue = n * base.avgPay;
  const profit = revenue - fuel - maint;
  return { n, km, minutes, fuel, maint, cost: fuel + maint, revenue, profit, perHour: minutes ? profit / (minutes / 60) : 0, perDel: n ? profit / n : 0, liters: km / kmPerL(c) };
}
export function maxFit(minutes: number, c: Ctx) {
  const base = advisorBase(c);
  let n = 0;
  while (n < 400 && evalN(n + 1, c, base).minutes <= minutes) n++;
  return n;
}
export type Verdict = { tone: 'good' | 'warn' | 'bad'; title: string; text: string };
export function verdict(e: Eval, c: Ctx): Verdict {
  const maxMin = c.settings.hoursPerDay * 60;
  if (e.profit <= 0) return { tone: 'bad', title: 'Não compensa', text: 'O gasto com combustível e carro come todo o ganho.' };
  if (e.minutes > maxMin * 1.05) return { tone: 'warn', title: 'Passa do horário', text: `Leva cerca de ${Math.round(e.minutes / 60 * 10) / 10}h; o vosso dia é de ${c.settings.hoursPerDay}h. Dá para dividir entre as duas ou fazer em duas viagens.` };
  if (e.perHour < c.settings.minPerHour) return { tone: 'warn', title: 'Compensa pouco', text: `Rende ${e.perHour.toFixed(0)} R$/h, abaixo do mínimo de ${c.settings.minPerHour} R$/h que definiram.` };
  return { tone: 'good', title: 'Vale a pena', text: `Lucro de cerca de R$ ${e.profit.toFixed(0)} em ${(Math.round(e.minutes / 6) / 10).toLocaleString('pt-BR')}h de trabalho.` };
}

// ---- lembretes do plano ----------------------------------------------
export interface Reminder { at: Date; title: string; body: string; key: string }
export function remindersFor(date: string, startTime: string, minutes: number, trips: number): Reminder[] {
  const [h, m] = (startTime || '08:00').split(':').map(Number);
  const start = parseIso(date); start.setHours(h, m, 0, 0);
  const prev = parseIso(addDays(date, -1)); prev.setHours(20, 30, 0, 0);
  const out: Reminder[] = [
    { at: prev, key: 'vespera', title: 'Amanhã tem rota 📦', body: 'Carregue o celular, confira o combustível e deixe as etiquetas à mão.' },
    { at: new Date(start.getTime() - 30 * 60000), key: 'checklist', title: 'Faltam 30 min', body: 'Faça o checklist do carro e anote o km inicial.' },
    { at: start, key: 'inicio', title: 'Hora de sair!', body: 'Abra a rota otimizada e boas entregas.' },
  ];
  if (trips > 1) {
    const per = minutes / trips;
    for (let i = 1; i < trips; i++) out.push({ at: new Date(start.getTime() + per * i * 60000), key: 'viagem' + i, title: `Viagem ${i + 1}`, body: 'Volte à base para carregar a próxima viagem.' });
  }
  out.push({ at: new Date(start.getTime() + (minutes + 10) * 60000), key: 'fim', title: 'Fim previsto do dia', body: 'Registre o km final e marque as entregas que faltam.' });
  return out;
}
