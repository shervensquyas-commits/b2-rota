import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useSeason } from '../lib/season';

// B2-Bot articulado: cabeça, chapéu, braço e corpo são peças separadas e o rosto é desenhado por cima do visor.
export type Face = 'feliz' | 'aberto' | 'pisca' | 'piscadela' | 'uau' | 'amor' | 'estrela' | 'dorme' | 'triste' | 'tonto' | 'fala' | 'pensa';
export type Act = 'parado' | 'aceno' | 'pulo' | 'danca' | 'giro' | 'tonto' | 'carinho' | 'dorme' | 'triste' | 'pensa' | 'fala' | 'espia' | 'susto' | 'aponta' | 'paz' | 'entrega' | 'carta';
const FACE: Record<Act, Face> = { parado: 'feliz', aceno: 'feliz', pulo: 'estrela', danca: 'feliz', giro: 'uau', tonto: 'tonto', carinho: 'amor', dorme: 'dorme', triste: 'triste', pensa: 'pensa', fala: 'fala', espia: 'aberto', susto: 'uau', aponta: 'aberto', paz: 'piscadela', entrega: 'feliz', carta: 'feliz' };
const TIME: Partial<Record<Act, number>> = { aceno: 2000, pulo: 1500, danca: 3200, giro: 1200, tonto: 2600, carinho: 2400, espia: 2200, susto: 900, aponta: 2800, paz: 2600, entrega: 3000, carta: 3200, triste: 3200, fala: 3000, pensa: 3000 };
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Mãos: pose, ângulo do braço (0 = para cima) e balanço. Sem pose, fica a do dia a dia (joinha e mão na cintura).
type Pose = 'aberta' | 'punho' | 'aponta' | 'paz' | 'segura' | 'carta';
type Arm = [Pose, number, string?];
const ARMS: Partial<Record<Act, { r?: Arm; l?: Arm; front?: boolean }>> = {
  aceno: { r: ['aberta', 24, 'wave'] },
  pulo: { r: ['punho', 26, 'cheer'], l: ['punho', 38, 'cheer'] },
  danca: { r: ['aponta', 30, 'beat'], l: ['aponta', 46, 'beat2'] },
  giro: { r: ['aberta', 62], l: ['aberta', 66] },
  tonto: { r: ['aberta', 66, 'wave'], l: ['aberta', 72, 'wave'] },
  carinho: { r: ['aberta', 14, 'pet'], l: ['aberta', 26, 'pet'], front: true },
  dorme: { r: ['aberta', 158], l: ['aberta', 166] },
  triste: { r: ['aberta', 152, 'pet'], l: ['aberta', 162, 'pet'] },
  pensa: { r: ['aponta', -38, 'tap'], front: true },
  fala: { r: ['aberta', 44, 'talk'], l: ['aberta', 74, 'talk2'] },
  susto: { r: ['aberta', 34], l: ['aberta', 44] },
  aponta: { r: ['aponta', 54, 'tap'] },
  paz: { r: ['paz', 18, 'pet'] },
  entrega: { r: ['segura', 26, 'offer'] },
  carta: { r: ['carta', 22, 'offer'] },
};
const HEART = 'M0 26C-46-6-26-36 0-16 26-36 46-6 0 26Z', STAR = 'M0-34 9-11 34-10 14 6 21 31 0 17-21 31-14 6-34-10-9-11Z';
function Eye({ f, x }: { f: Face; x: number }) {
  const g = (c: JSX.Element) => <g transform={`translate(${x} 0)`}>{c}</g>, l = { fill: 'none', strokeWidth: 19, strokeLinecap: 'round' as const, stroke: '#f3ecff' };
  if (f === 'feliz' || f === 'fala' || (f === 'piscadela' && x < 0)) return g(<path d="M-40 16Q0-36 40 16" {...l} />);
  if (f === 'pisca' || f === 'piscadela') return g(<path d="M-34 4H34" {...l} strokeWidth={15} />);
  if (f === 'dorme') return g(<path d="M-36-2Q0 24 36-2" {...l} strokeWidth={14} />);
  if (f === 'triste') return g(<><path d={x < 0 ? 'M-34 8 30-12' : 'M34 8-30-12'} {...l} strokeWidth={14} /><circle cx="0" cy="22" r="13" fill="#f3ecff" /><path className="bot-tear" d="M0 40c10 14 10 24 0 24s-10-10 0-24Z" fill="#7dd3fc" /></>);
  if (f === 'amor') return g(<path className="bot-beat" d={HEART} fill="#ff4d8d" />);
  if (f === 'estrela') return g(<path className="bot-beat" d={STAR} fill="#ffd23f" />);
  if (f === 'tonto') return g(<path className="bot-spin" d="M0 0a8 8 0 1 1 8 10a18 18 0 1 1 14-22a28 28 0 1 1-46 6" {...l} strokeWidth={8} />);
  if (f === 'uau') return g(<><circle r="33" fill="#f3ecff" /><circle r="13" fill="#1a0f33" /></>);
  return g(<><ellipse rx="23" ry="33" fill="#f3ecff" /><circle cx="8" cy="-12" r="7" fill="#b89aff" /></>);
}
function Mouth({ f }: { f: Face }) {
  const l = { fill: 'none', strokeWidth: 12, strokeLinecap: 'round' as const, stroke: '#f3ecff' };
  if (f === 'fala') return <ellipse className="bot-talk" cx="4" cy="66" rx="24" ry="17" fill="#f3ecff" />;
  if (f === 'uau') return <ellipse cx="4" cy="70" rx="14" ry="17" fill="#f3ecff" />;
  if (f === 'triste') return <path d="M-24 82Q4 56 32 82" {...l} />;
  if (f === 'tonto') return <path d="M-32 70q12-14 24 0t24 0t24 0" {...l} strokeWidth={10} />;
  if (f === 'dorme' || f === 'pensa') return <path d="M-10 70H20" {...l} strokeWidth={10} />;
  if (f === 'aberto' || f === 'pisca') return <path d="M-26 58Q4 86 34 58" {...l} />;
  return <path d="M-38 48Q4 60 46 48Q36 88 4 88Q-28 88-38 48Z" fill="#f3ecff" />;
}

