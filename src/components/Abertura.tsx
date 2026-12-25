import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { calmo, visual3d } from '../lib/visual3d';
import { season, useSeason, type Season } from '../lib/season';
import { onRoute } from '../lib/version';
import { novo } from '../novo/novo';
import './Tresd.css';

// Abertura em filme 3D. Nunca segura o app à toa: a meio da rota não aparece, um toque pula, e se o 3D demorar a carregar desiste.
let carregando = 0; const subs = new Set<() => void>(); const avisa = () => subs.forEach(f => f());
/** A tela de carregamento normal avisa quando está à vista. */
export function useCarregando() { useEffect(() => { carregando++; avisa(); return () => { carregando--; setTimeout(avisa, 0); }; }, []); }
const useOcupado = () => useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, () => carregando > 0, () => true);
const FRASES: Record<string, string> = { natal: 'Carregando o trenó…', anonovo: 'Contando para a virada…', halloween: 'Juntando os doces…', junina: 'Acendendo a fogueira…', carnaval: 'Afinando a bateria…', pascoa: 'Escondendo os ovos…', namorados: 'Embrulhando com carinho…', chines: 'Acendendo as lanternas…', mulher: 'Colhendo as flores…', maes: 'Preparando o buquê…', patrick: 'Procurando um trevo…', treslagoas: 'Soprando as velinhas…', criancas: 'Enchendo os balões…', pais: 'Polindo a coroa…', brasil: 'Hasteando a bandeira…', diwali: 'Acendendo as lamparinas…' };

// Filmes prontos (feitos no Blender): mais bonitos e mais leves para o celular do que desenhar o 3D na hora.
const V = '3', filmeDe = (f: Season | null) => f?.img || 'b2'; // um filme por roupa do mascote
const CAIXA = 'b2-filmes', abreCaixa = () => caches.open(CAIXA).catch(() => null);
/** Filme já guardado no celular, ou da internet. */
const pega = async (n: string, sig?: AbortSignal, guarda = false) => {
  const u = `/media/abertura/${n}.mp4?v=${V}`, cx = 'caches' in window ? await abreCaixa() : null, tem = await cx?.match(u);
  const r = tem || await fetch(u, { signal: sig }); if (!r.ok || !/video/.test(r.headers.get('content-type') || '')) throw Error('filme ' + r.status);
  const b = await r.blob();
  if (guarda) { if (!cx) throw Error('sem onde guardar'); if (!tem) { for (const k of await cx.keys()) await cx.delete(k); await cx.put(u, new Response(b, { headers: { 'content-type': 'video/mp4' } })); } }
  return URL.createObjectURL(b);
};
const baixa = (f: Season | null, sig: AbortSignal) => pega(filmeDe(f), sig).catch(e => { if (!f || sig.aborted || !navigator.onLine) throw e; return pega('b2', sig); });
// A abertura nunca disputa a internet com as entregas: o filme é baixado depois, com calma, e só toca quando já está no celular.
const GUARDADO = 'b2-filme', TOCOU = 'b2-filme-hora', PAUSA = 3 * 36e5;
const le = (k: string) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } }, grava = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* */ } };
const pronto = () => le(GUARDADO) === filmeDe(season()) + V, descansou = () => Math.abs(Date.now() - Number(le(TOCOU))) > PAUSA;
/** Guarda o filme da época no celular. Fica para outra hora se a internet for fraca ou estiver em economia de dados. */
export async function guardaFilme() {
  const c = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection, n = filmeDe(season());
  if (pronto() || calmo() || onRoute() || !navigator.onLine || c?.saveData || (c?.effectiveType && c.effectiveType !== '4g')) return;
  try { URL.revokeObjectURL(await pega(n, undefined, true)); grava(GUARDADO, n + V); } catch { /* tenta na próxima vez */ }
}

export function Abertura() { const f = useSeason(), [vai] = useState(() => pronto() && descansou() && (visual3d() || novo()) && !calmo() && !onRoute() && !/ver-rota|confirmado/.test(location.href) && !document.hidden); return vai ? <Video festa={f} /> : null; }
/** Abertura em filme. Fica no último quadro enquanto o app ainda carrega. */
export function Video({ festa: f, ver, fim }: { festa: Season | null; ver?: boolean; fim?: () => void }) {
  const ocupado = useOcupado(), v = useRef<HTMLVideoElement>(null), [src, setSrc] = useState(''), [viu, setViu] = useState(false), [acabou, setAcabou] = useState(false), [sai, setSai] = useState(false), [on, setOn] = useState(true);
  const fecha = () => setSai(true);
  useEffect(() => { let vivo = true, url = ''; const corta = new AbortController(); if (!ver) grava(TOCOU, String(Date.now())); const desiste = setTimeout(() => { if (!v.current || v.current.currentTime < .05) fecha(); }, ver ? 15000 : 2600);
    void baixa(f, corta.signal).then(u => { url = u; if (vivo) setSrc(u); else URL.revokeObjectURL(u); }).catch(e => { if (vivo) { console.warn('abertura', e); fecha(); } });
    return () => { vivo = false; corta.abort(); clearTimeout(desiste); if (url) URL.revokeObjectURL(url); }; }, []);
  useEffect(() => { if (src) v.current?.play().catch(() => fecha()); }, [src]);
  useEffect(() => { if (acabou && (ver || !ocupado)) { const t = setTimeout(fecha, 250); return () => clearTimeout(t); } }, [acabou, ocupado]);
  useEffect(() => { if (!sai) return; const t = setTimeout(() => { setOn(false); fim?.(); }, 520); return () => clearTimeout(t); }, [sai]);
  if (!on) return null;
  return (
    <button className={'abertura filme' + (viu ? ' viu' : '') + (sai ? ' sai' : '')} onClick={fecha} aria-label="Pular a abertura" style={f ? { background: `linear-gradient(${f.c[0]}, ${f.c[1]})` } : undefined}>
      <span className="palco">{src && <video ref={v} src={src} muted playsInline preload="auto" onPlaying={() => setViu(true)} onEnded={() => setAcabou(true)} onError={fecha} />}</span>
      <span className="marca"><b>B2 </b><i>Rota</i></span>
      <span className="txt"><b>{f ? f.hi : 'Bora entregar'}</b><span>{(f && FRASES[f.id]) || 'Preparando a sua rota…'}</span><i className="trilha"><i /></i></span>
    </button>
  );
}
