import { mascot, season } from '../lib/season';
import { useEffect, useState } from 'react';
import { brl } from '../lib/format';

// Reações do mascote: feliz a jogar dinheiro quando entrega, triste a chorar quando não dá.
type FX = { kind: 'happy' | 'sad'; amount?: number; text?: string; id: number };
export function celebrate(amount: number) { window.dispatchEvent(new CustomEvent('b2-fx', { detail: { kind: 'happy', amount } })); }
export function mourn(text?: string) { window.dispatchEvent(new CustomEvent('b2-fx', { detail: { kind: 'sad', text } })); }

let ac: AudioContext | null = null;
function tone(seq: [number, number, number][], type: OscillatorType = 'triangle') {
  try {
    ac = ac || new (window.AudioContext || (window as any).webkitAudioContext)();
    const t0 = ac.currentTime;
    for (const [f, at, len] of seq) {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = type; o.frequency.setValueAtTime(f, t0 + at);
      g.gain.setValueAtTime(0.0001, t0 + at); g.gain.exponentialRampToValueAtTime(0.18, t0 + at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + len);
      o.connect(g).connect(ac.destination); o.start(t0 + at); o.stop(t0 + at + len + 0.05);
    }
  } catch { /* sem som */ }
}
const chaChing = () => tone([[988, 0, 0.12], [1319, 0.1, 0.35], [1568, 0.22, 0.4]], 'square');
const womp = () => tone([[392, 0, 0.35], [349, 0.3, 0.35], [294, 0.6, 0.7]], 'sawtooth');

export function MascotFX() {
  const [fx, setFx] = useState<FX | null>(null);
  useEffect(() => {
    let t: number | undefined;
    const on = (e: Event) => {
      const d = (e as CustomEvent).detail;
      setFx({ ...d, id: Date.now() });
      try { if (localStorage.getItem('b2-sons') !== '0') (d.kind === 'happy' ? chaChing : womp)(); } catch { /* */ }
      navigator.vibrate?.(d.kind === 'happy' ? [40, 30, 40] : [200]);
      clearTimeout(t); t = window.setTimeout(() => setFx(null), d.kind === 'happy' ? 2600 : 3000);
    };
    window.addEventListener('b2-fx', on);
    return () => { window.removeEventListener('b2-fx', on); clearTimeout(t); };
  }, []);
  if (!fx) return null;
  const happy = fx.kind === 'happy';
  const bills = Array.from({ length: happy ? 26 : 0 }, (_, i) => ({ left: (i * 37) % 100, delay: (i % 9) * 0.11, dur: 1.4 + (i % 5) * 0.25, rot: (i * 47) % 360, e: (season()?.fx || ['💵', '💸', '🪙', '💰'])[i % 4] }));
  return (
    <div className={'mfx ' + fx.kind} key={fx.id} onClick={() => setFx(null)} role="status" aria-live="polite">
      {bills.map((b, i) => <span key={i} className="bill" style={{ left: `${b.left}%`, animationDelay: `${b.delay}s`, animationDuration: `${b.dur}s`, ['--r' as any]: `${b.rot}deg` }}>{b.e}</span>)}
      <div className="mfx-card">
        <div className="mfx-bot">
          <img src={mascot()} alt="" />
          {!happy && (
            <svg className="sadface" viewBox="0 0 200 90" aria-hidden="true">
              <ellipse cx="100" cy="45" rx="98" ry="44" fill="#0b0812" />
              <path d="M38 34 q18 -14 36 4" stroke="#c9a6ff" strokeWidth="9" fill="none" strokeLinecap="round" />
              <path d="M126 38 q18 -18 36 -4" stroke="#c9a6ff" strokeWidth="9" fill="none" strokeLinecap="round" />
              <path d="M78 74 q22 -18 44 0" stroke="#c9a6ff" strokeWidth="8" fill="none" strokeLinecap="round" />
              <circle className="tear t1" cx="50" cy="52" r="6" fill="#7dd3fc" />
              <circle className="tear t2" cx="150" cy="54" r="6" fill="#7dd3fc" />
            </svg>
          )}
          {happy && <span className="spark s1">✨</span>}
          {happy && <span className="spark s2">✨</span>}
        </div>
        <b>{happy ? `+${brl(fx.amount || 0)}` : 'Não foi desta vez…'}</b>
        <span>{happy ? season() ? `Entregue! ${season()!.id === 'natal' ? 'Ho ho ho! 🎅' : 'Mandou bem 💜'}` : 'Entregue! Mandou bem 💜' : fx.text || 'Fica reagendada. Bora para a próxima! 💪'}</span>
      </div>
    </div>
  );
}
