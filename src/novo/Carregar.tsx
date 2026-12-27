import { useMemo, useState } from 'react';
import { TopBar } from '../components/ui';
import { Icon } from '../components/Icon';
import { addrLine, Morada } from '../components/DeliveryParts';
import { go, toast } from '../lib/store';
import { patch, type Delivery } from '../lib/db';
import { units } from '../lib/calc';
import { numeros } from './paradas';
import { vibra } from './novo';

const LUGARES = ['Porta-malas', 'Banco de trás', 'Banco da frente'];
/** "Pacote nº 7 · Banco de trás": o número é o que foi escrito no pacote e não muda durante o dia. */
export const ondeEsta = (d?: Delivery) => d?.lugar ? `Pacote nº ${d.etq ?? '?'} · ${d.lugar}` : '';
export const NoCarro = ({ d }: { d?: Delivery }) => d?.lugar ? <p className="onde"><Icon name="box" size={18} /><b>Nº {d.etq ?? '?'}</b> {d.lugar}</p> : null;
const chave = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Pôr os pacotes no carro: o último da rota entra primeiro. Toque no pacote e ele fica marcado no lugar escolhido. */
export function Carregar({ pendentes }: { pendentes: Delivery[] }) {
  const [onde, setOnde] = useState(LUGARES[0]), [q, setQ] = useState('');
  const nos = useMemo(() => numeros(pendentes), [pendentes]), no = (d: Delivery) => d.lugar && d.etq ? d.etq : nos.get(d.id) || 0;
  const t = chave(q.trim()), lista = useMemo(() => [...pendentes].sort((a, b) => no(b) - no(a)).filter(d => !t || chave([d.customer, d.street, d.number, d.district, d.tracking, String(no(d))].join(' ')).includes(t)), [pendentes, t, nos]);
  const prontos = pendentes.filter(d => d.lugar).length, mudou = pendentes.some(d => d.lugar && d.etq !== nos.get(d.id)) && !pendentes.some(d => d.status !== 'pendente');
  const toca = async (d: Delivery) => { vibra(8); await patch<Delivery>(d.id, d.lugar === onde ? { lugar: undefined, etq: undefined } : { lugar: onde, etq: no(d) }); if (t) setQ(''); };
  return (
    <>
      <TopBar title="Carregar o carro" backTo="rotas" />
      <div className="page carga">
        <div className="carga-topo">
          <div className="row between"><b>{prontos} de {pendentes.length} no carro</b><span className="small muted">Escreva o número no pacote</span></div>
          <div className="bar"><i style={{ width: `${pendentes.length ? prontos / pendentes.length * 100 : 0}%` }} /></div>
          <div className="seg" role="group" aria-label="Onde estou colocando">{LUGARES.map(l => <button key={l} className={l === onde ? 'on' : ''} aria-pressed={l === onde} onClick={() => setOnde(l)}>{l.replace('Banco de ', '').replace('Banco da ', '').replace(/^./, c => c.toUpperCase())}</button>)}</div>
          <div className="input-wrap"><Icon name="search" size={18} /><input className="input" value={q} onChange={e => setQ(e.target.value)} placeholder="Nome, rua ou rastreio do pacote" aria-label="Achar pacote" />{q && <button className="iconbtn ghost trail" aria-label="Limpar" onClick={() => setQ('')}><Icon name="x" size={16} /></button>}</div>
        </div>
        {mudou && <p className="callout warn small">A ordem da rota mudou depois que você numerou. O número escrito no pacote continua valendo.</p>}
        <div className="pr-lista cartao">{lista.map(d => <button key={d.id} className={'pr pr-toca carga-l' + (d.lugar ? ' pos' : '')} aria-pressed={!!d.lugar} onClick={() => void toca(d)}><span className="carga-n num">{no(d)}</span><span className="pr-t"><b>{addrLine(d) ? <Morada d={d} /> : 'Sem endereço'}</b><span>{d.lugar ? d.lugar : [d.customer, d.district].filter(Boolean).join(' · ')}{units(d) > 1 ? ` · ${units(d)} pacotes` : ''}</span></span><span className="carga-ok">{d.lugar && <Icon name="check" size={18} />}</span></button>)}</div>
        {!lista.length && <p className="muted">{pendentes.length ? 'Nenhum pacote com esse nome.' : 'Sem entregas pendentes neste dia.'}</p>}
        {pendentes.length > 0 && <button className="btn lime lg block" onClick={() => { if (prontos < pendentes.length) toast(`Faltam ${pendentes.length - prontos} pacotes sem lugar marcado`, 'info'); go('rotas'); }}><Icon name="check" size={20} /> {prontos === pendentes.length ? 'Tudo no carro' : 'Voltar à rota'}</button>}
      </div>
    </>
  );
}
