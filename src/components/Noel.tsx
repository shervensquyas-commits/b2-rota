import { useEffect, useRef, useState } from 'react';
import { Bot } from './Bot';
import { Icon } from './Icon';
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
const MUDO = 'b2-noel-mudo';
const mudo = () => { try { return localStorage.getItem(MUDO) === '1' || localStorage.getItem('b2-sons') === '0'; } catch { return false; } };
/** Caixinha de música: Jingle Bells (domínio público, 1857) tocada aqui mesmo, com guizos a cada tempo. */
const A = [[7, 1], [7, 1], [7, 2], [7, 1], [7, 1], [7, 2], [7, 1], [10, 1], [3, 1.5], [5, .5], [7, 4], [8, 1], [8, 1], [8, 1.5], [8, .5], [8, 1], [7, 1], [7, 1], [7, .5], [7, .5]];
const NOTAS = [...A, [7, 1], [5, 1], [5, 1], [7, 1], [5, 2], [10, 2], ...A, [10, 1], [10, 1], [8, 1], [5, 1], [3, 4]];
function musica() {
  const ac = new (window.AudioContext || (window as any).webkitAudioContext)(), geral = ac.createGain(), T4 = .29; geral.gain.value = .5; geral.connect(ac.destination);
  const nota = (f: number, t: number, v: number, d: number) => [1, 2, 4.02].forEach((h, k) => { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f * h; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v / (1 + k * 2.6), t + .006); g.gain.exponentialRampToValueAtTime(.0001, t + d / (1 + k)); o.connect(g).connect(geral); o.start(t); o.stop(t + d + .05); });
  const buf = ac.createBuffer(1, ac.sampleRate * .09, ac.sampleRate), b = buf.getChannelData(0); for (let i = 0; i < b.length; i++) b[i] = (Math.random() * 2 - 1) * Math.exp(-i / b.length * 5);
  const guizo = (t: number, v: number) => { const s = ac.createBufferSource(), h = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = buf; h.type = 'highpass'; h.frequency.value = 6500; g.gain.value = v; s.connect(h).connect(g).connect(geral); s.start(t); };
  let t = ac.currentTime + .15; const t0 = t; for (const [n, d] of NOTAS) { nota(523.25 * 2 ** ((n - 3) / 12), t, .16, .55 + d * .22); t += d * T4; }
  for (let k = 0; t0 + k * T4 < t; k++) { guizo(t0 + k * T4, k % 2 ? .1 : .2); if (k % 2 === 0) nota(130.81 * (k % 4 ? 1.5 : 1), t0 + k * T4, .07, .4); }
  void ac.resume().catch(() => {}); return ac;
}

