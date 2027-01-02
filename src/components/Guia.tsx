import { useEffect, useRef, useState } from 'react';
import { GUIAS, VG } from '../lib/guias';
import { calaFaq, falaFaq } from '../lib/voz';
import { KB_ITEMS } from '../lib/kb';
import { Icon } from './Icon';

export const abreGuia = (id: string) => window.dispatchEvent(new CustomEvent('b2-guia', { detail: id }));
const TEMPO = 5500;
/** Passo a passo em tela cheia: anda sozinho, e a pessoa pode tocar para avançar, voltar ou parar. */
export function GuiaTela() {
  const [id, setId] = useState(''), [i, setI] = useState(0), [para, setPara] = useState(false), caixa = useRef<HTMLDivElement>(null), antes = useRef<HTMLElement | null>(null);
  const g = GUIAS.find(x => x.id === id), p = g?.passos[i], fim = !!g && i === g.passos.length - 1, calmo = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fecha = () => { setId(''); calaFaq(); antes.current?.focus?.(); };
  useEffect(() => { const f = (e: Event) => { const d = (e as CustomEvent).detail; if (!GUIAS.some(x => x.id === d)) return; antes.current = document.activeElement as HTMLElement; setI(0); setPara(calmo); setId(d); const k = KB_ITEMS.find(x => x.guia === d); if (k) void falaFaq(k.id); }; addEventListener('b2-guia', f); return () => removeEventListener('b2-guia', f); }, []);
  useEffect(() => { if (!g || para || fim) return; const t = setTimeout(() => setI(x => x + 1), TEMPO); return () => clearTimeout(t); }, [id, i, para]);
  useEffect(() => { if (!g) return; caixa.current?.focus(); const ov = document.body.style.overflow; document.body.style.overflow = 'hidden'; const im = new Image(); g.passos.forEach(x => { new Image().src = `/media/guias/${x.img}?v=${VG}`; }); void im; return () => { document.body.style.overflow = ov; }; }, [id]);
  if (!g || !p) return null; const vai = (n: number) => { setPara(true); if (n >= 0 && n < g.passos.length) setI(n); };
  return <div className="guia" role="dialog" aria-modal="true" aria-label={g.t} tabIndex={-1} ref={caixa} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); fecha(); } if (e.key === 'ArrowRight') vai(i + 1); if (e.key === 'ArrowLeft') vai(i - 1); }}>
    <div className="guia-b" aria-hidden="true">{g.passos.map((_, n) => <i key={n} className={n < i || (n === i && (para || fim)) ? 'ok' : n === i ? 'vai' : ''}><b key={i} style={{ animationDuration: TEMPO + 'ms' }} /></i>)}</div>
    <div className="guia-t"><b>{g.t}</b><button aria-label={para ? 'Continuar sozinho' : 'Parar'} onClick={() => setPara(!para)}><Icon name={para ? 'play' : 'pause'} size={20} /></button><button aria-label="Fechar" onClick={fecha}><Icon name="x" size={22} /></button></div>
    <div className="guia-c"><div className="guia-f" key={i}><img src={`/media/guias/${p.img}?v=${VG}`} alt={`Tela do app: ${p.t}`} />{p.x != null && <span className="guia-d" style={{ left: p.x + '%', top: p.y + '%' }} aria-hidden="true" />}</div></div>
    <p className="guia-l" aria-live="polite"><span>{i + 1}</span>{p.t}</p>
    <div className="guia-p"><button className="btn soft lg" disabled={!i} onClick={() => vai(i - 1)}>Voltar</button>{fim ? <button className="btn lime lg grow" onClick={fecha}>Entendi</button> : <button className="btn lime lg grow" onClick={() => vai(i + 1)}>Próximo</button>}</div>
  </div>;
}
