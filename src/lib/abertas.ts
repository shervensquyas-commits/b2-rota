// Entregas de dias passados que ninguém marcou. Regras puras, sem banco nem tela.
export interface Ab { id: string; date: string; status: string; tracking?: string; customer?: string; street: string; number: string }
const lim = (s?: string) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
/** A mesma entrega já aparece entregue noutro dia (voltou na lista seguinte)? Com rastreio, só o rastreio decide. */
export function repetidaDe<T extends Ab>(d: T, feitas: T[]): T | undefined {
  const t = lim(d.tracking), q = lim(d.customer), r = lim(d.street), n = lim(d.number);
  return feitas.find(f => { if (f.id === d.id || f.date < d.date) return false; const ft = lim(f.tracking); if (t && ft) return t === ft; return !!(q && r && n) && lim(f.customer) === q && lim(f.street) === r && lim(f.number) === n; });
}
export interface DiaAberto<T> { date: string; itens: T[]; repetidas: Map<string, T> }
/** Do dia mais recente para o mais antigo. */
export function diasAbertos<T extends Ab>(l: T[], hoje: string): DiaAberto<T>[] {
  const feitas = l.filter(d => d.status === 'entregue'), m = new Map<string, T[]>();
  for (const d of l) if (d.status === 'pendente' && d.date < hoje) m.set(d.date, [...(m.get(d.date) || []), d]);
  return [...m].sort((a, b) => b[0].localeCompare(a[0])).map(([date, itens]) => { const repetidas = new Map<string, T>(); for (const d of itens) { const f = repetidaDe(d, feitas); if (f) repetidas.set(d.id, f); } return { date, itens, repetidas }; });
}
