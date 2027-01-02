// Conferir o pagamento: o que o app contou contra o que caiu na conta. Regras puras, sem banco nem tela.
import { addDays, iso, monthRange, parseIso, weekRange } from './format';
import { payRate } from './pay';
import type { Delivery, Settings, Supplier } from './db';

export interface Ciclo { date: string; from: string; to: string }
type C = { settings: Settings; suppliers: Supplier[]; deliveries: Delivery[] };
/** O pagamento que cai em `date` e os dias que ele paga. Mesma regra do "próximo pagamento". */
export function cicloDe(date: string, s: Settings): Ciclo {
  if (s.payCycle === 'mensal') { const d = parseIso(date), [from, to] = monthRange(iso(new Date(d.getFullYear(), d.getMonth() - 1, 1))); return { date, from, to }; }
  const [a] = weekRange(date); return { date, from: addDays(a, -7), to: addDays(a, -1) };
}
/** Os últimos pagamentos que já caíram, do mais novo para o mais antigo. */
export function ciclos(s: Settings, hoje: string, n = 6): Ciclo[] {
  const r: Ciclo[] = [];
  if (s.payCycle === 'mensal') { const md = Math.min(28, Math.max(1, s.payMonthDay || 5)), h = parseIso(hoje); let k = h.getDate() >= md ? 0 : 1; for (; r.length < n; k++) r.push(cicloDe(iso(new Date(h.getFullYear(), h.getMonth() - k, md)), s)); return r; }
  const wd = s.payWeekday ?? 3, u = addDays(hoje, -((parseIso(hoje).getDay() - wd + 7) % 7)); for (let i = 0; i < n; i++) r.push(cicloDe(addDays(u, -7 * i), s)); return r;
}
const cent = (v: number) => Math.round(v * 100), pac = (d: Delivery) => Math.max(1, Math.round(d.packages || 1));
export interface Dia { date: string; pacotes: number; valor: number; rate: number | null; why: string }
export interface Conta { dias: Dia[]; pacotes: number; valor: number; abertas: number; abertasValor: number; falharam: number }
/** Só conta o que foi marcado como entregue, pelo valor em vigor em cada dia. */
export function conta(c: C, from: string, to: string): Conta {
  const m = new Map<string, Dia>(), r: Conta = { dias: [], pacotes: 0, valor: 0, abertas: 0, abertasValor: 0, falharam: 0 };
  for (const d of c.deliveries) {
    if (d.date < from || d.date > to) continue; const p = payRate(d.date, d.supplierId, c), n = pac(d), v = p.rate * n;
    if (d.status === 'falhou') { r.falharam += n; continue; }
    if (d.status !== 'entregue') { r.abertas += n; r.abertasValor += v; continue; }
    const x = m.get(d.date) || { date: d.date, pacotes: 0, valor: 0, rate: p.rate, why: p.x !== 1 ? p.why : '' }; x.pacotes += n; x.valor += v; if (x.rate !== p.rate) x.rate = null; m.set(d.date, x); r.pacotes += n; r.valor += v;
  }
  r.dias = [...m.values()].sort((a, b) => a.date.localeCompare(b.date)); r.valor = cent(r.valor) / 100; r.abertasValor = cent(r.abertasValor) / 100; return r;
}
export interface Pista { tipo: 'dia' | 'abertas' | 'semana' | 'pacotes' | 'extra'; data?: string; n?: number; lado?: 'antes' | 'depois' }
/** O que explica a diferença, só quando a conta fecha no centavo. São pistas, não certezas. */
export function pistas(c: C, ci: Ciclo, k: Conta, recebido: number): Pista[] {
  const dif = cent(recebido) - cent(k.valor), r: Pista[] = []; if (!dif) return r;
  if (dif < 0) for (const d of k.dias) if (cent(d.valor) === -dif) r.push({ tipo: 'dia', data: d.date, n: d.pacotes });
  if (dif > 0 && k.abertas && cent(k.abertasValor) === dif) r.push({ tipo: 'abertas', n: k.abertas });
  // quem paga pode fechar a semana um dia antes ou depois
  for (const [lado, n] of [['antes', -1], ['depois', 1]] as const) if (cent(conta(c, addDays(ci.from, n), addDays(ci.to, n)).valor) === cent(recebido)) r.push({ tipo: 'semana', lado });
  // dia especial pago pelo valor normal
  for (const d of k.dias) if (dif < 0 && d.why && d.rate != null) { const base = payRate(d.date, undefined, c).base; if (cent(d.valor) - cent(base * d.pacotes) === -dif) r.push({ tipo: 'extra', data: d.date }); }
  const rates = new Set(k.dias.map(d => d.rate)), q = rates.size === 1 ? [...rates][0] : null; if (!r.length && q && Math.abs(dif) % cent(q) === 0) r.push({ tipo: 'pacotes', n: Math.abs(dif) / cent(q) });
  return r.slice(0, 2);
}
export type Situacao = 'falta' | 'certo' | 'mais';
export const situacao = (esperado: number, recebido: number): Situacao => cent(recebido) === cent(esperado) ? 'certo' : recebido < esperado ? 'falta' : 'mais';
/** Pagamento que já caiu e ninguém conferiu, na última semana. Sem entregas no período, não pergunta. */
export function aConferir(c: C & { recebidos: { ciclo: string }[] }, hoje: string): { ciclo: Ciclo; valor: number } | null {
  const ci = ciclos(c.settings, hoje, 1)[0]; if (ci.date < addDays(hoje, -6) || c.recebidos.some(r => r.ciclo === ci.date)) return null; const v = conta(c, ci.from, ci.to).valor; return v > 0 ? { ciclo: ci, valor: v } : null;
}
