import { useLiveQuery } from 'dexie-react-hooks';
import { all, firme, type Delivery } from '../lib/db';
import { normStreet } from '../lib/geo';
import { lembra, type MRow } from '../lib/memoria';
import { shortDate } from '../lib/format';
import { Icon } from './Icon';
import { Field } from './ui';

export const useMemoria = (d: Delivery | null | undefined) => useLiveQuery(async () => d && d.number ? lembra(d as MRow, await firme(() => all<Delivery>('delivery')) as MRow[], normStreet) : null, [d?.id, d?.updated_at, d?.street, d?.number]);

/** O que já se sabe desta casa: dica, quantas vezes e se costuma não ter ninguém. */
export function NaPorta({ d }: { d: Delivery }) {
  const m = useMemoria(d); if (!m) return null;
  const hist = [m.vezes > 0 && `${m.vezes === 1 ? 'Já entregou aqui 1 vez' : `Já entregou aqui ${m.vezes} vezes`}${m.ultima ? ` (${shortDate(m.ultima.date)}${m.ultima.hora != null ? `, às ${m.ultima.hora}h` : ''})` : ''}`, m.ausente > 0 && (m.ausente === 1 ? 'Já ficou sem ninguém 1 vez' : `Já ficou sem ninguém ${m.ausente} vezes`), m.recebeu && `Recebeu: ${m.recebeu}`].filter(Boolean);
  const dica = m.dica && m.dica !== d.notes?.trim() ? m.dica : '';
  if (!dica && !hist.length) return null;
  return <div className={'porta' + (m.ausente ? ' av' : '')}><Icon name={m.ausente ? 'alert' : 'home'} size={18} /><div>{dica && <b>{dica}</b>}{hist.length > 0 && <span>{hist.join(' · ')}</span>}</div></div>;
}

const PRONTAS = ['Campainha não funciona', 'Casa dos fundos', 'Tem cachorro', 'Deixar no vizinho'];
/** Campo curto ao marcar: fica guardado para a próxima entrega na mesma casa. */
export function CampoDica({ valor, muda }: { valor: string; muda: (v: string) => void }) {
  return <div className="col" style={{ gap: 8 }}><Field label="Dica desta casa (aparece na próxima vez)"><input className="input" maxLength={120} value={valor} onChange={e => muda(e.target.value)} placeholder="Portão azul, tocar duas vezes…" /></Field>
    <div className="v3-chips">{PRONTAS.map(p => { const on = valor.includes(p); return <button type="button" key={p} aria-pressed={on} onClick={() => muda(on ? valor.replace(p, '').replace(/^[,\s]+|[,\s]+$/g, '').replace(/,\s*,/g, ',') : [valor.trim(), p].filter(Boolean).join(', ').slice(0, 120))}>{p}</button>; })}</div></div>;
}
