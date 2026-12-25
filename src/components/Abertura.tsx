import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { calmo, visual3d } from '../lib/visual3d';
import { season, useSeason, type Season } from '../lib/season';
import { onRoute } from '../lib/version';
import './Tresd.css';

// Abertura em 3D. Nunca segura o app à toa: a meio da rota não aparece, um toque pula, e se o 3D demorar a carregar desiste.
let carregando = 0; const subs = new Set<() => void>(); const avisa = () => subs.forEach(f => f());
/** A tela de carregamento normal avisa quando está à vista. */
export function useCarregando() { useEffect(() => { carregando++; avisa(); return () => { carregando--; setTimeout(avisa, 0); }; }, []); }
const useOcupado = () => useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, () => carregando > 0, () => true);
const veic = () => { try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i)!; if (/garag/i.test(k)) { const v = localStorage.getItem(k); if (v === 'van' || v === 'moto' || v === 'car') return v; } } } catch { /* */ } return 'car' as const; };
const FRASES: Record<string, string> = { natal: 'Carregando o trenó…', anonovo: 'Contando para a virada…', halloween: 'Juntando os doces…', junina: 'Acendendo a fogueira…', carnaval: 'Afinando a bateria…', pascoa: 'Escondendo os ovos…', namorados: 'Embrulhando com carinho…' };

export function Abertura() { const [vai] = useState(() => visual3d() && !calmo() && !onRoute() && !/ver-rota|confirmado/.test(location.href) && !document.hidden); return vai ? <Filme min={2300} /> : null; }
/** `festa`: para ver a abertura de uma festa fora da data. */
export function Filme({ min, festa, fim }: { min: number; festa?: Season | null; fim?: () => void }) {
  const hoje = useSeason(), ocupado = useOcupado(), box = useRef<HTMLDivElement>(null), pl = useRef<import('../tresd/planeta').Planeta | null>(null), [on, setOn] = useState(true), [viu, setViu] = useState(false), [sai, setSai] = useState(false), t0 = useRef(0), acaba = useRef(false);
  const f = festa !== undefined ? festa : hoje;
  const fecha = () => { if (acaba.current) return; acaba.current = true; setSai(true); const p = pl.current; const x = () => { setOn(false); fim?.(); }; const s = setTimeout(x, 900); if (p) void p.sai().then(() => setTimeout(() => { clearTimeout(s); x(); }, 260)); else { clearTimeout(s); x(); } };
  useEffect(() => { let vivo = true; const desiste = setTimeout(() => { if (!pl.current || !t0.current) fecha(); }, festa === undefined ? 3500 : 15000);
    void import('../tresd/planeta').then(async m => { if (!vivo || acaba.current || !box.current) return; const p = m.criaPlaneta(box.current, festa !== undefined ? festa : season(), veic()); pl.current = p; await p.pronto; if (!vivo) return; t0.current = performance.now(); setViu(true); }).catch(e => { console.warn('abertura 3D', e); if (vivo) fecha(); });
    return () => { vivo = false; clearTimeout(desiste); pl.current?.dispose(); pl.current = null; }; }, []);
  useEffect(() => { if (ocupado && festa === undefined) return; if (!viu && festa !== undefined) return; if (!viu) { const t = setTimeout(() => { if (!t0.current) fecha(); }, 900); return () => clearTimeout(t); } const t = setTimeout(fecha, Math.max(0, min - (performance.now() - t0.current))); return () => clearTimeout(t); }, [ocupado, viu]);
  if (!on) return null;
  return (
    <button className={'abertura' + (viu ? ' viu' : '') + (sai ? ' sai' : '')} onClick={fecha} aria-label="Pular a abertura" style={f ? { background: `linear-gradient(${f.c[0]}, ${f.c[1]})` } : undefined}>
      <div ref={box} className="palco" />
      <span className="marca"><b>B2 </b><i>Rota</i></span>
      <span className="txt"><b>{f ? f.hi : 'Bora entregar'}</b><span>{(f && FRASES[f.id]) || 'Preparando a sua rota…'}</span><i className="trilha"><i /></i></span>
    </button>
  );
}
