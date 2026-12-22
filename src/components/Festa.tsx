import { useEffect, useMemo, useRef, useState } from 'react';
import { Sheet } from './ui';
import { shortDate, today } from '../lib/format';
import { daysTo, mascot, previewSeason, upcoming, usePreview, useSeason, type Fall, type Garland, type Season } from '../lib/season';
import { go } from '../lib/store';

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---- cena animada (um só canvas, leve: para quando não está à vista) --------
interface P { x: number; y: number; vx: number; vy: number; r: number; c: string; a: number; w: number; life: number; k: string }
const RATE: Record<Fall, number> = { neve: 34, fogos: 0, confete: 22, petalas: 18, coracoes: 14, brasas: 24, morcegos: 6, baloes: 8 };
const RISE = new Set<Fall>(['coracoes', 'brasas', 'baloes']);

function drawP(g: CanvasRenderingContext2D, p: P) {
  g.save(); g.translate(p.x, p.y); g.fillStyle = p.c; g.globalAlpha = Math.max(0, Math.min(1, p.life)); const r = p.r;
  if (p.k === 'neve') { g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); }
  else if (p.k === 'faisca' || p.k === 'brasas') { g.shadowColor = p.c; g.shadowBlur = 6; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); }
  else if (p.k === 'confete') { g.rotate(p.a); g.scale(1, Math.cos(p.a * 2)); g.fillRect(-r, -r * .6, r * 2, r * 1.2); }
  else if (p.k === 'petalas') { g.rotate(p.a); g.beginPath(); g.ellipse(0, 0, r * 1.5, r * .8, 0, 0, 7); g.fill(); }
  else if (p.k === 'coracoes') { g.rotate(Math.sin(p.a) * .3); g.scale(r / 8, r / 8); g.beginPath(); g.moveTo(0, 8); g.bezierCurveTo(-14, -2, -8, -12, 0, -5); g.bezierCurveTo(8, -12, 14, -2, 0, 8); g.fill(); }
  else if (p.k === 'morcegos') { const f = Math.sin(p.a * 3) * .5; g.scale(r / 8, r / 8); g.beginPath(); g.ellipse(0, 0, 3, 5, 0, 0, 7); g.fill(); for (const s of [-1, 1]) { g.beginPath(); g.moveTo(0, -2); g.quadraticCurveTo(s * 10, -10 + f * 12, s * 18, -2 + f * 14); g.quadraticCurveTo(s * 12, 0 + f * 6, s * 8, 5); g.quadraticCurveTo(s * 4, 1, 0, 3); g.fill(); } }
  else { g.strokeStyle = 'rgba(255,255,255,.35)'; g.beginPath(); g.moveTo(0, r * 1.2); g.quadraticCurveTo(Math.sin(p.a) * 5, r * 2, 0, r * 3); g.stroke(); g.beginPath(); g.ellipse(0, 0, r, r * 1.2, 0, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,.4)'; g.beginPath(); g.ellipse(-r * .35, -r * .45, r * .2, r * .32, .5, 0, 7); g.fill(); }
  g.restore();
}