export interface BotProps {
  act?: Act;              // estado fixo mandado de fora (pensa, fala, triste…)
  head?: boolean;         // só a cabeça, para botões pequenos
  live?: boolean;         // faz coisas sozinho, segue o dedo e adormece
  play?: { act: Act; n: number }; // ação pontual: mudar n repete
  className?: string; style?: CSSProperties;
}
export function Bot({ act, head, live, play, className = '', style }: BotProps) {
  const s = useSeason(), id = s?.img || 'b2', xmas = id === 'natal';
  const root = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState<Act>('parado'); const [n, setN] = useState(0); const [blink, setBlink] = useState(false); const [look, setLook] = useState(false);
  const cur = act && act !== 'parado' ? act : now; const curRef = useRef(cur); curRef.current = cur;
  const back = useRef<number>(); const touched = useRef(Date.now());
  const doIt = (a: Act) => { clearTimeout(back.current); setNow(a); setN(x => x + 1); if (TIME[a]) back.current = window.setTimeout(() => setNow('parado'), TIME[a]); };
  useEffect(() => () => clearTimeout(back.current), []);
  useEffect(() => { if (play?.n) { touched.current = Date.now(); doIt(play.act); } }, [play?.n]);

  useEffect(() => { if (!live) return; const f = (e: Event) => { touched.current = Date.now(); doIt((e as CustomEvent).detail); }; addEventListener('b2-bot', f); return () => removeEventListener('b2-bot', f); }, [live]);

  // piscar, pequenas ações sozinho e sono
  useEffect(() => {
    let t = 0, b = 0, seen = true; const still = calm();
    const io = new IntersectionObserver(e => { seen = e[0].isIntersecting; }); if (root.current) io.observe(root.current);
    const wink = () => { t = window.setTimeout(() => { if (seen && !document.hidden) { setBlink(true); b = window.setTimeout(() => setBlink(false), 130); } wink(); }, 2400 + Math.random() * 3200); }; wink();
    const auto = live && !still ? window.setInterval(() => {
      if (!seen || document.hidden || curRef.current !== 'parado') return;
      if (Date.now() - touched.current > 45000) { setNow('dorme'); return; }
      const a: Act[] = head ? ['espia', 'aceno'] : ['espia', 'aceno', 'paz', 'entrega', 'espia', 'pulo', 'danca']; doIt(a[Math.floor(Math.random() * a.length)]);
    }, head ? 14000 : 8000) : 0;
    return () => { clearTimeout(t); clearTimeout(b); clearInterval(auto); io.disconnect(); };
  }, [live, head]);

  useEffect(() => { if (head) return; for (const h of ['aberta', 'punho', 'aponta', 'paz', 'segura', 'carta']) new Image().src = `/media/bot/mao-${h}${xmas ? '-natal' : ''}.webp`; }, [xmas, head]);

  // olhos e cabeça seguem o dedo
  useEffect(() => {
    if (!live || calm()) return; let raf = 0, off = 0;
    const mv = (e: PointerEvent) => {
      touched.current = Date.now(); if (curRef.current === 'dorme') doIt('susto');
      if (raf) return; raf = requestAnimationFrame(() => {
        raf = 0; const el = root.current; if (!el) return; const r = el.getBoundingClientRect(); if (r.bottom < -50 || r.top > innerHeight + 50) return;
        const dx = Math.max(-1, Math.min(1, (e.clientX - r.left - r.width * .55) / 160)), dy = Math.max(-1, Math.min(1, (e.clientY - r.top - r.height * .4) / 200));
        el.style.setProperty('--lx', dx.toFixed(2)); el.style.setProperty('--ly', dy.toFixed(2)); setLook(true);
        clearTimeout(off); off = window.setTimeout(() => { el.style.setProperty('--lx', '0'); el.style.setProperty('--ly', '0'); setLook(false); }, 1600);
      });
    };
    addEventListener('pointermove', mv, { passive: true }); addEventListener('pointerdown', mv, { passive: true });
    return () => { removeEventListener('pointermove', mv); removeEventListener('pointerdown', mv); cancelAnimationFrame(raf); clearTimeout(off); };
  }, [live]);

  let f = FACE[cur]; if (cur === 'parado' && look) f = 'aberto'; if (blink && ['feliz', 'aberto', 'pensa'].includes(f)) f = 'pisca';
  const src = (x: string) => `/media/bot/${x}.webp`, k = id === 'b2' ? '-b2' : xmas ? '-natal' : '';
  const arms = ARMS[cur], hs = xmas ? '-natal' : '';
  const hand = (a: Arm, side: 'r' | 'l') => <span key={side} className={`bot-hand h-${side}`} style={{ ['--a' as any]: `${side === 'r' ? a[1] : -a[1]}deg` }}><span className={a[2] ? 'hm-' + a[2] : ''}><img src={src(`mao-${a[0]}${hs}`)} alt="" draggable={false} /></span></span>;
  const right = arms?.r ? hand(arms.r, 'r') : null;
  return (
    <div ref={root} className={`b2bot a-${cur} ${head ? 'bot-only' : ''} ${xmas ? 'bot-x' : ''} ${className}`} style={style} aria-hidden="true">
      <div className="bot-in" key={n}>
        {!head && <><i className="bot-shadow" />{right ? !arms!.front && right : <img className="bot-arm" src={src('braco' + hs)} alt="" draggable={false} />}<img className="bot-body" src={src('corpo-' + id)} alt="" draggable={false} />{arms?.l ? !arms.front && hand(arms.l, 'l') : <img className="bot-body" src={src('braco2' + hs)} alt="" draggable={false} />}{arms?.l && <img className="bot-body bot-sleeve" src={src('corpo-' + id)} alt="" draggable={false} />}</>}
        <div className="bot-look"><div className="bot-head">
          <img src={src('cabeca' + k)} alt="" draggable={false} />{!k && <img src={src('chapeu-' + id)} alt="" draggable={false} />}
          <svg viewBox="0 0 920 1380"><g transform={xmas ? 'translate(581 564) rotate(-12.5) scale(.9625)' : 'translate(560 538) rotate(-12)'}><g className="bot-face" style={{ filter: `drop-shadow(0 0 9px ${f === 'amor' ? '#ff4d8d' : f === 'estrela' ? '#ffb020' : '#8b3dff'})` }}><Eye f={f} x={-107} /><Eye f={f} x={107} /><Mouth f={f} /></g></g></svg>
        </div></div>
        {!head && arms?.front && <>{right}{arms.l && hand(arms.l, 'l')}</>}
      </div>
      {cur === 'dorme' && !head && <span className="bot-z"><i>z</i><i>z</i><i>Z</i></span>}
      {cur === 'carinho' && !head && <span className="bot-h">{[0, 1, 2, 3].map(i => <i key={i} style={{ ['--i' as any]: i }}>💜</i>)}</span>}
    </div>
  );
}
