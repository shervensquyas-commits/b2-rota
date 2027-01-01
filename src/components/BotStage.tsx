import { useEffect, useRef, useState } from 'react';
import { Bot, type Act } from './Bot';
import { useSeason, daysTo } from '../lib/season';
import { noelTheme, playNoel } from './Noel';
import { brl } from '../lib/format';

export interface BotInfo { name: string; left: number; all: number; done: number; earned: number; expected: number; next?: string; failed: number; alerts?: string[]; memoria?: string }
const pick = <T,>(a: T[], not?: T) => { const b = a.length > 1 ? a.filter(x => x !== not) : a; return b[Math.floor(Math.random() * b.length)]; };

/** Palco do mascote no Início: conversa sobre o dia, reage ao toque, ao carinho e a muitos toques seguidos. */
export function BotStage({ info }: { info: BotInfo }) {
  const s = useSeason(); const d = s ? daysTo(s) : 0;
  const lines = (): string[] => {
    const l: string[] = [];
    if (!info.all) l.push('Ainda sem entregas hoje. Me mostra a lista do dia que eu leio!', 'Pronto para sair quando você quiser.');
    else if (info.left) {
      l.push(`${info.left === 1 ? 'Falta só 1 pacote' : `Faltam ${info.left} pacotes`} hoje. Bora?`, `O dia todo dá ${brl(info.expected)}.`);
      if (info.memoria) l.push(info.memoria);
      if (info.next) l.push(`A próxima é na ${info.next}.`);
      if (info.done) l.push(`Você já fez ${info.done} de ${info.all}. Tá voando!`);
    } else l.push(info.failed ? 'Acabou a lista de hoje. As que não deram ficam para depois.' : 'Tudo entregue hoje. Orgulho de você!', `Hoje rendeu ${brl(info.earned)}.`);
    for (const a of info.alerts || []) l.unshift(`Lembrete: ${a}.`);
    if (s) l.push(s.wish);
    l.push('Bebeu água hoje?', 'Cinto posto e celular no suporte, combinado?');
    return l;
  };
  const hello = () => (s ? (d === 0 ? `${s.hi}, ${info.name}!` : d > 1 ? `Oi, ${info.name}! ${s.name} é daqui a ${d} dias.` : d === 1 ? `Oi, ${info.name}! Amanhã é ${s.name}.` : `Oi, ${info.name}!`) : info.memoria && info.left ? `Oi, ${info.name}! ${info.memoria}` : `Oi, ${info.name}! Toque em mim.`);
  const [say, setSay] = useState(hello); const [play, setPlay] = useState<{ act: Act; n: number }>({ act: 'aceno', n: 1 });
  const go = (act: Act, text: string) => { setPlay(p => ({ act, n: p.n + 1 })); setSay(text); };
  useEffect(() => { setPlay(p => ({ act: 'aceno', n: p.n + 1 })); setSay(hello()); }, [s?.id]);
  useEffect(() => { const f = () => go('danca', 'Você acendeu todos os enfeites! 🎉'); addEventListener('b2-festa-full', f); return () => removeEventListener('b2-festa-full', f); }, []);
  const mem = useRef(info.memoria); useEffect(() => { if (info.memoria && !mem.current && info.left) setSay(`Oi, ${info.name}! ${info.memoria}`); mem.current = info.memoria; }, [info.memoria]);
  const was = useRef(info.done); useEffect(() => { if (info.done > was.current) go('pulo', info.left ? `Mais uma! ${info.left === 1 ? 'Falta só 1' : `Faltam ${info.left}`}.` : 'Era a última! Dia fechado!'); was.current = info.done; }, [info.done]);

  const taps = useRef<number[]>([]); const rub = useRef({ on: false, x: 0, sum: 0, turns: 0, dir: 0, used: false });
  const tap = () => {
    if (rub.current.used) { rub.current.used = false; return; }
    const t = Date.now(); taps.current = [...taps.current.filter(x => t - x < 1800), t]; navigator.vibrate?.(15);
    if (taps.current.length >= 5) { taps.current = []; go('tonto', pick(['Opa, tô vendo dois mapas…', 'Calma, fiquei tonto!'])); return; }
    if (s) dispatchEvent(new Event('b2-festa-boom'));
    const text = pick(lines(), say);
    go(/^(A próxima|Lembrete)/.test(text) ? 'aponta' : text === s?.wish ? 'entrega' : /Orgulho|voando|rendeu/.test(text) ? 'paz' : pick<Act>(['aceno', 'pulo', 'danca', 'giro', 'paz', 'entrega', 'aponta'], play.act), text);
  };
  const move = (e: React.PointerEvent) => {
    const r = rub.current; if (!r.on) return; const dx = e.clientX - r.x; r.x = e.clientX; r.sum += Math.abs(dx); const dir = Math.sign(dx); if (dir && dir !== r.dir) { r.dir = dir; r.turns++; }
    if (!r.used && r.sum > 110 && r.turns >= 3) { r.used = true; navigator.vibrate?.([20, 40, 20]); go('carinho', pick(['Aww, carinho! 💜', 'Assim eu até esqueço o trânsito…'])); }
  };
  return (
    <div className="bot-stage">
      <button className="bot-tap" aria-label="Brincar com o B2-Bot" onClick={tap} onPointerDown={e => { rub.current = { on: true, x: e.clientX, sum: 0, turns: 0, dir: 0, used: false }; }} onPointerMove={move} onPointerUp={() => { rub.current.on = false; }} onPointerLeave={() => { rub.current.on = false; }}>
        <Bot live play={play} />
      </button>
      <div className="bot-side">
        <p className="bot-say" key={say} role="status">{say}</p>
        <div className="row wrap" style={{ gap: 6 }}>
          <button className="bot-chip" onClick={() => go('danca', pick(['Solta o som! 🎶', 'Essa eu treinei na garagem.'], say))}>Dançar</button>
          <button className="bot-chip" onClick={() => dispatchEvent(new CustomEvent('b2-falar'))}>Falar</button>
          <button className="bot-chip" onClick={() => dispatchEvent(new Event('b2-ask'))}>Perguntar</button>
          {noelTheme() && <button className="bot-chip" onClick={playNoel}>Trenó</button>}
        </div>
      </div>
    </div>
  );
}
