// Regras puras do "Ao vivo" (sem rede nem GPS): o que mudou na ordem e porquê.
export interface LStop { id: string; a: string; la?: number; ln?: number; g?: string; st: string; tr?: number }
export interface LRow { id: string; date: string; status: string; street: string; number: string; lat?: number; lng?: number; geo?: string; seq?: number; trip?: number; doneAt?: string; deleted?: boolean }

/** Rota do dia como a motorista a vê: tratadas por hora, depois as que faltam por ordem. Sem nome, telefone ou observações do cliente. */
export function snapshot(rows: LRow[], day: string): LStop[] {
  const l = rows.filter(d => d.date === day && !d.deleted), pend = (d: LRow) => d.status === 'pendente';
  const done = l.filter(d => !pend(d)).sort((a, b) => (a.doneAt || '').localeCompare(b.doneAt || ''));
  const left = l.filter(pend).sort((a, b) => (a.trip ?? 99) - (b.trip ?? 99) || (a.seq ?? 999) - (b.seq ?? 999));
  return [...done, ...left].slice(0, 200).map(d => ({ id: d.id, a: [d.street, d.number].filter(Boolean).join(', ').slice(0, 70), ...(d.lat != null && d.lng != null ? { la: +d.lat.toFixed(5), ln: +d.lng.toFixed(5) } : {}), g: d.geo, st: d.status, tr: d.trip }));
}
export interface Diff { moved: number; added: number; removed: number; pins: number; from: string[]; to: string[] }
/** Compara as que faltam antes e depois. Entregar ou reagendar não conta como mudança de ordem. */
export function diffOrder(prev: LStop[], next: LStop[]): Diff | null {
  const P = prev.filter(s => s.st === 'pendente'), N = next.filter(s => s.st === 'pendente'), p = new Map(P.map(s => [s.id, s])), n = new Map(N.map(s => [s.id, s])), before = new Set(prev.map(s => s.id));
  const a = P.filter(s => n.has(s.id)), b = N.filter(s => p.has(s.id));
  const moved = b.filter((s, i) => s.id !== a[i].id).length, added = N.filter(s => !before.has(s.id)).length, removed = P.filter(s => !next.some(x => x.id === s.id)).length;
  const pins = b.filter(s => { const o = p.get(s.id)!; return o.la !== s.la || o.ln !== s.ln; }).length;
  if (!moved && !added && !removed && !pins) return null;
  return { moved, added, removed, pins, from: a.slice(0, 5).map(s => s.a), to: b.slice(0, 5).map(s => s.a) };
}
/** Motivo da mudança: o último gesto anotado há pouco; senão veio de outro aparelho ou da sincronização. */
export const whyOf = (last: { why: string; at: number } | null, now: number) => (last && now - last.at < 20000 ? last.why : 'veio de outro celular ou da sincronização');
