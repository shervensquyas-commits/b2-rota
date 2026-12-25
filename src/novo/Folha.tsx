import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from '../components/Icon';
import { useSeason } from '../lib/season';
import { vibra } from './novo';
/** Espaço do mapa que fica livre: em baixo no celular, à esquerda na tela larga. */
export const folgaDe = (topo: number, tapa: number) => innerWidth >= 900 || (innerWidth >= 640 && innerHeight <= 540) ? { top: topo, bottom: 50, left: 50, right: Math.min(410, innerWidth * .46) + 60 } : { top: topo, bottom: tapa + 22, left: 40, right: 44 };

export type Altura = 'baixa' | 'meia' | 'cheia';
export interface FolhaRef { vai(a: Altura): void; topo(): void }
const ORDEM: Altura[] = ['baixa', 'meia', 'cheia'];
/** Folha arrastável por cima do mapa, com três paragens. A lista só rola quando a folha está cheia. */
export const Folha = forwardRef<FolhaRef, { cabeca: ReactNode; children: ReactNode; baixa: number; vazia?: boolean; aoMudar?: (a: Altura, px: number) => void }>(function Folha({ cabeca, children, baixa, vazia, aoMudar }, ref) {
  const festa = useSeason(), el = useRef<HTMLDivElement>(null), corpo = useRef<HTMLDivElement>(null), [alt, setAlt] = useState<Altura>(vazia ? 'baixa' : 'meia'), era = useRef(vazia);
  /** Altura do que há para mostrar: a folha nunca abre para uma área vazia. */
  const cheio = () => { const e = el.current, c = corpo.current, u = c?.lastElementChild; if (!e || !c || !u) return 0; return Math.ceil(u.getBoundingClientRect().bottom - e.getBoundingClientRect().top + c.scrollTop) + (document.querySelector('.barra') ? 116 : 24); };
  const px = (a: Altura) => { const h = innerHeight, max = Math.max(Math.min(baixa, h * .6), Math.min(h - 74, cheio() || h - 74)); return a === 'baixa' || vazia ? Math.min(baixa, h * .6) : Math.min(max, a === 'meia' ? Math.max(baixa + 70, Math.round(h * .6)) : h - 74); };
  const total = () => innerHeight - 74, y = (a: Altura) => total() - px(a), g = useRef<{ y0: number; t0: number; id: number; vai: boolean; ult: number; ut: number; v: number } | null>(null);
  const poe = (v: number, anima: boolean) => { const e = el.current; if (!e) return; e.style.transition = anima ? '' : 'none'; e.style.transform = `translate3d(0,${v}px,0)`; };
  const muda = (a: Altura) => { setAlt(a); poe(y(a), true); aoMudar?.(a, px(a)); };
  useImperativeHandle(ref, () => ({ vai: muda, topo: () => corpo.current?.scrollTo({ top: 0 }) }));
  useLayoutEffect(() => { poe(y(alt), false); aoMudar?.(alt, px(alt)); const f = () => { poe(y(alt), false); aoMudar?.(alt, px(alt)); }; addEventListener('resize', f); return () => removeEventListener('resize', f); }, [baixa, alt]);
  useEffect(() => { if (era.current !== vazia) { era.current = vazia; muda(vazia ? 'baixa' : 'meia'); } }, [vazia]);
  useEffect(() => { const c = el.current?.parentElement; if (!c) return; const f = () => { if (c.scrollTop) c.scrollTop = 0; }; f(); c.addEventListener('scroll', f); return () => c.removeEventListener('scroll', f); }, []);
  useEffect(() => { if (alt !== 'cheia') corpo.current?.scrollTo({ top: 0 }); }, [alt]);
  const desce = (e: React.PointerEvent) => { if (vazia || e.button > 0 || (e.target as HTMLElement).closest('input,select')) return; g.current = { y0: e.clientY, t0: y(alt), id: e.pointerId, vai: false, ult: e.clientY, ut: e.timeStamp, v: 0 }; };
  const mexe = (e: React.PointerEvent, topo: boolean) => { const s = g.current; if (!s || s.id !== e.pointerId) return; const d = e.clientY - s.y0; if (!s.vai) { if (Math.abs(d) < 8) return; if (!topo && alt === 'cheia') { g.current = null; return; } s.vai = true; try { el.current!.setPointerCapture(e.pointerId); } catch { /* */ } } const dt = e.timeStamp - s.ut; if (dt > 0) { s.v = s.v * .6 + (e.clientY - s.ult) / dt * .4; s.ult = e.clientY; s.ut = e.timeStamp; } let v = s.t0 + d; const lim = y('baixa'); if (v < 0) v *= .25; if (v > lim) v = lim + (v - lim) * .25; poe(v, false); };
  const solta = (e: React.PointerEvent) => { const s = g.current; g.current = null; if (!s?.vai) return; const v = s.t0 + e.clientY - s.y0, prev = v + s.v * 180; let m = alt, q = 1e9; for (const a of ORDEM) { const k = Math.abs(y(a) - prev); if (k < q) { q = k; m = a; } } if (m !== alt) vibra(); muda(m); const para = (ev: Event) => { ev.stopPropagation(); ev.preventDefault(); }; addEventListener('click', para, { capture: true, once: true }); setTimeout(() => removeEventListener('click', para, true), 60); };
  return (
    <div ref={el} className={'folha ' + alt + (vazia ? ' presa' : '')} onPointerUp={solta} onPointerCancel={solta} onPointerMove={e => mexe(e, g.current?.vai || !(e.target as HTMLElement).closest('.folha-corpo'))}>
      {festa && <span className="barra-fio folha-fio" aria-hidden="true">{Array.from({ length: 15 }, (_, i) => <i key={i} style={{ color: festa.tint[i % festa.tint.length], animationDelay: `${(i % 4) * -.4}s` }} />)}</span>}
      <div className="folha-topo" onPointerDown={desce}>
        <button className="folha-puxa" aria-label={alt === 'cheia' ? 'Baixar a lista e ver o mapa' : 'Abrir a lista toda'} aria-expanded={alt === 'cheia'} onClick={() => muda(alt === 'cheia' ? 'baixa' : ORDEM[ORDEM.indexOf(alt) + 1])}><i /><Icon name={alt === 'cheia' ? 'down' : 'up'} size={16} /></button>
        {cabeca}
      </div>
      <div ref={corpo} className="folha-corpo" onPointerDown={desce}>{children}</div>
    </div>
  );
});
