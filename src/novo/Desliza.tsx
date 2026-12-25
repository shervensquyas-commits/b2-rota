import { useRef, type ReactNode } from 'react';
import { Icon } from '../components/Icon';
import { vibra } from './novo';

/** Linha que desliza: para a direita entrega, para a esquerda não deu. Só abre a confirmação; não marca nada sozinha. */
export function Desliza({ children, sim, nao, className = '' }: { children: ReactNode; sim: () => void; nao: () => void; className?: string }) {
  const el = useRef<HTMLDivElement>(null), fr = useRef<HTMLDivElement>(null), g = useRef<{ x: number; y: number; id: number; vai: boolean; d: number; cruzou: boolean } | null>(null), LIM = 92;
  const poe = (d: number, anima: boolean) => { const f = fr.current, e = el.current; if (!f || !e) return; f.style.transition = anima ? 'transform .38s cubic-bezier(.2,1.3,.4,1)' : 'none'; f.style.transform = d ? `translate3d(${d}px,0,0)` : ''; e.dataset.lado = d > 0 ? 'sim' : d < 0 ? 'nao' : ''; e.style.setProperty('--f', String(Math.min(1, Math.abs(d) / LIM))); e.classList.toggle('pronto', Math.abs(d) >= LIM); };
  const fim = (vale: boolean) => { const s = g.current; g.current = null; if (!s?.vai) return; const d = s.d; poe(0, true); const para = (ev: Event) => { ev.stopPropagation(); ev.preventDefault(); }; addEventListener('click', para, { capture: true, once: true }); setTimeout(() => removeEventListener('click', para, true), 60); if (vale && Math.abs(d) >= LIM) { vibra([10, 30, 14]); (d > 0 ? sim : nao)(); } };
  return (
    <div ref={el} className={'desliza ' + className}
      onPointerDown={e => { if (e.button > 0) return; g.current = { x: e.clientX, y: e.clientY, id: e.pointerId, vai: false, d: 0, cruzou: false }; }}
      onPointerMove={e => { const s = g.current; if (!s || s.id !== e.pointerId) return; const dx = e.clientX - s.x, dy = e.clientY - s.y; if (!s.vai) { if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { g.current = null; return; } if (Math.abs(dx) < 12) return; s.vai = true; try { el.current!.setPointerCapture(e.pointerId); } catch { /* */ } } e.stopPropagation(); s.d = Math.sign(dx) * Math.min(150, Math.abs(dx) > LIM ? LIM + (Math.abs(dx) - LIM) * .4 : Math.abs(dx)); const c = Math.abs(s.d) >= LIM; if (c !== s.cruzou) { s.cruzou = c; if (c) vibra(); } poe(s.d, false); }}
      onPointerUp={() => fim(true)} onPointerCancel={() => fim(false)}>
      <span className="desliza-f sim" aria-hidden="true"><Icon name="check" size={24} /> Entregue</span>
      <span className="desliza-f nao" aria-hidden="true">Não deu <Icon name="x" size={24} /></span>
      <div ref={fr} className="desliza-frente">{children}</div>
    </div>
  );
}
