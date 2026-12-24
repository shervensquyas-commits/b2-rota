import { useEffect, useRef, useState } from 'react';
import type { Data } from '../lib/store';
import { today } from '../lib/format';
import { Bot, type Act } from './Bot';
import { useGarageVisual } from './DailyGoalBar';
import './Rua.css';

// A rua do dia: o veículo da garagem avança uma casa a cada entrega tratada. São imagens prontas a deslizar (sem 3D ao vivo, para poupar bateria).
export interface RuaState { all: number; done: number; failed: number; marks: ('ok' | 'nao')[] }
export function ruaState(rows: { date: string; status: string; doneAt?: string }[], day = today()): RuaState {
  const l = rows.filter(d => d.date === day), closed = l.filter(d => d.status === 'entregue' || d.status === 'falhou').sort((a, b) => (a.doneAt || '').localeCompare(b.doneAt || ''));
  return { all: l.length, done: closed.filter(d => d.status === 'entregue').length, failed: closed.filter(d => d.status === 'falhou').length, marks: closed.map(d => (d.status === 'entregue' ? 'ok' : 'nao')) };
}
const GAP = 156; // distância entre casas (px)
const night = () => { const h = new Date().getHours(); return h >= 18 || h < 6; };

/** `from`: começa uma casa atrás e avança ao aparecer. */
export function Rua({ state, from, label }: { state: RuaState; from?: number; label?: boolean }) {
  const v = useGarageVisual()?.selected || 'car', at = state.marks.length, end = state.all > 0 && at >= state.all;
  const [pos, setPos] = useState(from ?? at); const [go, setGo] = useState(false); const last = useRef(pos);
  useEffect(() => { const t = window.setTimeout(() => setPos(at), from != null ? 450 : 60); return () => clearTimeout(t); }, [at]);
  useEffect(() => { if (last.current === pos) return; last.current = pos; setGo(true); const t = window.setTimeout(() => setGo(false), 1700); return () => clearTimeout(t); }, [pos]);
  const act: Act = go ? 'aceno' : end ? 'danca' : state.marks[at - 1] === 'nao' ? 'pensa' : 'parado';
  const near = Array.from({ length: state.all }, (_, i) => i).filter(i => Math.abs(i + 1 - pos) <= 4);
  const left = state.all - at;
  return (
    <div className={`rua ${night() ? 'rua-noite' : 'rua-dia'} ${go ? 'rua-anda' : ''}`} role="img" aria-label={`${state.done} de ${state.all} entregas feitas${state.failed ? `, ${state.failed} não entregues` : ''}`}>
      <i className="rua-ceu" />
      <div className="rua-casas" style={{ backgroundPositionX: -(pos * GAP) + 'px' }} />
      <div className="rua-marcas" style={{ transform: `translateX(${-(pos * GAP)}px)` }}>
        {near.map(i => { const m = i < pos ? state.marks[i] : undefined; return <span key={i} className={'rua-pin ' + (m || '')} style={{ left: (i + 1) * GAP }}>{m === 'ok' ? '✓' : m === 'nao' ? '!' : i + 1}</span>; })}
        {state.all > 0 && <span className="rua-fim" style={{ left: (state.all + .62) * GAP }}>🏁</span>}
      </div>
      <div className={'rua-carro rua-' + v}><div className="rua-bot"><Bot act={act} /></div><img src={`/media/rua/${v}.webp`} alt="" draggable={false} /></div>
      {label && <div className="rua-txt"><b>{end ? 'Rota do dia fechada! 🎉' : at ? `${state.done} de ${state.all} entregues` : 'Tudo pronto para sair'}</b><span>{end ? (state.failed ? `${state.done} entregues · ${state.failed} não entregues` : `${state.done} entregues, nenhuma para trás`) : `${left === 1 ? 'falta 1' : `faltam ${left}`}${state.failed ? ` · ${state.failed} não ${state.failed === 1 ? 'entregue' : 'entregues'}` : ''}`}</span></div>}
    </div>
  );
}
/** Cartão do Início. Só aparece em dia com entregas. */
export function RuaCard({ data }: { data: Data }) {
  const s = ruaState(data.deliveries); if (!s.all) return null;
  return <div className="card rua-card"><Rua state={s} label /></div>;
}
