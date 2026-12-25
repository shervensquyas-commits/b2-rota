import { useState } from 'react';
import { Sheet } from './ui';
import { Icon, WhatsIcon } from './Icon';
import { addrLine } from './DeliveryParts';
import { waLink } from '../lib/format';
import { patch, type Delivery } from '../lib/db';
import { textoAviso, temZap, type Aviso } from '../lib/recado';
import { go } from '../lib/store';

export interface Parada { d: Delivery; min: number | null }
const TIPOS: [Aviso, string][] = [['caminho', 'A caminho'], ['cheguei', 'Cheguei'], ['ausente', 'Não atendeu']];
const hh = (iso?: string) => iso ? new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '';

/** Avisar os clientes das próximas paradas. O app só prepara o texto: quem toca em enviar é ela, no WhatsApp. */
export function Avisar({ open, onClose, paradas }: { open: boolean; onClose: () => void; paradas: Parada[] }) {
  const [tipo, setTipo] = useState<Aviso>('caminho'), [todas, setTodas] = useState(false);
  const com = paradas.filter(p => temZap(p.d)), sem = paradas.length - com.length, vez = com.find(p => !p.d.avisadoEm)?.d.id, lista = todas ? com : com.slice(0, 5), previa = com.find(p => p.d.id === vez) || com[0];
  return (
    <Sheet open={open} onClose={onClose} title="Avisar clientes">
      <div className="col" style={{ gap: 14 }}>
        {com.length === 0 ? <div className="callout"><Icon name="info" /><p>{paradas.length ? 'Nenhuma das próximas entregas tem telefone. A lista da transportadora não traz o número, mas a etiqueta quase sempre traz: fotografe a etiqueta ou escreva o telefone na entrega.' : 'Não há entregas pendentes.'}</p></div> : <>
          <div className="seg" role="group" aria-label="Tipo de aviso">{TIPOS.map(([k, t]) => <button key={k} className={tipo === k ? 'on' : ''} aria-pressed={tipo === k} onClick={() => setTipo(k)}>{t}</button>)}</div>
          <div className="zap-previa"><p>{textoAviso(previa.d, tipo, previa.min)}</p></div>
          <div className="list">{lista.map(({ d, min }, i) => <div key={d.id} className={'li zap-li' + (d.id === vez && tipo === 'caminho' ? ' vez' : '')}><span className="col grow" style={{ gap: 0, minWidth: 0 }}><b className="t">{d.customer || addrLine(d)}</b><span className="s">{[d.customer && addrLine(d), min != null && (min <= 8 ? 'chegando' : `em ${Math.round(min)} min`)].filter(Boolean).join(' · ')}</span>{d.avisadoEm && <span className="zap-ok"><Icon name="check" size={13} /> avisado às {hh(d.avisadoEm)}</span>}</span>
            <a className="btn zap" href={`${waLink(d.phone)}?text=${encodeURIComponent(textoAviso(d, tipo, min))}`} target="_blank" rel="noreferrer" aria-label={`Avisar ${d.customer || 'cliente'} no WhatsApp`} onClick={() => { if (tipo !== 'ausente') void patch<Delivery>(d.id, { avisadoEm: new Date().toISOString() }); }}><WhatsIcon size={19} /> {d.avisadoEm && tipo === 'caminho' ? 'De novo' : i === 0 || d.id === vez ? 'Avisar' : 'Avisar'}</a></div>)}</div>
          {com.length > 5 && <button className="btn ghost sm" onClick={() => setTodas(!todas)}>{todas ? 'Só as próximas 5' : `Ver todas as ${com.length}`}</button>}
          <p className="tiny muted" style={{ margin: 0 }}>Abre o WhatsApp com o texto pronto e você toca em enviar.{sem > 0 ? ` ${sem} ${sem === 1 ? 'entrega está' : 'entregas estão'} sem telefone.` : ''} Avise com o carro parado.</p>
        </>}
        {sem > 0 && com.length === 0 && paradas[0] && <button className="btn soft block" onClick={() => { onClose(); go('entregas/editar/' + paradas[0].d.id); }}><Icon name="edit" size={18} /> Pôr telefone na próxima</button>}
      </div>
    </Sheet>
  );
}
