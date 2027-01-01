import { Bot } from './Bot';
import { season } from '../lib/season';
import { useEffect, useRef, useState } from 'react';
import { Chegou } from '../novo/Chegou';
import { useNovo } from '../novo/novo';
import { getSession } from '../lib/db';
import { payFor } from '../lib/calc';
import { today } from '../lib/format';
import { go } from '../lib/store';
import { brl } from '../lib/format';
import type { Data } from '../lib/store';
import { somEntregue, somNaoDeu } from '../lib/som';
import { Rua, ruaState } from './Rua';

// Reações do mascote: feliz a jogar dinheiro quando entrega, triste a chorar quando não dá.
type FX = { kind: 'happy' | 'sad'; amount?: number; text?: string; id: number };
export function celebrate(amount: number) { window.dispatchEvent(new CustomEvent('b2-fx', { detail: { kind: 'happy', amount } })); }
export function mourn(text?: string) { window.dispatchEvent(new CustomEvent('b2-fx', { detail: { kind: 'sad', text } })); }

export function MascotFX({ data }: { data: Data }) {
  const [fx, setFx] = useState<FX | null>(null), nova = useNovo();
  // última do dia resolvida agora neste celular: filme da chegada (só nas telas novas)
  const hoje = data.deliveries.filter(d => d.date === today()), faltam = hoje.filter(d => d.status === 'pendente').length, antes = useRef<number | null>(null), agora = useRef(0), zerou = useRef(0), [fechou, setFechou] = useState(false);
  useEffect(() => { if (!data.ready) return; const a = antes.current; antes.current = faltam; if (nova && a != null && a > 0 && !faltam && hoje.length > 1) { zerou.current = Date.now(); if (Date.now() - agora.current < 6000) { setFx(null); setFechou(true); } } }, [faltam, data.ready, nova]);
  useEffect(() => {
    let t: number | undefined;
    const on = (e: Event) => {
      const d = (e as CustomEvent).detail; agora.current = Date.now(); const fim = Date.now() - zerou.current < 6000; if (fim) { zerou.current = 0; setFechou(true); return; }
      setFx({ ...d, id: Date.now() });
      (d.kind === 'happy' ? somEntregue : somNaoDeu)();
      navigator.vibrate?.(d.kind === 'happy' ? [40, 30, 40] : [200]);
      clearTimeout(t); t = window.setTimeout(() => setFx(null), d.kind === 'happy' ? (/^#rotas\/nav/.test(location.hash) ? 2600 : 3600) : 3000);
    };
    window.addEventListener('b2-fx', on);
    return () => { window.removeEventListener('b2-fx', on); clearTimeout(t); };
  }, []);
  if (fechou) { const f = hoje.filter(d => d.status === 'entregue'); return <Chegou feitas={f.length} falhou={hoje.length - f.length} ganho={f.reduce((a, d) => a + payFor(d, data), 0)} nome={getSession()?.name || ''} fim={() => { setFechou(false); go('inicio/fechar'); }} />; }
  if (!fx) return null;
  const happy = fx.kind === 'happy';
  const st = happy && !/^#rotas\/nav/.test(location.hash) ? ruaState(data.deliveries) : null; // a navegar fica só o aviso curto
  const bills = Array.from({ length: happy ? 26 : 0 }, (_, i) => ({ left: (i * 37) % 100, delay: (i % 9) * 0.11, dur: 1.4 + (i % 5) * 0.25, rot: (i * 47) % 360, e: (season()?.fx || ['💵', '💸', '🪙', '💰'])[i % 4] }));
  return (
    <div className={'mfx ' + fx.kind} key={fx.id} onClick={() => setFx(null)} role="status" aria-live="polite">
      {bills.map((b, i) => <span key={i} className="bill" style={{ left: `${b.left}%`, animationDelay: `${b.delay}s`, animationDuration: `${b.dur}s`, ['--r' as any]: `${b.rot}deg` }}>{b.e}</span>)}
      <div className="mfx-card">
        {st && st.marks.length > 0 ? <Rua state={st} from={st.marks.length - 1} /> : <div className="mfx-bot">
          <Bot act={happy ? 'pulo' : 'triste'} />
          {happy && <span className="spark s1">✨</span>}
          {happy && <span className="spark s2">✨</span>}
        </div>}
        <b>{happy ? `+${brl(fx.amount || 0)}` : 'Não foi desta vez…'}</b>
        <span>{happy ? season() ? `Entregue! ${season()!.id === 'natal' ? 'Ho ho ho! 🎅' : 'Mandou bem 💜'}` : 'Entregue! Mandou bem 💜' : fx.text || 'Fica reagendada. Bora para a próxima! 💪'}</span>
      </div>
    </div>
  );
}
