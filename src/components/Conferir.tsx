import { useEffect, useMemo, useState } from 'react';
import { aConferir, ciclos, conta, pistas, situacao, type Ciclo, type Pista } from '../lib/conferir';
import { getSession, remove, save, type Recebido } from '../lib/db';
import { brl, dayLabel, shortDate, today, weekdayCap } from '../lib/format';
import { go, toast, type Data } from '../lib/store';
import { Icon } from './Icon';
import { Field, NumInput, Sheet } from './ui';

const pct = (n: number) => `${n} ${n === 1 ? 'pacote' : 'pacotes'}`;
const fala = (p: Pista) => p.tipo === 'dia' ? `É o valor exato de ${shortDate(p.data!)} (${pct(p.n!)}). Pode ser que esse dia não tenha entrado.` : p.tipo === 'abertas' ? `É o valor exato dos ${pct(p.n!)} que ficaram sem marcar. Provavelmente foram entregues.`
  : p.tipo === 'semana' ? `O valor bate se a semana for contada um dia ${p.lado}. Pode ser só o jeito de quem paga fechar a semana.` : p.tipo === 'extra' ? `O valor bate se ${shortDate(p.data!)} tiver sido pago sem o valor de dia especial.` : `A diferença dá ${pct(p.n!)}.`;
const soma = (data: Data, c: Ciclo) => data.recebidos.filter(r => r.ciclo === c.date);

/** Mensagem para quem paga: só dias, quantidades e valores. Nada de cliente nem endereço. */
function texto(c: Ciclo, k: ReturnType<typeof conta>, rec: number) {
  return [`Oi! Conferi o pagamento das entregas de ${shortDate(c.from)} a ${shortDate(c.to)}.`, '', ...k.dias.map(d => `${shortDate(d.date)}: ${pct(d.pacotes)}, ${brl(d.valor)}`), '', `Total pela nossa conta: ${pct(k.pacotes)}, ${brl(k.valor)}`, `Recebido: ${brl(rec)}`, `Diferença: ${brl(Math.abs(k.valor - rec))}`, '', 'Pode conferir para mim, por favor?'].join('\n').replace(/\u00a0/g, ' ');
}

