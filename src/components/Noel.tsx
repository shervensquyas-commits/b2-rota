import { useEffect, useRef, useState } from 'react';
import { Bot } from './Bot';
import { today } from '../lib/format';
import { season, seasonsOn } from '../lib/season';
import { newsPending } from '../lib/version';

// Véspera e dia de Natal: o B2-Bot cruza a tela no trenó, joga presentes e deseja Feliz Natal.
const DAYS = ['12-24', '12-25'];
const SEEN = 'b2-noel';
const seenDay = () => { try { return localStorage.getItem(SEEN); } catch { return null; } };
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const playNoel = () => dispatchEvent(new Event('b2-noel'));

function words(name: string) {
  const d = today().slice(5);
  if (d === '12-25') return { t: `Feliz Natal, ${name}!`, p: 'Hoje é dia de abraço e mesa cheia. Obrigado por cada entrega deste ano. Boas festas!' };
  return { t: `Feliz Natal, ${name}!`, p: `${d === '12-24' ? 'É véspera de Natal! ' : ''}Que a noite seja de paz, com quem você ama por perto. Obrigado por cada entrega deste ano. Boas festas!` };
}
/** Guizos do trenó. */
function bells(ref: { ac?: AudioContext }) {
  try {
    if (localStorage.getItem('b2-sons') === '0') return;
    const ac = ref.ac = new (window.AudioContext || (window as any).webkitAudioContext)();
    for (let i = 0; i < 22; i++) for (const f of [2637, 3520, 4186]) { const t = ac.currentTime + .1 + i * .24 + (i % 2) * .03, o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f * (1 + (i % 3) * .004); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.018 * Math.sin(Math.PI * (i + 1) / 23), t + .008); g.gain.exponentialRampToValueAtTime(.0001, t + .2); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + .22); }
  } catch { /* sem som */ }
}

interface G { id: number; k: number }
const N = 16, T = 6200;
export function Noel({ name, hold }: { name: string; hold: boolean }) {
  const [on, setOn] = useState(0);
  const holdRef = useRef(hold); holdRef.current = hold;
  useEffect(() => {
    const play = () => setOn(x => x + 1);
    const check = () => {
      const d = today(); if (!DAYS.includes(d.slice(5)) || seenDay() === d || !seasonsOn() || holdRef.current || document.hidden || newsPending()) return;
      if (document.querySelector('.sheet-back, .mfx, .bot-pop, .bot-upd, .noel') || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '')) return;
      play();
    };
    const t = setTimeout(check, 1800), i = setInterval(check, 4000); addEventListener('b2-noel', play);
    return () => { clearTimeout(t); clearInterval(i); removeEventListener('b2-noel', play); };
  }, []);
  return on ? <Show key={on} name={name} onEnd={() => setOn(0)} /> : null;
}

