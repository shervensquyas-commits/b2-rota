import { useMemo, useState } from 'react';
import { abreGuia } from '../components/Guia';
import { Icon } from '../components/Icon';
import { GUIAS, VG } from '../lib/guias';
import { ASSUNTOS, KB_ITEMS, searchKB, type Assunto, type KB } from '../lib/kb';
import { go } from '../lib/store';
import { acorda, falaFaq, vozAtual } from '../lib/voz';

const Item = ({ k }: { k: KB }) => <details className="duv"><summary>{k.q}</summary><div><p>{k.a}</p><div className="row wrap" style={{ gap: 8 }}>
  {k.guia && <button className="btn purple sm" onClick={() => abreGuia(k.guia!)}><Icon name="play" size={15} /> Ver passo a passo</button>}
  {k.fala && vozAtual() && <button className="btn soft sm" onClick={() => { acorda(); void falaFaq(k.id); }}><Icon name="volume" size={15} /> Ouvir</button>}
  {k.go && <button className="btn soft sm" onClick={() => go(k.go!)}>Abrir no app <Icon name="right" size={15} /></button>}</div></div></details>;

/** Guias com as telas de verdade e as perguntas frequentes, com busca. Funciona sem internet. */
export function Duvidas() {
  const [q, setQ] = useState(''), achou = useMemo(() => q.trim().length > 1 ? searchKB(q, 6) : null, [q]);
  return <div className="col" style={{ gap: 18 }}>
    <label className="duv-q"><Icon name="search" size={20} /><input className="input" type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="O que você quer fazer?" aria-label="Procurar dúvida" /></label>
    {achou ? <div className="duv-l">{achou.map(k => <Item key={k.id} k={k} />)}{!achou.length && <div className="col" style={{ gap: 12, padding: 16 }}><p>Não achei isso aqui. Pergunte ao B2-Bot do seu jeito.</p><button className="btn purple" onClick={() => dispatchEvent(new CustomEvent('b2-ask', { detail: q }))}>Perguntar ao B2-Bot</button></div>}</div> : <>
      <section className="col" style={{ gap: 10 }}><h2 className="duv-h">Passo a passo</h2><div className="duv-g">{GUIAS.map(g => <button key={g.id} onClick={() => abreGuia(g.id)}><span><img src={`/media/guias/${g.passos[0].img}?v=${VG}`} alt="" loading="lazy" /><i><Icon name="play" size={20} /></i></span><b>{g.t}</b><small>{g.passos.length} passos</small></button>)}</div></section>
      {(Object.keys(ASSUNTOS) as Assunto[]).map(a => <section key={a} className="col" style={{ gap: 8 }}><h2 className="duv-h"><Icon name={ASSUNTOS[a][1]} size={19} /> {ASSUNTOS[a][0]}</h2><div className="duv-l">{KB_ITEMS.filter(k => k.em === a).map(k => <Item key={k.id} k={k} />)}</div></section>)}
      <button className="btn soft lg block" onClick={() => go('perfil/ajuda')}><Icon name="alert" size={18} /> Algo não está funcionando</button></>}
  </div>;
}