/** Fundo do Início: neve, fogos, confete… Um toque no fundo solta mais. */
export function FestaScene() {
  const s = useSeason(); const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current, host = cv?.parentElement; if (!s || !cv || !host) return;
    const g = cv.getContext('2d')!; const still = calm(); const R = Math.random; const pick = <T,>(a: T[]) => a[Math.floor(R() * a.length)];
    let W = 0, H = 0, ps: P[] = [], raf = 0, last = 0, seen = true, nextBoom = 400;
    const size = () => { const b = host.getBoundingClientRect(), q = Math.min(2, devicePixelRatio || 1); W = b.width; H = b.height; cv.width = W * q; cv.height = H * q; g.setTransform(q, 0, 0, q, 0, 0); if (still) ps.forEach(p => drawP(g, p)); };
    const born = (any: boolean): P => {
      const up = RISE.has(s.fall), k = s.fall, bat = k === 'morcegos', r = k === 'neve' ? 1 + R() * 2.6 : k === 'brasas' ? .8 + R() * 1.8 : k === 'baloes' ? 7 + R() * 6 : bat ? 6 + R() * 5 : 3 + R() * 3.5;
      return { x: bat && !any ? -20 : R() * W, y: any ? R() * H : bat ? R() * H * .7 : up ? H + 20 : -12, vx: bat ? .5 + R() * .7 : (R() - .5) * .35, vy: bat ? 0 : (up ? -1 : 1) * (k === 'confete' ? .7 + R() * .7 : .25 + R() * .55), r, c: k === 'neve' ? '#ffffff' : bat ? '#b98cff' : pick(s.tint), a: R() * 6, w: .015 + R() * .035, life: k === 'neve' ? .35 + R() * .6 : .85, k };
    };
    const boom = (x: number, y: number, n = 34) => { const c = pick(s.tint), c2 = pick(s.tint); for (let i = 0; i < n; i++) { const a = i / n * 6.283, v = 1 + R() * 1.5; ps.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 1.2 + R(), c: i % 2 ? c : c2, a: 0, w: 0, life: 1, k: 'faisca' }); } };
    const step = (t: number) => {
      raf = seen && !document.hidden ? requestAnimationFrame(step) : 0; if (t - last < 30) return; const dt = Math.min(3, (t - last) / 16.7); last = t;
      g.clearRect(0, 0, W, H);
      if (s.fall === 'fogos' && (nextBoom -= dt * 16.7) < 0) { nextBoom = 1100 + R() * 1500; boom(30 + R() * (W - 60), 24 + R() * H * .5); }
      ps = ps.filter(p => { p.a += p.w * dt; p.x += (p.vx + (p.k === 'faisca' ? 0 : Math.sin(p.a) * .3)) * dt; p.y += (p.vy + (p.k === 'morcegos' ? Math.sin(p.a * 1.5) * .5 : 0)) * dt; if (p.k === 'faisca') { p.vy += .03 * dt; p.life -= .016 * dt; } drawP(g, p); return p.life > 0 && p.y < H + 40 && p.y > -60 && p.x < W + 40; });
      const alive = ps.reduce((n, p) => n + (p.k === 'faisca' ? 0 : 1), 0); if (alive < RATE[s.fall]) ps.push(born(false));
    };
    const start = () => { if (!raf && !still && seen && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(step); } };
    size(); for (let i = 0; i < RATE[s.fall]; i++) ps.push(born(true)); if (s.fall === 'fogos') { boom(W * .25, 60); boom(W * .78, 40); }
    ps.forEach(p => { if (still && p.k === 'faisca') { p.x += p.vx * 16; p.y += p.vy * 16; } drawP(g, p); }); start();
    const tap = (e: Event) => { const el = e.target as HTMLElement; if (still || el.closest('button,a,input')) return; const m = e as PointerEvent, b = host.getBoundingClientRect(); boom(m.clientX - b.left, m.clientY - b.top, 26); };
    const all = () => { if (!still) for (let i = 0; i < 6; i++) setTimeout(() => boom(30 + R() * (W - 60), 30 + R() * H * .7, 40), i * 170); };
    const ro = new ResizeObserver(size); ro.observe(host); const io = new IntersectionObserver(e => { seen = e[0].isIntersecting; start(); }); io.observe(host);
    host.addEventListener('click', tap); document.addEventListener('visibilitychange', start); addEventListener('b2-festa-boom', all);
    return () => { cancelAnimationFrame(raf); raf = 0; seen = false; ro.disconnect(); io.disconnect(); host.removeEventListener('click', tap); document.removeEventListener('visibilitychange', start); removeEventListener('b2-festa-boom', all); };
  }, [s]);
  return s ? <canvas ref={ref} className="festa-cv" aria-hidden="true" /> : null;
}

