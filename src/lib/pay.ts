import type { Settings, Supplier } from './db';

// Quanto vale um pacote num certo dia: valor combinado × dia especial (feriado, dia da semana ou data negociada).
export interface PayLog { until: string; pay: number } // valor antigo, para dias ANTES de "until"
export const HOLIDAY_X = 1; // cada equipe define o seu; sem definir, paga normal

const pad = (n: number) => String(n).padStart(2, '0');
export function easter(y: number) { // Meeus
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  return new Date(Date.UTC(y, Math.floor((h + l - 7 * m + 114) / 31) - 1, ((h + l - 7 * m + 114) % 31) + 1));
}
const FIXED: Record<string, string> = {
  '01-01': 'Ano Novo', '04-21': 'Tiradentes', '05-01': 'Dia do Trabalho', '06-15': 'Aniversário de Três Lagoas', '09-07': 'Independência',
  '10-11': 'Criação de Mato Grosso do Sul', '10-12': 'Nossa Senhora Aparecida', '11-02': 'Finados', '11-15': 'Proclamação da República', '11-20': 'Consciência Negra', '12-25': 'Natal',
};
/** Nome do feriado (nacional, de MS ou de Três Lagoas) ou null. */
export function holiday(date: string): string | null {
  const f = FIXED[date.slice(5)]; if (f) return f;
  const e = easter(+date.slice(0, 4)); const at = (d: number) => { const x = new Date(e.getTime() + d * 864e5); return `${x.getUTCFullYear()}-${pad(x.getUTCMonth() + 1)}-${pad(x.getUTCDate())}`; };
  return date === at(-2) ? 'Sexta-feira Santa' : date === at(60) ? 'Corpus Christi' : null;
}
const wdOf = (date: string) => new Date(date + 'T12:00:00Z').getUTCDay();
export const WEEKDAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

/** Próximo feriado a partir de uma data. */
export function nextHoliday(from: string): { date: string; name: string } | null {
  for (let i = 0, d = new Date(from + 'T12:00:00Z'); i < 370; i++, d = new Date(d.getTime() + 864e5)) { const k = d.toISOString().slice(0, 10), h = holiday(k); if (h) return { date: k, name: h }; }
  return null;
}
/** Multiplicador do dia. Data negociada manda em tudo; feriado e dia da semana não somam: vale o maior. */
export function dayFactor(date: string, s: Settings): { x: number; why: string } {
  const own = s.payDates?.[date]; const h = holiday(date);
  if (own != null) return { x: own, why: h && own !== 1 ? h : 'Dia combinado' };
  const hx = h ? s.payHolidayX ?? HOLIDAY_X : 1, wd = wdOf(date), wx = s.payDays?.[wd] ?? 1;
  return hx >= wx ? { x: hx, why: hx !== 1 ? h! : '' } : { x: wx, why: WEEKDAYS[wd] };
}
/** Valor base em vigor nesse dia (os dias antigos ficam com o valor antigo). */
export function baseOn(date: string, pay: number, log?: PayLog[]) {
  const old = [...(log || [])].sort((a, b) => a.until.localeCompare(b.until)).find(l => date < l.until);
  return old ? old.pay : pay;
}
export function payRate(date: string, supplierId: string | undefined, c: { settings: Settings; suppliers: Supplier[] }) {
  const s = c.suppliers.find(x => x.id === supplierId);
  const base = s ? baseOn(date, s.pay, s.payLog) : baseOn(date, c.settings.payDefault, c.settings.payLog);
  const f = dayFactor(date, c.settings);
  return { base, ...f, rate: Math.round(base * f.x * 100) / 100 };
}
/** Muda o valor só de "from" em diante, guardando o antigo para trás. */
export function changeFrom(log: PayLog[] | undefined, oldPay: number, from: string): PayLog[] {
  const l = log || []; return l.some(x => x.until === from) ? l : [...l, { until: from, pay: oldPay }];
}
