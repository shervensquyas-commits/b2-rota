export const brl = (v: number) =>
  (Number.isFinite(v) ? v : 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const brl0 = (v: number) =>
  (Number.isFinite(v) ? v : 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
export const num = (v: number, d = 1) =>
  (Number.isFinite(v) ? v : 0).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
export const int = (v: number) => Math.round(Number.isFinite(v) ? v : 0).toLocaleString('pt-BR');

export function dur(min: number) {
  if (!Number.isFinite(min) || min <= 0) return '0 min';
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  if (!h) return `${m} min`;
  return m ? `${h}h${String(m).padStart(2, '0')}` : `${h}h`;
}

// datas sempre no fuso local, formato YYYY-MM-DD
export function iso(d: Date = new Date()) {
  const y = d.getFullYear(), m = d.getMonth() + 1, day = d.getDate();
  return `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}
export function parseIso(s: string) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
export function addDays(s: string, n: number) { const d = parseIso(s); d.setDate(d.getDate() + n); return iso(d); }
export const today = () => iso();
export const tomorrow = () => addDays(iso(), 1);

export function weekRange(s: string = today()): [string, string] {
  const d = parseIso(s); const wd = (d.getDay() + 6) % 7; // segunda = 0
  const a = addDays(s, -wd); return [a, addDays(a, 6)];
}
export function monthRange(s: string = today()): [string, string] {
  const d = parseIso(s);
  const a = new Date(d.getFullYear(), d.getMonth(), 1), b = new Date(d.getFullYear(), d.getMonth() + 1, 0);
  return [iso(a), iso(b)];
}
export function daysBetween(a: string, b: string) {
  return Math.round((parseIso(b).getTime() - parseIso(a).getTime()) / 86400000);
}

const WD = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const MO = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const weekday = (s: string) => WD[parseIso(s).getDay()];
export const weekdayCap = (s: string) => { const w = weekday(s); return w[0].toUpperCase() + w.slice(1); };
export const monthName = (s: string) => MO[parseIso(s).getMonth()];
export function dayLabel(s: string) {
  if (s === today()) return 'Hoje';
  if (s === tomorrow()) return 'Amanhã';
  if (s === addDays(today(), -1)) return 'Ontem';
  const d = parseIso(s);
  return `${weekdayCap(s).replace('-feira', '')}, ${d.getDate()} ${MO[d.getMonth()].slice(0, 3)}`;
}
export const shortDate = (s: string) => { const d = parseIso(s); return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`; };
export const hhmm = (isoTs?: string) => isoTs ? new Date(isoTs).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '--:--';

export function onlyDigits(s: string) { return (s || '').replace(/\D/g, ''); }
export function fmtPhone(s: string) {
  const d = onlyDigits(s).replace(/^55(?=\d{10,11}$)/, '');
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return s;
}
export function waLink(phone: string) {
  let d = onlyDigits(phone);
  if (d.length === 10 || d.length === 11) d = '55' + d;
  if (d.length === 8 || d.length === 9) d = '5567' + d; // DDD 67 (MS) quando não vier
  return `https://wa.me/${d}`;
}
export function telLink(phone: string) { return `tel:${onlyDigits(phone)}`; }
export function fmtCep(s: string) { const d = onlyDigits(s); return d.length === 8 ? `${d.slice(0, 5)}-${d.slice(5)}` : s; }

export function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
}
export function clamp(v: number, a: number, b: number) { return Math.max(a, Math.min(b, v)); }
export function sum<T>(arr: T[], f: (x: T) => number) { let s = 0; for (const x of arr) s += f(x) || 0; return s; }
