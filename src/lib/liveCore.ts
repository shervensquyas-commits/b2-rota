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
/** Motivo da mudança: o último gesto anotado há pouco; senão, se foi este celular que gravou, o que ela fez; senão veio de outro aparelho. */
export const whyOf = (last: { why: string; at: number } | null, now: number, aqui = 0, d?: Partial<Diff>) => last && now - last.at < 20000 && !(aqui > last.at + 3000 && !d?.moved) ? last.why
  : aqui > 0 && now - aqui < 8000 ? (d?.added ? 'ela adicionou' : d?.removed ? 'ela tirou da lista' : d?.pins ? 'o app acertou o ponto no mapa' : 'mudança feita neste celular') : 'veio de outro celular ou da sincronização';

// ---- leitura do dia, para o painel ----
export interface LEv { id: number; at: string; kind: string; info: any }
export interface Parada { a: string; ok: boolean; saiu?: number; fim: number; min?: number; motivo?: string }
export interface Resumo { inicio: number; fim: number; ok: number; nao: number; porParada: number | null; pulou: number; otimizou: number; idaVolta: number; semNet: number; problemas: number; paradas: Parada[] }
const T = (e: LEv) => +new Date(e.at);
/** Tela apagada ou outro app na frente: o celular corta a internet da página. Não é falta de sinal. `l` do mais antigo ao mais novo. */
export function limpaEv(l: LEv[]): LEv[] {
  const tira = new Set<number>();
  l.forEach((e, i) => {
    if (e.kind === 'internet' && !e.info?.on) {
      const v = l.findIndex((x, k) => k > i && x.kind === 'internet' && x.info?.on), t = T(e);
      const fora = l.some(x => x.kind === 'voltou' && T(x) >= t && T(x) - (x.info?.s || 0) * 1000 <= t + 4000), curta = v > 0 && T(l[v]) - t < 6000;
      if (fora || curta) tira.add(e.id);
    }
    if (e.kind === 'gps' && !e.info?.erro && !e.info?.bom) { const v = l.find((x, k) => k > i && x.kind === 'gps' && x.info?.bom); if (v && T(v) - T(e) < 12000) { tira.add(e.id); tira.add(v.id); } }
  });
  let caiu = false;
  for (const e of l) if (e.kind === 'internet' && !tira.has(e.id)) { if (!e.info?.on) caiu = true; else if (!caiu) tira.add(e.id); else caiu = false; }
  return l.filter(e => !tira.has(e.id));
}
const med = (v: number[]) => { if (!v.length) return null; const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
/** Resumo do último dia que aparece na lista. */
export function resumo(todos: LEv[]): Resumo | null {
  const dia = (e: LEv) => new Date(e.at).toDateString(), ult = [...todos].reverse().find(e => e.kind === 'entregue' || e.kind === 'falhou'); if (!ult) return null;
  const l = limpaEv(todos.filter(e => dia(e) === dia(ult))), paradas: Parada[] = []; let antes = 0, idaVolta = 0;
  for (const e of l) {
    if (e.kind === 'voltou' && e.info?.de !== 'outro app' && (e.info?.s || 0) < 30) idaVolta++;
    if (e.kind !== 'entregue' && e.kind !== 'falhou') continue;
    const fim = T(e), u = paradas[paradas.length - 1]; if (u && u.a === e.info?.a && fim - u.fim < 60000) continue; // dois pacotes na mesma porta
    paradas.push({ a: e.info?.a || '', ok: e.kind === 'entregue', fim, min: antes ? (fim - antes) / 60000 : undefined }); antes = fim;
  }
  const n = (k: string) => l.filter(e => e.kind === k).length, tempos = paradas.map(p => p.min).filter((x): x is number => x != null);
  return { inicio: paradas[0].fim, fim: paradas[paradas.length - 1].fim, ok: n('entregue'), nao: n('falhou'), porParada: med(tempos), pulou: l.filter(e => e.kind === 'entregue' && e.info?.era > 1).length,
    otimizou: l.filter(e => e.kind === 'ordem' && e.info?.moved).length, idaVolta, semNet: l.filter(e => e.kind === 'internet' && !e.info?.on).length, problemas: l.filter(e => e.kind === 'aviso' || e.kind === 'leve' || (e.kind === 'gps' && e.info?.erro)).length, paradas };
}
