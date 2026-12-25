// Todos os sons do app num lugar só. São tocados aqui mesmo (sem baixar nada) e obedecem a "Sons e voz".
import { season } from './season';
export const sons = () => { try { return localStorage.getItem('b2-sons') !== '0'; } catch { return true; } };
export const natal = () => season()?.id === 'natal';
let ac: AudioContext | null = null;
const ctx = () => (ac = ac || new (window.AudioContext || (window as any).webkitAudioContext)());
type N = [hz: number, em: number, dura: number];
export function toca(seq: N[], tipo: OscillatorType = 'triangle', vol = .18) {
  if (!sons()) return;
  try {
    const a = ctx(), t0 = a.currentTime + .01; void a.resume().catch(() => {}); if (a.state === 'suspended' && !navigator.userActivation?.hasBeenActive) return;
    for (const [f, em, d] of seq) { const o = a.createOscillator(), g = a.createGain(); o.type = tipo; o.frequency.value = f; g.gain.setValueAtTime(.0001, t0 + em); g.gain.exponentialRampToValueAtTime(vol, t0 + em + .015); g.gain.exponentialRampToValueAtTime(.0001, t0 + em + d); o.connect(g).connect(a.destination); o.start(t0 + em); o.stop(t0 + em + d + .05); }
  } catch { /* sem som */ }
}
const MI = 1319, SOL = 1568, DO = 1047, RE = 1175;
/** Entregue: moedinha; no Natal, as três primeiras notas de Jingle Bells. */
export const somEntregue = () => natal() ? toca([[MI, 0, .3], [MI, .16, .3], [MI, .32, .6]], 'sine', .24) : toca([[988, 0, .12], [1319, .1, .35], [1568, .22, .4]], 'square', .1);
export const somNaoDeu = () => toca([[392, 0, .35], [349, .3, .35], [294, .6, .7]], 'triangle', .16);
/** Recado do B2-Bot. */
export const somRecado = () => natal() ? toca([[MI, 0, .22], [SOL, .13, .22], [DO, .26, .22], [RE, .39, .12], [MI, .47, .6]], 'sine', .16) : toca([[784, 0, .16], [1175, .11, .4]], 'sine', .16);

/** Caixinha de música: Jingle Bells (domínio público, 1857), com guizos a cada tempo. */
const A = [[7, 1], [7, 1], [7, 2], [7, 1], [7, 1], [7, 2], [7, 1], [10, 1], [3, 1.5], [5, .5], [7, 4], [8, 1], [8, 1], [8, 1.5], [8, .5], [8, 1], [7, 1], [7, 1], [7, .5], [7, .5]];
const NOTAS = [...A, [7, 1], [5, 1], [5, 1], [7, 1], [5, 2], [10, 2], ...A, [10, 1], [10, 1], [8, 1], [5, 1], [3, 4]];
/** Devolve o contexto (para parar com close) e quanto dura, em segundos. */
export function jingle(vol = .5): { ac: AudioContext; dura: number } {
  const ac = new (window.AudioContext || (window as any).webkitAudioContext)(), geral = ac.createGain(), T4 = .29; geral.gain.value = vol; geral.connect(ac.destination);
  const nota = (f: number, t: number, v: number, d: number) => [1, 2, 4.02].forEach((h, k) => { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f * h; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v / (1 + k * 2.6), t + .006); g.gain.exponentialRampToValueAtTime(.0001, t + d / (1 + k)); o.connect(g).connect(geral); o.start(t); o.stop(t + d + .05); });
  const buf = ac.createBuffer(1, ac.sampleRate * .09, ac.sampleRate), b = buf.getChannelData(0); for (let i = 0; i < b.length; i++) b[i] = (Math.random() * 2 - 1) * Math.exp(-i / b.length * 5);
  const guizo = (t: number, v: number) => { const s = ac.createBufferSource(), h = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = buf; h.type = 'highpass'; h.frequency.value = 6500; g.gain.value = v; s.connect(h).connect(g).connect(geral); s.start(t); };
  let t = ac.currentTime + .15; const t0 = t; for (const [n, d] of NOTAS) { nota(523.25 * 2 ** ((n - 3) / 12), t, .16, .55 + d * .22); t += d * T4; }
  for (let k = 0; t0 + k * T4 < t; k++) { guizo(t0 + k * T4, k % 2 ? .1 : .2); if (k % 2 === 0) nota(130.81 * (k % 4 ? 1.5 : 1), t0 + k * T4, .07, .4); }
  void ac.resume().catch(() => {}); return { ac, dura: t - t0 + 1 };
}
