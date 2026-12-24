import { liveWhy } from '../lib/live';
import { fixNow } from '../lib/device';
import { insideCity } from '../lib/geo';
import { useEffect, useState } from 'react';
import { Icon } from './Icon';
import { Field, NumInput, Sheet } from './ui';
import { addrLine } from './DeliveryParts';
import { db, getSession, patch, remove, save, type Delivery, type RouteStop, type StopType } from '../lib/db';
import { go, toast } from '../lib/store';
import { addDays, dayLabel, today } from '../lib/format';

export const STOP_TYPES: Record<StopType, { label: string; icon: string; min: number; emoji: string }> = {
  abastecer: { label: 'Abastecer', icon: 'fuel', min: 15, emoji: '⛽' },
  comer: { label: 'Comer', icon: 'food', min: 30, emoji: '🍽️' },
  livre: { label: 'Paragem livre', icon: 'pause', min: 10, emoji: '⏸️' },
};

/** Posição de cada paragem na lista de entregas pendentes (índice da entrega antes da qual fica). */
export function stopSlots(stops: RouteStop[], ordered: Delivery[]) {
  return stops.filter(s => !s.doneAt).map(s => {
    const i = s.afterId ? ordered.findIndex(d => d.id === s.afterId) : -1;
    return { stop: s, before: i < 0 ? 0 : i + 1 }; // entrega já feita ou removida: a paragem passa a ser a próxima
  }).sort((a, b) => a.before - b.before);
}
/** Minutos de paragens antes da entrega no índice i. */
export function stopMinutesBefore(slots: ReturnType<typeof stopSlots>, i: number) {
  return slots.filter(x => x.before <= i).reduce((a, x) => a + x.stop.durMin, 0);
}

// ---- adicionar / editar paragem -------------------------------------------
export function StopSheet({ open, onClose, date, ordered, editing }: { open: boolean; onClose: () => void; date: string; ordered: Delivery[]; editing?: RouteStop | null }) {
  const [type, setType] = useState<StopType>('abastecer');
  const [dur, setDur] = useState<number | undefined>(15);
  const [afterId, setAfterId] = useState('');
  const [note, setNote] = useState('');
  useEffect(() => {
    if (!open) return;
    if (editing) { setType(editing.type); setDur(editing.durMin); setAfterId(editing.afterId); setNote(editing.note); }
    else { setType('abastecer'); setDur(15); setAfterId(ordered[Math.min(ordered.length - 1, Math.floor(ordered.length / 2))]?.id || ''); setNote(''); }
  }, [open]);
  const ok = async () => {
    const rec = { kind: 'routestop' as const, date, type, afterId, durMin: Math.max(1, Math.round(dur || STOP_TYPES[type].min)), note: note.trim() };
    if (editing) await patch<RouteStop>(editing.id, rec); else await save<RouteStop>(rec as any);
    toast(editing ? 'Paragem alterada' : `${STOP_TYPES[type].label} adicionado à rota`, 'ok'); onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title={editing ? 'Editar paragem' : 'Adicionar paragem'}>
      <div className="col">
        <div className="row" style={{ gap: 8 }}>
          {(Object.keys(STOP_TYPES) as StopType[]).map(k => (
            <button key={k} className={'pick' + (type === k ? ' on' : '')} style={{ flexDirection: 'column', gap: 4, padding: '12px 8px' }} onClick={() => { setType(k); if (!editing) setDur(STOP_TYPES[k].min); }}>
              <span style={{ fontSize: 24 }}>{STOP_TYPES[k].emoji}</span><b className="small">{STOP_TYPES[k].label}</b>
            </button>
          ))}
        </div>
        <Field label="Quanto tempo?"><NumInput value={dur} onChange={setDur} suffix="min" decimals={0} /></Field>
        <Field label="Onde na rota?">
          <select className="input" value={afterId} onChange={e => setAfterId(e.target.value)}>
            <option value="">Antes da primeira entrega</option>
            {ordered.map((d, i) => <option key={d.id} value={d.id}>Depois da {i + 1}ª · {addrLine(d).slice(0, 40)}</option>)}
          </select>
        </Field>
        <Field label="Nota (opcional)"><input className="input" value={note} onChange={e => setNote(e.target.value)} placeholder={type === 'abastecer' ? 'Posto…' : type === 'comer' ? 'Onde…' : ''} /></Field>
        <button className="btn lime lg block" onClick={ok}><Icon name="check" /> {editing ? 'Guardar' : 'Adicionar à rota'}</button>
        {editing && <button className="btn danger block" onClick={async () => { await remove(editing.id); toast('Paragem removida'); onClose(); }}><Icon name="trash" size={18} /> Tirar da rota</button>}
      </div>
    </Sheet>
  );
}

// ---- concluir paragem ------------------------------------------------------
export async function finishStop(s: RouteStop) {
  await patch<RouteStop>(s.id, { doneAt: new Date().toISOString(), doneBy: getSession()?.name });
  if (s.type === 'abastecer') { toast('Paragem feita. Lance o abastecimento para o consumo ficar certo.', 'info', { label: 'Lançar', run: () => go('financeiro/despesa') }); }
  else toast('Paragem feita', 'ok');
}

