import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { calmo, visual3d } from '../lib/visual3d';
import { useSeason, type Season } from '../lib/season';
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
const V = '2', filmeDe = (f: Season | null) => f?.img || 'b2'; // um filme por roupa do mascote
const pega = async (n: string) => { const r = await fetch(`/media/abertura/${n}.mp4?v=${V}`); if (!r.ok || !/video/.test(r.headers.get('content-type') || '')) throw Error('filme ' + r.status); return URL.createObjectURL(await r.blob()); };
const baixa = (f: Season | null) => pega(filmeDe(f)).catch(e => { if (!f || !navigator.onLine) throw e; return pega('b2'); });

export function Abertura() { const f = useSeason(), [vai] = useState(() => (visual3d() || novo()) && !calmo() && !onRoute() && !/ver-rota|confirmado/.test(location.href) && !document.hidden); return vai ? <Video festa={f} /> : null; }
/** Abertura em filme. Fica no último quadro enquanto o app ainda carrega. */
export function Video({ festa: f, ver, fim }: { festa: Season | null; ver?: boolean; fim?: () => void }) {
  const ocupado = useOcupado(), v = useRef<HTMLVideoElement>(null), [src, setSrc] = useState(''), [viu, setViu] = useState(false), [acabou, setAcabou] = useState(false), [sai, setSai] = useState(false), [on, setOn] = useState(true);
  const fecha = () => setSai(true);
  useEffect(() => { let vivo = true, url = ''; const desiste = setTimeout(() => { if (!v.current || v.current.currentTime < .05) fecha(); }, ver ? 15000 : 2600);
    void baixa(f).then(u => { url = u; if (vivo) setSrc(u); else URL.revokeObjectURL(u); }).catch(e => { console.warn('abertura', e); if (vivo) fecha(); });
    return () => { vivo = false; clearTimeout(desiste); if (url) URL.revokeObjectURL(url); }; }, []);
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
