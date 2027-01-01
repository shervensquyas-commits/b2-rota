import { useEffect, useMemo, useState } from 'react';
import { diasAbertos } from '../lib/abertas';
import { payFor } from '../lib/calc';
import { getSession, patchMany, type Delivery } from '../lib/db';
import { brl, shortDate, today, tomorrow, weekday } from '../lib/format';
import { toast, type Data } from '../lib/store';
import { onRoute } from '../lib/version';
import { scheduleSync } from '../lib/sync';
import { addrLine, Morada } from './DeliveryParts';
import { Icon } from './Icon';
import { Sheet } from './ui';

const K = 'b2-fechar-depois', lido = () => { try { return localStorage.getItem(K); } catch { return null; } };
type Acao = 'entregue' | 'falhou' | 'hoje' | 'amanha' | 'tirar';
const FEITO: Record<Acao, string> = { entregue: 'marcadas como entregues', falhou: 'marcadas como não entregues', hoje: 'trazidas para hoje', amanha: 'deixadas para amanhã', tirar: 'repetidas tiradas' };

/** No Início: dias passados com entregas que ninguém marcou. Nada muda sem a pessoa confirmar. */
export function FecharDias({ data }: { data: Data }) {
  const hoje = today(), [open, setOpen] = useState(false), [depois, setDepois] = useState(lido() === hoje);
  const dias = useMemo(() => diasAbertos(data.deliveries, hoje), [data.deliveries, hoje]), n = dias.reduce((s, d) => s + d.itens.length, 0);
  if (!open && (!n || depois || onRoute())) return null;
  return <>
    {n > 0 && <div className="card fdia rise"><span className="badge-ic"><Icon name="calendar" /></span><button className="fdia-t" onClick={() => setOpen(true)}><b>{n === 1 ? '1 entrega ficou sem marcar' : `${n} entregas ficaram sem marcar`}</b><span>{dias.length === 1 ? `De ${shortDate(dias[0].date)}` : `De ${dias.length} dias`}. Toque para acertar o ganho.</span></button><button className="iconbtn" aria-label="Lembrar amanhã" onClick={() => { try { localStorage.setItem(K, hoje); } catch { /* */ } setDepois(true); }}><Icon name="x" size={18} /></button></div>}
    <Sheet open={open} onClose={() => setOpen(false)} title="O que aconteceu com estas?"><ListaAbertas data={data} dias={dias} fim={() => setOpen(false)} /></Sheet>
  </>;
}

export function ListaAbertas({ data, dias, fim }: { data: Data; dias: ReturnType<typeof diasAbertos<Delivery>>; fim?: () => void }) {
  const [dia, setDia] = useState(dias[0]?.date || ''), [dentro, setDentro] = useState<Set<string>>(new Set()), [busy, setBusy] = useState(false);
  const d = dias.find(x => x.date === dia) || dias[0];
  useEffect(() => { setDentro(new Set()); }, [d?.date]);
  if (!d) return <div className="col" style={{ gap: 14 }}><p>Tudo certo. Não ficou nenhuma entrega sem marcar.</p>{fim && <button className="btn lime lg block" onClick={fim}>Fechar</button>}</div>;
  const rep = d.itens.filter(x => d.repetidas.has(x.id)), novas = d.itens.filter(x => !d.repetidas.has(x.id)), sel = novas.filter(x => dentro.has(x.id)), ganho = sel.reduce((s, x) => s + payFor(x, data), 0);
  const faz = async (l: Delivery[], a: Acao) => {
    if (!l.length || busy) return; setBusy(true); const eu = getSession()?.name, feitas: Delivery[] = [];
    try {
      // sem hora de entrega: não foi medida, e assim não estraga as previsões de tempo do app
      await patchMany(l.map(x => ({ id: x.id, changes: (a === 'entregue' ? { status: 'entregue', doneBy: eu } : a === 'falhou' ? { status: 'falhou', failReason: 'Marcada depois', doneBy: eu } : a === 'hoje' || a === 'amanha' ? { date: a === 'hoje' ? today() : tomorrow(), rescheduledFrom: x.date, seq: undefined, trip: undefined } : { deleted: true } as Partial<Delivery>) }))); feitas.push(...l);
    } catch { toast('Não consegui marcar todas. Tente de novo.', 'err'); }
    setBusy(false); scheduleSync(300);
    if (feitas.length) toast(`${feitas.length} ${feitas.length === 1 ? FEITO[a].replace(/s\b/g, '') : FEITO[a]}`, 'ok', { label: 'Desfazer', run: async () => { await patchMany(feitas.map(x => ({ id: x.id, changes: ({ status: x.status, date: x.date, doneBy: x.doneBy, failReason: x.failReason, rescheduledFrom: x.rescheduledFrom, seq: x.seq, trip: x.trip, deleted: false } as Partial<Delivery>) }))); scheduleSync(300); } });
  };
  const muda = (id: string) => setDentro(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  return (
    <div className="col" style={{ gap: 14 }}>
      {dias.length > 1 && <div className="v3-chips" role="group" aria-label="Dia">{dias.map(x => <button key={x.date} aria-pressed={x.date === d.date} onClick={() => setDia(x.date)}>{shortDate(x.date)} · {x.itens.length}</button>)}</div>}
      {rep.length > 0 && <div className="callout"><Icon name="check" /><div className="grow"><p>{rep.length === 1 ? '1 já aparece entregue' : `${rep.length} já aparecem entregues`} em outro dia. É a mesma entrega, repetida na lista.</p><button className="btn soft sm" style={{ marginTop: 8 }} disabled={busy} onClick={() => void faz(rep, 'tirar')}>Tirar {rep.length === 1 ? 'a repetida' : 'as repetidas'}</button></div></div>}
      {novas.length > 0 && <>
        <div className="row between"><b>{weekday(d.date)}, {shortDate(d.date)}</b><button className="btn soft sm" onClick={() => setDentro(sel.length ? new Set() : new Set(novas.map(x => x.id)))}>{sel.length ? 'Desmarcar todas' : 'Marcar todas'}</button></div>
        <div className="pr-lista cartao fdia-l">{novas.map(x => <label key={x.id} className="pr pr-toca"><input type="checkbox" checked={dentro.has(x.id)} onChange={() => muda(x.id)} /><span className="pr-t"><b>{addrLine(x) ? <Morada d={x} /> : 'Sem endereço'}</b><span>{[x.district, x.customer].filter(Boolean).join(' · ')}</span></span></label>)}</div>
        <div className="fdia-b"><button className="btn lime lg block" disabled={busy || !sel.length} onClick={() => void faz(sel, 'entregue')}><Icon name="check" size={20} /> {busy ? 'Salvando…' : !sel.length ? 'Escolha as que entregou' : `Entreguei ${sel.length === 1 ? 'esta' : `estas ${sel.length}`} · ${brl(ganho)}`}</button>
          <div className="row"><button className="btn soft grow" disabled={busy || !sel.length} onClick={() => void faz(sel, 'falhou')}>Não entreguei</button><button className="btn soft grow" disabled={busy || !sel.length} onClick={() => void faz(sel, d.date === today() ? 'amanha' : 'hoje')}>{d.date === today() ? 'Fica para amanhã' : 'Levar hoje'}</button></div></div>
      </>}
    </div>
  );
}