const DOOR_GPS_M = 50; // o ponto fica gravado como certo para a equipe: só com GPS bom
// ---- ações de uma entrega da rota --------------------------------------------
export function RowActions({ d, onClose }: { d: Delivery | null; onClose: () => void }) {
  const [other, setOther] = useState('');
  const [sure, setSure] = useState(false);
  const [gps, setGps] = useState(false);
  useEffect(() => { setOther(''); setSure(false); }, [d?.id]);
  if (!d) return null;
  const move = async (date: string) => {
    await patch<Delivery>(d.id, { date, seq: undefined, trip: undefined, legMin: undefined, etaMin: undefined, rescheduledFrom: d.date });
    toast(`Passou para ${dayLabel(date).toLowerCase()}`, 'ok'); onClose();
  };
  return (
    <Sheet open={!!d} onClose={onClose} title={addrLine(d) || 'Entrega'}>
      <div className="col">
        <button className="li" onClick={() => move(addDays(d.date > today() ? d.date : today(), 1))}><span className="badge-ic"><Icon name="calendar" size={18} /></span><span className="t grow">Passar para o dia seguinte</span></button>
        <label className="li"><span className="badge-ic"><Icon name="calendar" size={18} /></span><span className="t grow">Passar para outro dia</span>
          <input type="date" className="input" style={{ width: 150 }} value={other} min={today()} onChange={e => { setOther(e.target.value); if (e.target.value) void move(e.target.value); }} /></label>
        <button className="li" disabled={gps} onClick={async () => {
          setGps(true); const here = await fixNow(12000, 5000); setGps(false);
          if (!here || !insideCity(here)) return toast('Não consegui o GPS. Tente ao ar livre.', 'err');
          if (here.acc > DOOR_GPS_M) return toast(`O GPS está com margem de ${Math.round(here.acc)} m: não dá para acertar a porta. Tente ao ar livre.`, 'err');
          await patch<Delivery>(d.id, { lat: here.lat, lng: here.lng, geo: 'manual' });
          toast('Local acertado. Da próxima vez esta morada já fica no sítio certo.', 'ok'); onClose();
        }}><span className="badge-ic"><Icon name="pin" size={18} /></span><span className="t grow">{gps ? 'A ler o GPS…' : 'Estou na porta: acertar o local'}</span></button>
        <button className="li" onClick={() => { onClose(); go('entregas/editar/' + d.id); }}><span className="badge-ic"><Icon name="pen" size={18} /></span><span className="t grow">Editar morada ou dados</span></button>
        <button className="li" onClick={async () => { if (!sure) return setSure(true); await remove(d.id); toast('Entrega apagada'); onClose(); }} style={{ color: 'var(--bad)' }}>
          <span className="badge-ic" style={{ background: 'var(--bad-50)', color: 'var(--bad)' }}><Icon name="trash" size={18} /></span><span className="t grow">{sure ? 'Toque de novo para apagar de vez' : 'Apagar esta entrega'}</span></button>
      </div>
    </Sheet>
  );
}

// ---- apagar / desfazer a rota do dia ---------------------------------------
export function ClearRouteSheet({ open, onClose, date, deliveries, stops, cacheKey, onCleared }: { open: boolean; onClose: () => void; date: string; deliveries: Delivery[]; stops: RouteStop[]; cacheKey: string; onCleared: () => void }) {
  const [sure, setSure] = useState<'' | 'apagar'>('');
  useEffect(() => { if (open) setSure(''); }, [open]);
  const pend = deliveries.filter(d => d.status === 'pendente');
  const undo = async () => {
    for (const d of pend) await patch<Delivery>(d.id, { seq: undefined, trip: undefined, legMin: undefined, etaMin: undefined, planStopMin: undefined });
    liveWhy('ela limpou a rota ou a ordem'); await db.meta.delete(cacheKey); onCleared();
    toast('Ordem da rota desfeita. As entregas continuam lá.', 'ok'); onClose();
  };
  const wipe = async () => {
    if (sure !== 'apagar') return setSure('apagar');
    for (const d of pend) await remove(d.id);
    for (const s of stops) await remove(s.id);
    liveWhy('ela limpou a rota ou a ordem'); await db.meta.delete(cacheKey); onCleared();
    toast(`Rota apagada (${pend.length} entregas)`, 'ok'); onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title={`Rota de ${dayLabel(date).toLowerCase()}`}>
      <div className="col">
        <button className="pick" onClick={undo}><span className="badge-ic"><Icon name="undo" size={18} /></span><span className="grow" style={{ textAlign: 'left' }}><b>Desfazer a rota</b><br /><span className="small muted">Tira a ordem e os horários. As {pend.length} entregas ficam para otimizar de novo.</span></span></button>
        <button className="pick" style={sure ? { borderColor: 'var(--bad)' } : undefined} onClick={wipe}><span className="badge-ic" style={{ background: 'var(--bad-50)', color: 'var(--bad)' }}><Icon name="trash" size={18} /></span><span className="grow" style={{ textAlign: 'left' }}><b style={{ color: 'var(--bad)' }}>{sure ? 'Toque de novo para confirmar' : 'Apagar a rota inteira'}</b><br /><span className="small muted">Apaga as {pend.length} entregas pendentes e as paragens deste dia. As já entregues ficam no histórico.</span></span></button>
      </div>
    </Sheet>
  );
}
