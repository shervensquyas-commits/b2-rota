// Ouvir a pessoa. Primeiro o reconhecimento do próprio celular (não gasta IA); se não houver, grava e manda o áudio para a IA.
export interface Escuta { para: () => void; cancela: () => void }
export type Ouvido = { texto: string } | { audio: string } | { erro: 'permissao' | 'nada' | 'sem' };
type SR = any;
const Rec = (): SR => (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
let semFala = false; // já se viu que o reconhecimento deste celular não funciona
export const podeOuvir = () => !!Rec() || (!!navigator.mediaDevices?.getUserMedia && 'MediaRecorder' in window);

export function ouve(aoVivo: (t: string) => void, fim: (r: Ouvido) => void, gravando: () => void): Escuta {
  return Rec() && !semFala ? fala(aoVivo, fim, gravando) : grava(fim, gravando);
}
function fala(aoVivo: (t: string) => void, fim: (r: Ouvido) => void, gravando: () => void): Escuta {
  const r = new (Rec())(); let texto = '', acabou = false, outra: Escuta | null = null;
  const sai = (x: Ouvido) => { if (acabou) return; acabou = true; clearTimeout(t); fim(x); };
  r.lang = 'pt-BR'; r.interimResults = true; r.maxAlternatives = 1; r.continuous = false;
  r.onresult = (e: any) => { texto = Array.from(e.results as ArrayLike<any>).map(x => x[0].transcript).join(' ').trim(); aoVivo(texto); if (e.results[e.results.length - 1].isFinal) sai({ texto }); };
  r.onerror = (e: any) => {
    if (acabou || outra) return;
    if (e.error === 'not-allowed') return sai({ erro: 'permissao' });
    if (e.error === 'service-not-allowed' || e.error === 'language-not-supported' || e.error === 'audio-capture') { semFala = true; clearTimeout(t); outra = grava(x => { if (!acabou) { acabou = true; fim(x); } }, gravando); return; } // ex.: iPhone com o app instalado
    sai(texto ? { texto } : { erro: e.error === 'network' ? 'sem' : 'nada' });
  };
  r.onend = () => { if (!outra) sai(texto ? { texto } : { erro: 'nada' }); };
  const t = setTimeout(() => { try { r.stop(); } catch { /* */ } }, 12000);
  try { r.start(); } catch { semFala = true; outra = grava(fim, gravando); }
  return { para: () => outra ? outra.para() : r.stop(), cancela: () => { acabou = true; clearTimeout(t); outra ? outra.cancela() : r.abort(); } };
}
function grava(fim: (r: Ouvido) => void, gravando: () => void): Escuta {
  let mr: MediaRecorder | null = null, st: MediaStream | null = null, cancelou = false, t = 0; const solta = () => { clearTimeout(t); st?.getTracks().forEach(x => x.stop()); };
  if (!navigator.onLine) { fim({ erro: 'sem' }); return { para() {}, cancela() {} }; }
  if (!navigator.mediaDevices?.getUserMedia || !('MediaRecorder' in window)) { fim({ erro: 'sem' }); return { para() {}, cancela() {} }; }
  navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }).then(s => {
    st = s; if (cancelou) return solta(); const p: Blob[] = []; mr = new MediaRecorder(s); gravando();
    mr.ondataavailable = e => { if (e.data.size) p.push(e.data); };
    mr.onstop = async () => { solta(); if (cancelou) return; try { fim(p.length ? { audio: await paraWav(new Blob(p, { type: mr!.mimeType })) } : { erro: 'nada' }); } catch { fim({ erro: 'nada' }); } };
    mr.start(); t = window.setTimeout(() => mr?.state === 'recording' && mr.stop(), 10000);
  }, e => { if (!cancelou) fim({ erro: /NotAllowed|Security/.test(e?.name) ? 'permissao' : 'sem' }); });
  return { para: () => { if (mr?.state === 'recording') mr.stop(); }, cancela: () => { cancelou = true; if (mr?.state === 'recording') mr.stop(); solta(); } };
}
/** WAV mono de 16 kHz em base64: pequeno e aceite pela IA, venha de que celular vier. */
async function paraWav(b: Blob): Promise<string> {
  const AC = window.AudioContext || (window as any).webkitAudioContext, cx = new AC(); let som: AudioBuffer;
  try { som = await cx.decodeAudioData(await b.arrayBuffer()); } finally { void cx.close(); }
  const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(som.duration * 16000)), 16000), f = off.createBufferSource(); f.buffer = som; f.connect(off.destination); f.start();
  const d = (await off.startRendering()).getChannelData(0), v = new DataView(new ArrayBuffer(44 + d.length * 2)), s = (o: number, t: string) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
  s(0, 'RIFF'); v.setUint32(4, 36 + d.length * 2, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, d.length * 2, true);
  for (let i = 0; i < d.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, d[i])) * 32767, true);
  const u = new Uint8Array(v.buffer); let t = ''; for (let i = 0; i < u.length; i += 32768) t += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(t);
}