// ---- enfeites que acendem ao toque ------------------------------------------
function Item({ k, c }: { k: Garland; c: string }) {
  switch (k) {
    case 'luzes': return <><rect x="9" y="0" width="6" height="6" rx="1.5" fill="#2b2140" /><path d="M12 5c5 3 6 8 5 12a5 5 0 0 1-10 0c-1-4 0-9 5-12z" fill={c} /><path d="M9.5 11c.3-1.6 1-2.6 1.8-3.2" stroke="#fff" strokeOpacity=".7" strokeWidth="1.4" fill="none" strokeLinecap="round" /></>;
    case 'bandeirinhas': return <path d="M3 0h18v22l-9-7-9 7z" fill={c} />;
    case 'lanternas': return <><rect x="8" y="0" width="8" height="4" rx="1" fill="#ffc02e" /><ellipse cx="12" cy="12" rx="10" ry="8.5" fill={c} /><path d="M12 3.6v16.8M7 4.8c-3 4-3 10 0 14.4M17 4.8c3 4 3 10 0 14.4" stroke="#0003" fill="none" /><rect x="8" y="20" width="8" height="3" rx="1" fill="#ffc02e" /></>;
    case 'coracoes': return <path d="M12 22C-2 12 3 2 12 7c9-5 14 5 0 15z" fill={c} />;
    case 'ovos': return <><path d="M12 1c5 0 9 8 9 13a9 9 0 0 1-18 0C3 9 7 1 12 1z" fill={c} /><path d="M4 11l3 2.5 3.3-2.5 3.4 2.5L17 11l3 2" stroke="#fff" strokeWidth="1.8" fill="none" /></>;
    case 'aboboras': return <><path d="M11 5V1h3v4" fill="#3f9b3a" /><ellipse cx="12" cy="14" rx="11" ry="9" fill={c} /><path d="M6 12l2.5-3 2.5 3zM13 12l2.500-3 2.500 3zM6 16h12l-2 3-2-1.500-2 1.500-2-1.500-2 1.500z" fill="#1a0a24" /></>;
    case 'flores': return <>{[0, 72, 144, 216, 288].map(a => <ellipse key={a} cx="12" cy="6" rx="4.2" ry="5.4" fill={c} transform={`rotate(${a} 12 12)`} />)}<circle cx="12" cy="12" r="3.4" fill="#ffd23f" /></>;
    case 'trevos': return <><path d="M12 13c1 4 1 7-1 11" stroke={c} strokeWidth="2" fill="none" />{[0, 120, 240].map(a => <path key={a} d="M12 12C5 7 7 1 12 4c5-3 7 3 0 8z" fill={c} transform={`rotate(${a} 12 12)`} />)}</>;
    default: return <path d="M12 1l3.200 7.200 7.800.8-5.900 5.200 1.700 7.700L12 17.900 5.200 21.900l1.700-7.700L1 9l7.800-.8z" fill={c} />;
  }
}
const N = 8;
export function FestaGarland() {
  const s = useSeason(); const [on, setOn] = useState<number[]>([]);
  useEffect(() => setOn([]), [s?.id]);
  if (!s) return null;
  const tap = (i: number) => {
    if (on.includes(i)) { setOn(on.filter(x => x !== i)); return; }
    const n = [...on, i]; setOn(n); navigator.vibrate?.(12);
    if (n.length === N) { dispatchEvent(new Event('b2-festa-boom')); dispatchEvent(new Event('b2-festa-full')); navigator.vibrate?.([30, 40, 60]); }
  };
  return (
    <div className="festa-gar">
      <svg className="wire" viewBox="0 0 400 24" preserveAspectRatio="none" aria-hidden="true"><path d="M0 2Q50 22 100 8T200 8T300 8T400 2" fill="none" stroke="rgba(255,255,255,.45)" strokeWidth="1.500" vectorEffect="non-scaling-stroke" /></svg>
      {Array.from({ length: N }, (_, i) => <button key={i} className={on.includes(i) ? 'on' : ''} style={{ ['--gc' as any]: s.tint[i % s.tint.length], ['--gi' as any]: i }} aria-label={`Enfeite ${i + 1}`} aria-pressed={on.includes(i)} onClick={() => tap(i)}><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><Item k={s.gar} c={s.tint[i % s.tint.length]} /></svg></button>)}
    </div>
  );
}

const when = (s: Season) => { const n = daysTo(s); return n === 0 ? 'É hoje!' : n === 1 ? 'É amanhã!' : n > 1 ? `Faltam ${n} dias` : ''; };
/** Cartão com o mascote fantasiado. Tocar nele faz a festa. */
export function FestaCard({ name }: { name: string }) {
  const s = useSeason(); const [hop, setHop] = useState(0); const [full, setFull] = useState(false);
  useEffect(() => { setFull(false); const f = () => { setFull(true); setHop(h => h + 1); }; addEventListener('b2-festa-full', f); return () => removeEventListener('b2-festa-full', f); }, [s?.id]);
  if (!s) return null;
  const n = daysTo(s);
  return (
    <button className="festa-card" onClick={() => { setHop(h => h + 1); dispatchEvent(new Event('b2-festa-boom')); scrollTo({ top: 0, behavior: 'smooth' }); }}>
      <img key={hop} className={hop ? 'hop' : ''} src={mascot()} alt="" />
      <div>
        {when(s) && <span className="festa-when">{when(s)}</span>}
        <b>{n > 0 ? `${s.name} está chegando` : `${s.hi}, ${name}!`}</b>
        <small>{full ? 'Você acendeu todos os enfeites! 🎉' : n > 1 ? 'Toque nos enfeites lá em cima para acender um por um.' : s.wish}</small>
      </div>
    </button>
  );
}

/** Calendário das festas, com prévia de cada uma. */
export function FestaSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const list = useMemo(() => upcoming(today()), [open]);
  return (
    <Sheet open={open} onClose={onClose} title="Festas do ano">
      <p className="small muted" style={{ marginBottom: 12 }}>Em cada festa o app muda sozinho. Toque numa para ver como fica.</p>
      <div className="festa-grid">
        {list.map(s => <button key={s.id} onClick={() => { previewSeason(s.id); onClose(); go('inicio'); scrollTo(0, 0); }}><img src={`/media/festas/${s.img}.webp`} alt="" loading="lazy" /><b>{s.name}</b><span>{shortDate(s.day)}</span></button>)}
      </div>
    </Sheet>
  );
}
export function PreviewBar() {
  const p = usePreview(), s = useSeason(); if (!p || !s) return null;
  return <div className="update-bar" role="status"><span>Prévia: {s.name}</span><button onClick={() => previewSeason(null)}>Sair da prévia</button></div>;
}