function Show({ name, onEnd }: { name: string; onEnd: () => void }) {
  const box = useRef<HTMLDivElement>(null), sled = useRef<HTMLDivElement>(null), els = useRef<(HTMLButtonElement | null)[]>([]);
  const [card, setCard] = useState(calm); const [got, setGot] = useState<number[]>([]); const still = calm();
  const gifts = useRef<G[]>(Array.from({ length: still ? 0 : N }, (_, id) => ({ id, k: id % 4 }))).current; const w = words(name);
  useEffect(() => {
    const d = today(); if (DAYS.includes(d.slice(5))) try { localStorage.setItem(SEEN, d); } catch { /* */ }
    navigator.vibrate?.([30, 60, 30]); if (still) return;
    const au: { ac?: AudioContext } = {}; bells(au);
    const W = innerWidth, H = innerHeight, tw = sled.current!.offsetWidth, floor = H - 46; let raf = 0, last = 0, t0 = 0;
    const ps = gifts.map(g => ({ on: false, rest: false, at: T * (.16 + .62 * g.id / N), x: 0, y: 0, vx: 0, vy: 0, a: 0, va: 0, f: floor - (g.id % 3) * 13 }));
    const pos = (q: number) => ({ x: -tw + (W + tw * 1.15) * q, y: H * .2 - Math.sin(q * Math.PI) * H * .07 + Math.sin(q * 15) * 5, r: -Math.cos(q * Math.PI) * 7 + Math.sin(q * 15) * 1.2 });
    const step = (t: number) => {
      if (!t0) { t0 = last = t; } const dt = Math.min(2.5, (t - last) / 16.7), e = t - t0; last = t; const q = Math.min(1, e / T), p = pos(q);
      if (sled.current) sled.current.style.transform = `translate(${p.x}px, ${p.y}px) rotate(${p.r}deg)`;
      ps.forEach((g, i) => {
        const el = els.current[i]; if (!el || g.rest) return;
        if (!g.on) { if (e < g.at) return; g.on = true; g.x = p.x + tw * .22; g.y = p.y + tw * .12; g.vx = -2.2 + (i * 37 % 50) / 10; g.vy = -4.5 - (i * 13 % 25) / 10; g.va = (i % 2 ? 1 : -1) * (2 + i % 4); el.style.opacity = '1'; }
        g.vy += .22 * dt; g.x += g.vx * dt; g.y += g.vy * dt; g.a += g.va * dt;
        if (g.x < 4) { g.x = 4; g.vx = Math.abs(g.vx); } if (g.x > W - 58) { g.x = W - 58; g.vx = -Math.abs(g.vx); }
        if (g.y > g.f - 54) { g.y = g.f - 54; if (Math.abs(g.vy) < 2) { g.rest = true; g.a = Math.round(g.a / 360) * 360 + (i % 5 - 2) * 4; } g.vy *= -.42; g.vx *= .6; g.va *= .35; }
        el.style.transform = `translate(${g.x}px, ${g.y}px) rotate(${g.a}deg)`;
      });
      if (q < 1 || ps.some(g => !g.rest)) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step); const c = setTimeout(() => setCard(true), T * .8);
    return () => { cancelAnimationFrame(raf); clearTimeout(c); void au.ac?.close().catch(() => {}); };
  }, []);
  const openGift = (id: number) => { if (got.includes(id)) return; navigator.vibrate?.(20); setGot([...got, id]); };
  const all = gifts.length > 0 && got.length === gifts.length;
  return (
    <div className="noel" ref={box} role="dialog" aria-label="Feliz Natal">
      <div className="noel-stars" aria-hidden="true">{Array.from({ length: 26 }, (_, i) => <i key={i} style={{ left: `${(i * i * 17 + i * 43) % 100}%`, top: `${(i * i * 29 + i * 11) % 62}%`, animationDelay: `${(i % 7) * .4}s` }} />)}</div>
      {!still && <div className="noel-sled" ref={sled} aria-hidden="true">
        <div className="noel-trail">{Array.from({ length: 12 }, (_, i) => <i key={i} style={{ ['--i' as any]: i }} />)}</div>
        <img className="tb" src="/media/noel/treno-fundo.webp" alt="" />
        <div className="noel-bot"><Bot act="entrega" /></div>
        <img className="tf" src="/media/noel/treno.webp" alt="" />
        <svg className="reins" viewBox="0 0 400 160"><path d="M150 82Q230 108 262 86M150 82Q290 130 352 82" fill="none" stroke="#ffc02e" strokeWidth="3" /></svg>
        <div className="rena r1" /><div className="rena r2" />
      </div>}
      {gifts.map((g, i) => <button key={g.id} ref={e => { els.current[i] = e; }} className={'noel-gift' + (got.includes(g.id) ? ' got' : '')} style={{ opacity: 0 }} aria-label="Abrir presente" onClick={() => openGift(g.id)}><img src={`/media/noel/presente${g.k}.webp`} alt="" draggable={false} />{got.includes(g.id) && <span>{['💜', '⭐', '🍬', '🎉', '🍀'][g.id % 5]}</span>}</button>)}
      {card && <div className="noel-card">
        <div className="noel-cbot"><Bot live act={all ? 'pulo' : undefined} play={{ act: 'aceno', n: 1 }} /></div>
        <b>{w.t}</b><p>{w.p}</p>
        {gifts.length > 0 && <small>{all ? 'Você abriu todos os presentes! 🎁' : got.length ? `${got.length} de ${gifts.length} presentes abertos` : 'Toque nos presentes para abrir'}</small>}
        <button className="btn lime lg block" onClick={onEnd}>Obrigado, boas festas!</button>
      </div>}
      {!card && <button className="noel-skip" onClick={() => setCard(true)}>Pular</button>}
    </div>
  );
}
/** Só no tema de Natal: botão para rever a cena. */
export const noelTheme = () => season()?.id === 'natal';
