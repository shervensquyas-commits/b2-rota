import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';
import { vibra, calma } from '../novo/novo';

export interface Cartaz { id: string; nome: string; data: string; img: string; cor: string }
/** Galeria em anel: os cartazes ficam numa parede curva em volta de quem olha. Arraste para girar, toque no do meio para abrir. */
export function Anel({ itens, atual, muda, abre }: { itens: Cartaz[]; atual: number; muda: (i: number) => void; abre: () => void }) {
  const n = itens.length, passo = 360 / Math.max(n, 15), palco = useRef<HTMLDivElement>(null), roda = useRef<HTMLDivElement>(null), pos = useRef(atual), vel = useRef(0), alvo = useRef(atual), g = useRef<{ x: number; p: number; ux: number; ut: number; andou: boolean } | null>(null), raf = useRef(0), [vez, setVez] = useState(atual);
  const lim = (v: number) => Math.max(0, Math.min(n - 1, v));
  const pinta = () => {
    const r = roda.current; if (!r) return;
    for (let i = 0; i < r.children.length; i++) { const e = r.children[i] as HTMLElement, d = i - pos.current, a = Math.abs(d); e.style.visibility = a > 3.6 ? 'hidden' : 'visible'; e.style.transform = `rotateY(${d * passo}deg) translateZ(calc(var(--raio) * -1)) rotateY(${d * -4}deg) scale(${1 + Math.max(0, 1 - a) * .1})`; e.style.setProperty('--luz', String(Math.max(0, 1 - a * .8))); e.style.opacity = String(Math.max(.25, 1 - a * .2)); }
    const k = lim(Math.round(pos.current)); if (k !== vezRef.current) { vezRef.current = k; setVez(k); vibra(4); }
  };
  const vezRef = useRef(atual);
  const anda = () => { cancelAnimationFrame(raf.current); let ant = performance.now(); const f = (t: number) => { const dt = Math.min(.04, (t - ant) / 1000); ant = t; vel.current += ((alvo.current - pos.current) * 120 - vel.current * 19) * dt; pos.current += vel.current * dt; if (Math.abs(alvo.current - pos.current) < .002 && Math.abs(vel.current) < .02) { pos.current = alvo.current; vel.current = 0; pinta(); return; } pinta(); raf.current = requestAnimationFrame(f); }; raf.current = requestAnimationFrame(f); };
  const vai = (i: number) => { alvo.current = lim(i); if (calma()) { pos.current = alvo.current; pinta(); } else anda(); };
  useEffect(() => { pinta(); return () => cancelAnimationFrame(raf.current); }, [n]);
  useEffect(() => { muda(vez); }, [vez]);
  const desce = (e: React.PointerEvent) => { cancelAnimationFrame(raf.current); vel.current = 0; g.current = { x: e.clientX, p: pos.current, ux: e.clientX, ut: e.timeStamp, andou: false }; };
  const mexe = (e: React.PointerEvent) => { const s = g.current; if (!s) return; const d = e.clientX - s.x; if (!s.andou) { if (Math.abs(d) < 7) return; s.andou = true; try { palco.current?.setPointerCapture(e.pointerId); } catch { /* */ } } let p = s.p - d / 118; if (p < 0) p *= .3; if (p > n - 1) p = n - 1 + (p - n + 1) * .3; const dt = e.timeStamp - s.ut; if (dt > 0) { vel.current = vel.current * .5 - (e.clientX - s.ux) / 118 / (dt / 1000) * .5; s.ux = e.clientX; s.ut = e.timeStamp; } pos.current = p; pinta(); };
  const solta = () => { const s = g.current; g.current = null; if (s?.andou) { vai(Math.round(pos.current + vel.current * .16)); const para = (ev: Event) => { ev.stopPropagation(); ev.preventDefault(); }; addEventListener('click', para, { capture: true, once: true }); setTimeout(() => removeEventListener('click', para, true), 60); } };
  const it = itens[vez] || itens[0];
  return (
    <div className="anel" style={{ ['--cor' as any]: it?.cor }} role="group" aria-label="Aberturas de cada época">
      <div className="anel-palco" ref={palco} onPointerDown={desce} onPointerMove={mexe} onPointerUp={solta} onPointerCancel={solta} tabIndex={0} onKeyDown={e => { if (e.key === 'ArrowRight') vai(vez + 1); else if (e.key === 'ArrowLeft') vai(vez - 1); else if (e.key === 'Enter') abre(); }}>
        <div className="anel-roda" ref={roda}>{itens.map((c, i) => <button key={c.id} tabIndex={-1} aria-label={i === vez ? `Ver a abertura: ${c.nome}` : c.nome} style={{ ['--c' as any]: c.cor }} onClick={() => (i === vez ? abre() : vai(i))}><img src={c.img} alt="" draggable={false} onError={e => { const t = e.currentTarget; if (!/b2\.webp/.test(t.src)) t.src = '/media/capas/b2.webp'; }} /><i className="anel-luz" /></button>)}</div>
        <span className="anel-chao" aria-hidden="true" />
      </div>
      <div className="anel-pe"><button className="iconbtn" aria-label="Anterior" disabled={vez <= 0} onClick={() => vai(vez - 1)}><Icon name="left" size={22} /></button><div aria-live="polite"><b key={it?.id}>{it?.nome}</b><span>{it?.data}</span></div><button className="iconbtn" aria-label="Próxima" disabled={vez >= n - 1} onClick={() => vai(vez + 1)}><Icon name="right" size={22} /></button></div>
      <button className="btn lime lg block" onClick={abre}><Icon name="play" /> Ver a abertura</button>
    </div>
  );
}