interface G { id: number; k: number }
const N = 14, T = 4700;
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
  const els = useRef<(HTMLButtonElement | null)[]>([]), som = useRef<AudioContext | null>(null), [calado, setCalado] = useState(mudo), [filme, setFilme] = useState('');
  const [card, setCard] = useState(calm); const [got, setGot] = useState<number[]>([]); const still = calm();
  const gifts = useRef<G[]>(Array.from({ length: still ? 0 : N }, (_, id) => ({ id, k: id % 4 }))).current; const w = words(name);
  const liga = () => { if (som.current) void som.current.resume().catch(() => {}); else try { som.current = musica(); } catch { /* sem som */ } };
  const para = () => { void som.current?.close().catch(() => {}); som.current = null; };
  const troca = () => { const q = !calado; setCalado(q); try { localStorage.setItem(MUDO, q ? '1' : '0'); } catch { /* */ } if (q) para(); else liga(); };
  useEffect(() => {
    const d = today(); if (DAYS.includes(d.slice(5))) try { localStorage.setItem(SEEN, d); } catch { /* */ }
    navigator.vibrate?.([30, 60, 30]); if (still) return;
    let vivo = true, raf = 0, url = '', t0 = 0, last = 0;
    if (!calado) liga();
    // o celular só solta o som depois de um toque: o primeiro toque na tela já liga
    const toca = () => { if (som.current?.state === 'suspended') void som.current.resume().catch(() => {}); }; addEventListener('pointerdown', toca);
    const W = innerWidth, floor = innerHeight - 40;
    const ps = gifts.map((g, i) => ({ rest: false, at: T * (.5 + .55 * i / N), x: W * (.12 + ((i * 37) % 76) / 100) - 34, y: -90, vx: (i % 2 ? 1 : -1) * (.4 + (i % 3) * .3), vy: 1.5, a: (i * 47) % 50 - 25, va: (i % 2 ? 1 : -1) * (.8 + i % 3), f: floor - (g.id % 3) * 14 }));
    const step = (t: number) => {
      if (!t0) t0 = last = t; const dt = Math.min(2.5, (t - last) / 16.7), e = t - t0; last = t;
      ps.forEach((g, i) => {
        const el = els.current[i]; if (!el || g.rest || e < g.at) return; el.style.opacity = '1';
        g.vy += .2 * dt; g.x += g.vx * dt; g.y += g.vy * dt; g.a += g.va * dt;
        if (g.x < 4) { g.x = 4; g.vx = Math.abs(g.vx); } if (g.x > W - 72) { g.x = W - 72; g.vx = -Math.abs(g.vx); }
        if (g.y > g.f - 68) { g.y = g.f - 68; if (Math.abs(g.vy) < 2) { g.rest = true; g.a = (i % 5 - 2) * 4; } g.vy *= -.42; g.vx *= .6; g.va *= .35; }
        el.style.transform = `translate(${g.x}px, ${g.y}px) rotate(${g.a}deg)`;
      });
      if (ps.some(g => !g.rest)) raf = requestAnimationFrame(step);
    };
    let c: ReturnType<typeof setTimeout>; const vai = () => { if (!vivo || t0 || raf) return; raf = requestAnimationFrame(step); c = setTimeout(() => setCard(true), T * .93); };
    const espera = setTimeout(vai, 3500);
    fetch('/media/noel/trenofilme.mp4?v=1').then(r => { if (!r.ok || !/video/.test(r.headers.get('content-type') || '')) throw Error('filme'); return r.blob(); }).then(b => { if (!vivo) return; url = URL.createObjectURL(b); setFilme(url); clearTimeout(espera); setTimeout(vai, 60); }).catch(() => vai());
    return () => { vivo = false; cancelAnimationFrame(raf); clearTimeout(c); clearTimeout(espera); removeEventListener('pointerdown', toca); if (url) URL.revokeObjectURL(url); para(); };
  }, []);
  const openGift = (id: number) => { if (got.includes(id)) return; navigator.vibrate?.(20); setGot([...got, id]); };
  const all = gifts.length > 0 && got.length === gifts.length;
  return (
    <div className="noel" role="dialog" aria-label="Feliz Natal">
      <img className="noel-filme" src="/media/noel/trenofim.webp" alt="" />
      {filme && <video className="noel-filme" src={filme} autoPlay muted playsInline />}
      {gifts.map((g, i) => <button key={g.id} ref={e => { els.current[i] = e; }} className={'noel-gift' + (got.includes(g.id) ? ' got' : '')} style={{ opacity: 0 }} aria-label="Abrir presente" onClick={() => openGift(g.id)}><img src={`/media/noel/pacote${g.k}.webp`} alt="" draggable={false} />{got.includes(g.id) && <span>{['💜', '⭐', '🍬', '🎉', '🍀'][g.id % 5]}</span>}</button>)}
      {card && <div className="noel-card">
        <div className="noel-cbot"><Bot live act={all ? 'pulo' : undefined} play={{ act: 'aceno', n: 1 }} /></div>
        <b>{w.t}</b><p>{w.p}</p>
        {gifts.length > 0 && <small>{all ? 'Você abriu todos os presentes! 🎁' : got.length ? `${got.length} de ${gifts.length} presentes abertos` : 'Toque nos presentes para abrir'}</small>}
        <button className="btn lime lg block" onClick={onEnd}>Obrigado, boas festas!</button>
      </div>}
      <button className="noel-som" aria-pressed={!calado} aria-label={calado ? 'Ligar a música' : 'Desligar a música'} onClick={troca}><Icon name={calado ? 'mute' : 'volume'} size={20} /></button>
      {!card && <button className="noel-skip" onClick={() => setCard(true)}>Pular</button>}
    </div>
  );
}
/** Só no tema de Natal: botão para rever a cena. */
export const noelTheme = () => season()?.id === 'natal';
