// Previsões automáticas a partir do que elas já fizeram: desempenho real,
// próximo pagamento e plano para amanhã, semana e mês.
import { addDays, iso, monthRange, parseIso, today, weekRange } from './format';
import { evalN, goalForecast, maxFit, period, periodMonth, periodWeek, type Ctx, type Period } from './calc';

export interface DayPerf { date: string; n: number; minutes: number; km: number; kmReal: boolean; fuel: number; extras: number; revenue: number; profit: number; perDel: number; perHour: number }

export function recentPerf(c: Ctx, days = 21) {
  const out: DayPerf[] = [];
  for (let i = 0; i < days; i++) {
    const d = addDays(today(), -i);
    const p = period(d, d, c);
    if (!p.delivered) continue;
    out.push({ date: d, n: p.delivered, minutes: p.minutes, km: p.km, kmReal: p.kmReal, fuel: p.fuel, extras: p.extras + p.losses, revenue: p.revenue, profit: p.profit, perDel: p.profit / p.delivered, perHour: p.minutes ? p.profit / (p.minutes / 60) : 0 });
  }
  const n = out.reduce((a, d) => a + d.n, 0);
  const timed = out.filter(d => d.minutes > 0);
  const tn = timed.reduce((a, d) => a + d.n, 0);
  const avg = out.length ? {
    perDay: n / out.length,
    minPerDel: tn ? timed.reduce((a, d) => a + d.minutes, 0) / tn : null,
    kmPerDel: n ? out.reduce((a, d) => a + d.km, 0) / n : 0,
    fuelPerDel: n ? out.reduce((a, d) => a + d.fuel, 0) / n : 0,
    profitPerDel: n ? out.reduce((a, d) => a + d.profit, 0) / n : 0,
    revenuePerDel: n ? out.reduce((a, d) => a + d.revenue, 0) / n : 0,
    perHour: timed.length ? timed.reduce((a, d) => a + d.profit, 0) / (timed.reduce((a, d) => a + d.minutes, 0) / 60) : 0,
    extrasPerDay: out.reduce((a, d) => a + d.extras, 0) / out.length,
  } : null;
  return { days: out, last: out[0] || null, avg, workedDays: out.length };
}

export interface Payment { date: string; amount: number; from: string; to: string; accruing: number; accruingFrom: string; accruingTo: string; accruingDate: string }
export function nextPayment(c: Ctx): Payment {
  const s = c.settings;
  const t = today();
  if (s.payCycle === 'mensal') {
    const md = Math.min(28, Math.max(1, s.payMonthDay || 5));
    const now = parseIso(t);
    let D = new Date(now.getFullYear(), now.getMonth(), md);
    if (iso(D) < t) D = new Date(now.getFullYear(), now.getMonth() + 1, md);
    const prevMonth = new Date(D.getFullYear(), D.getMonth() - 1, 1);
    const [a, b] = monthRange(iso(prevMonth));
    const [ca, cb] = monthRange(iso(D));
    const nextD = new Date(D.getFullYear(), D.getMonth() + 1, md);
    return { date: iso(D), amount: period(a, b, c).revenue, from: a, to: b, accruing: period(ca, cb > t ? t : cb, c).revenue, accruingFrom: ca, accruingTo: cb, accruingDate: iso(nextD) };
  }
  const wd = s.payWeekday ?? 3;
  const todayWd = parseIso(t).getDay();
  const D = addDays(t, (wd - todayWd + 7) % 7);
  const [wa] = weekRange(D);
  const a = addDays(wa, -7), b = addDays(wa, -1);
  const [ca, cb] = weekRange(addDays(D, 7));
  const accFrom = addDays(ca, -7), accTo = addDays(cb, -7);
  return { date: D, amount: period(a, b, c).revenue, from: a, to: b, accruing: period(accFrom, accTo > t ? t : accTo, c).revenue, accruingFrom: accFrom, accruingTo: accTo, accruingDate: addDays(D, 7) };
}

export function autoPlan(c: Ctx) {
  const g = c.settings.goals;
  const w = periodWeek(c), m = periodMonth(c);
  const fw = goalForecast(w, g.profitWeek, 'profit', c);
  const fm = goalForecast(m, g.profitMonth, 'profit', c);
  const fitDay = maxFit(c.settings.hoursPerDay * 60, c);
  const needDay = Math.max(g.delDay || 0, Number.isFinite(fw.perDay) ? Math.ceil(fw.perDay) : 0, Number.isFinite(fm.perDay) ? Math.ceil(fm.perDay) : 0);
  const suggested = Math.max(1, Math.min(needDay || g.delDay || 40, fitDay || 200));
  const tomorrow = evalN(suggested, c);
  const days = c.settings.daysPerWeek;
  return {
    suggested, needDay, fitDay, tomorrow,
    week: { goal: g.profitWeek, have: w.profit, missing: fw.missing, daysLeft: fw.left, perDay: fw.perDay, projected: w.profit + tomorrow.profit * fw.left },
    month: { goal: g.profitMonth, have: m.profit, missing: fm.missing, daysLeft: fm.left, perDay: fm.perDay, projected: m.profit + tomorrow.profit * fm.left },
    weekly: { n: suggested * days, profit: tomorrow.profit * days, fuel: tomorrow.fuel * days, minutes: tomorrow.minutes * days },
    monthly: { n: suggested * days * 4.33, profit: tomorrow.profit * days * 4.33, fuel: tomorrow.fuel * days * 4.33, minutes: tomorrow.minutes * days * 4.33 },
  };
}

export type { Period };
