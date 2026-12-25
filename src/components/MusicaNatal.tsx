import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';
import { useSeason } from '../lib/season';
import { today } from '../lib/format';
import { onRoute } from '../lib/version';
import { jingle, sons } from '../lib/som';
import { useNovo } from '../novo/novo';

const DIA = 'b2-jingle';
/** Jingle Bells no Natal: toca uma vez por dia, no primeiro toque na tela (o celular não deixa antes). Para em um toque e nunca toca na rua. */
export function MusicaNatal({ tela }: { tela: string }) {
  const f = useSeason(), nova = useNovo(), ac = useRef<AudioContext | null>(null), [on, setOn] = useState(false), t = useRef(0);
  const para = () => { clearTimeout(t.current); void ac.current?.close().catch(() => {}); ac.current = null; setOn(false); };
  const liga = () => { para(); try { const j = jingle(.42); ac.current = j.ac; setOn(true); t.current = window.setTimeout(para, j.dura * 1000); localStorage.setItem(DIA, today()); } catch { /* sem som */ } };
  const natal = f?.id === 'natal', rua = tela === 'rotas/nav';
  useEffect(() => {
    if (!natal) return; let k = 0;
    const toque = () => { let v = ''; try { v = localStorage.getItem(DIA) || ''; } catch { /* */ } if (v === today() || !sons() || onRoute() || document.querySelector('.noel, .abertura') || /^#rotas\/nav/.test(location.hash)) return; k = window.setTimeout(() => { if (!document.querySelector('.noel')) liga(); }, 250); };
    addEventListener('pointerup', toque); return () => { removeEventListener('pointerup', toque); clearTimeout(k); };
  }, [natal]);
  useEffect(() => { if (!natal || rua) para(); }, [natal, rua]);
  useEffect(() => { const h = () => { if (document.hidden) para(); }; document.addEventListener('visibilitychange', h); addEventListener('b2-noel', para); return () => { document.removeEventListener('visibilitychange', h); removeEventListener('b2-noel', para); para(); }; }, []);
  if (!natal || rua || (!on && !(nova && tela === 'inicio'))) return null;
  return <button className={'jingle' + (on ? ' on' : '') + (tela === 'inicio' && nova ? ' no-ini' : '')} aria-label={on ? 'Parar a música' : 'Tocar Jingle Bells'} onPointerUp={e => e.stopPropagation()} onClick={() => (on ? para() : liga())}><Icon name={on ? 'volume' : 'mute'} size={18} />{on && <i aria-hidden="true"><b /><b /><b /></i>}</button>;
}
