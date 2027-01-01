import { useState } from 'react';
import { diasAbertos } from '../lib/abertas';
import { payFor, periodToday, unitsOf } from '../lib/calc';
import { type Delivery } from '../lib/db';
import { brl, today, tomorrow } from '../lib/format';
import { type Data } from '../lib/store';
import { ReturnsSheet } from './DeliveryParts';
import { ListaAbertas } from './FecharDias';
import { Icon } from './Icon';
import { Sheet } from './ui';

const K = 'b2-dia-fechado';
export const diaFechado = () => { try { return localStorage.getItem(K) === today(); } catch { return false; } };
export function resumoHoje(data: Data) {
  const t = today(), l = data.deliveries.filter(d => d.date === t), feitas = l.filter(d => d.status === 'entregue');
  // a reagendada já mudou de dia, mas a tentativa foi hoje
  const nao = [...l.filter(d => d.status === 'falhou'), ...data.deliveries.filter(d => d.date > t && d.rescheduledFrom === t && d.failReason)];
  return { feitas, nao, falta: l.filter(d => d.status === 'pendente'), devolver: data.deliveries.filter(d => d.returnState === 'devolver') };
}

/** Uma tela só para encerrar: o que ficou por marcar, o que volta para a base e quanto sobrou. */
export function FechoDia({ data, open, jornada, onClose, onKm }: { data: Data; open: boolean; jornada: boolean; onClose: () => void; onKm: () => void }) {
  const [rets, setRets] = useState(false); if (!open) return null;
  const r = resumoHoje(data), p = periodToday(data), dias = diasAbertos(data.deliveries, tomorrow()), falta = dias.reduce((s, d) => s + d.itens.length, 0);
  const motivos = new Map<string, number>(); r.nao.forEach(d => { const m = (d.failReason || 'Sem motivo').split(':')[0]; motivos.set(m, (motivos.get(m) || 0) + 1); });
  const fim = () => { try { localStorage.setItem(K, today()); } catch { /* */ } onClose(); if (jornada) onKm(); };
  return <>
    <Sheet open={open && !rets} onClose={onClose} title="Fechar o dia">
      <div className="col" style={{ gap: 14 }}>
        <div className="live-kpis"><div><span>Entregues</span><b>{r.feitas.length}</b></div><div><span>Não deu</span><b>{r.nao.length}</b></div><div><span>Pacotes</span><b>{unitsOf(r.feitas)}</b></div>
          <div><span>Ganho</span><b>{brl(r.feitas.reduce((s, d) => s + payFor(d, data), 0))}</b></div><div><span>Gasto</span><b>{brl(p.spending)}</b></div><div><span>Sobrou</span><b className={p.profit < 0 ? 'bad' : ''}>{brl(p.profit)}</b></div></div>
        {!p.kmReal && p.km > 0 && <p className="tiny muted">Combustível estimado. Com o km do painel, o valor fica exato.</p>}
        {motivos.size > 0 && <p className="small"><b>Não deu:</b> {[...motivos].sort((a, b) => b[1] - a[1]).map(([m, n]) => `${m.toLowerCase()} (${n})`).join(', ')}</p>}
        {r.devolver.length > 0 && <button className="card row fecho-l" onClick={() => setRets(true)}><Icon name="undo" /><span className="grow">{r.devolver.length === 1 ? '1 pacote para devolver à base' : `${r.devolver.length} pacotes para devolver à base`}</span><Icon name="right" size={18} /></button>}
        {falta > 0 ? <><div className="callout warn"><Icon name="alert" /><p>{falta === 1 ? 'Falta 1 entrega sem marcar.' : `Faltam ${falta} entregas sem marcar.`} Acerte agora para o ganho ficar certo.</p></div><ListaAbertas data={data} dias={dias} /></>
          : <div className="callout good"><Icon name="check" /><p>Tudo marcado. Nada ficou para trás.</p></div>}
        <button className={'btn lg block ' + (falta ? 'soft' : 'lime')} onClick={fim}><Icon name="flag" size={18} /> {jornada ? 'Anotar o km e fechar' : falta ? 'Fechar assim mesmo' : 'Fechar o dia'}</button>
      </div>
    </Sheet>
    <ReturnsSheet items={r.devolver} open={rets} onClose={() => setRets(false)} />
  </>;
}