export function Conferir({ data, open, onClose, valor }: { data: Data; open: boolean; onClose: () => void; valor?: number }) {
  const lista = useMemo(() => ciclos(data.settings, today(), 6), [data.settings, open]), [i, setI] = useState(0), [v, setV] = useState<number | undefined>(), [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setI(0); setV(valor); } }, [open, valor]);
  const c = lista[i], k = useMemo(() => conta(data, c.from, c.to), [data, c]), recs = soma(data, c), rec = recs.reduce((s, r) => s + r.amount, 0), st = recs.length ? situacao(k.valor, rec) : null, dif = Math.abs(k.valor - rec), ps = st && st !== 'certo' ? pistas(data, c, k, rec) : [];
  const grava = async (x: number | undefined) => {
    if (busy) return; if (!x || x <= 0) return toast('Escreva quanto caiu.', 'err'); if (x > 100000) return toast('Esse valor está alto demais. Confira os números.', 'err');
    if (recs.some(r => Math.round(r.amount * 100) === Math.round(x * 100))) return toast('Esse valor já foi lançado neste pagamento.', 'err');
    setBusy(true); try { const r = await save<Recebido>({ kind: 'recebido', ciclo: c.date, from: c.from, to: c.to, amount: Math.round(x * 100) / 100, date: today(), by: getSession()?.name || '' } as any); setV(undefined); toast('Anotado', 'ok', { label: 'Desfazer', run: () => void remove(r.id) }); } catch { toast('Não consegui gravar. Tente de novo.', 'err'); } finally { setBusy(false); }
  };
  const copia = async () => { const t = texto(c, k, rec); try { if (navigator.share) await navigator.share({ text: t }); else { await navigator.clipboard.writeText(t); toast('Resumo copiado'); } } catch (e: any) { if (e?.name !== 'AbortError') toast('Não deu para compartilhar. Tire um print desta tela.', 'err'); } };
  return <Sheet open={open} onClose={onClose} title="Conferir pagamento"><div className="cfp">
    <div className="v3-chips" role="group" aria-label="Qual pagamento">{lista.map((x, n) => { const r = soma(data, x), s = r.length ? situacao(conta(data, x.from, x.to).valor, r.reduce((a, b) => a + b.amount, 0)) : null; return <button key={x.date} aria-pressed={n === i} onClick={() => { setI(n); setV(undefined); }}>{s && <Icon name={s === 'certo' ? 'check' : 'alert'} size={14} />} {n === 0 ? dayLabel(x.date) : shortDate(x.date)}</button>; })}</div>
    <div className="cfp-v"><span>Pela conta do app, {shortDate(c.from)} a {shortDate(c.to)}</span><b className="num">{brl(k.valor)}</b><span>{pct(k.pacotes)}{k.dias.length ? ` em ${k.dias.length} ${k.dias.length === 1 ? 'dia' : 'dias'}` : ''}</span></div>
    {st && <div className={'cfp-r ' + st} role="status"><Icon name={st === 'certo' ? 'check' : 'alert'} size={20} /><div><b>{st === 'certo' ? 'Veio certinho' : st === 'falta' ? `Faltam ${brl(dif)}` : `Veio ${brl(dif)} a mais`}</b><span>Recebido: {brl(rec)}</span>{ps.map((p, n) => <p key={n}>{fala(p)}</p>)}{st === 'mais' && !ps.length && k.abertas > 0 && <p>Há {pct(k.abertas)} sem marcar nesses dias. Podem explicar uma parte.</p>}</div></div>}
    {k.abertas > 0 && st !== 'mais' && <button className="cfp-a" onClick={() => { onClose(); go('inicio'); }}><Icon name="clock" size={18} /><span>{pct(k.abertas)} desses dias {k.abertas === 1 ? 'está' : 'estão'} sem marcar ({brl(k.abertasValor)}). Marcar antes deixa a conta certa.</span><Icon name="right" size={16} /></button>}
    {recs.length > 0 && <div>{recs.map(r => <div key={r.id} className="kv"><span>{shortDate(r.date)}{r.by ? ` · ${r.by}` : ''}</span><span>{brl(r.amount)} <button className="cfp-x" aria-label={`Apagar ${brl(r.amount)}`} onClick={async () => { await remove(r.id); toast('Apagado', 'ok', { label: 'Desfazer', run: () => void save({ ...r, deleted: false } as any) }); }}><Icon name="trash" size={16} /></button></span></div>)}</div>}
    {(!st || st === 'falta') && <form className="col" style={{ gap: 10 }} onSubmit={e => { e.preventDefault(); void grava(v); }}>
      <Field label={st ? 'Caiu mais alguma coisa?' : 'Quanto caiu na conta?'}><NumInput value={v} onChange={setV} prefix="R$" /></Field>
      <div className="row">{!st && k.valor > 0 && <button type="button" className="btn line lg" disabled={busy} onClick={() => void grava(k.valor)}>Veio certo</button>}<button className="btn lime lg grow" disabled={busy || !v}>Conferir</button></div></form>}
    {st && st !== 'certo' && <button className="btn purple lg block" onClick={() => void copia()}><Icon name="send" size={18} /> Mandar resumo para quem paga</button>}
    {k.dias.length > 0 && <details><summary>Dia por dia</summary>{k.dias.map(d => <div key={d.date} className="kv"><span>{weekdayCap(d.date).slice(0, 3)} {shortDate(d.date)} · {pct(d.pacotes)}{d.rate != null ? ` × ${brl(d.rate)}` : ''}{d.why ? ` · ${d.why}` : ''}</span><span>{brl(d.valor)}</span></div>)}{k.falharam > 0 && <p className="tiny muted">{pct(k.falharam)} não {k.falharam === 1 ? 'deu' : 'deram'} e não {k.falharam === 1 ? 'entra' : 'entram'} na conta.</p>}</details>}
    <p className="tiny muted">Dia do pagamento ou valor por pacote diferente? <a href="#perfil/ganhos">Mudar em Ganhos</a></p>
  </div></Sheet>;
}
/** No Financeiro: o pagamento a conferir, ou como ficou o último. */
export function CartaoPagamento({ data }: { data: Data }) {
  const r = useMemo(() => { const c = ciclos(data.settings, today(), 1)[0], k = conta(data, c.from, c.to), l = soma(data, c), rec = l.reduce((s, x) => s + x.amount, 0); return { c, k, l, st: l.length ? situacao(k.valor, rec) : null, dif: Math.abs(k.valor - rec) }; }, [data]);
  if (!r.k.valor && !r.l.length) return null; const falta = !!aConferir(data, today());
  return <button className={'fin-c pg ' + (r.st || '')} onClick={() => go('financeiro/pagamento')}><span className="badge-ic"><Icon name={r.st === 'certo' ? 'check' : r.st ? 'alert' : 'wallet'} /></span><span className="grow"><b>{r.st === 'certo' ? 'Pagamento certo' : r.st === 'falta' ? `Faltam ${brl(r.dif)} no pagamento` : r.st ? `Vieram ${brl(r.dif)} a mais` : falta ? 'O pagamento veio certo?' : 'Conferir pagamento'}</b><span>{shortDate(r.c.from)} a {shortDate(r.c.to)} · {brl(r.k.valor)}</span></span><Icon name="right" size={18} /></button>;
}
