import { useMemo, useState } from 'react';
import { Icon } from '../components/Icon';
import { MiniBars, Seg, Sheet, TopBar } from '../components/ui';
import { addrLine, StatusChip } from '../components/DeliveryParts';
import { type Data, type useRoute as UR } from '../lib/store';
import { brl, weekRange, monthRange, today, addDays, weekdayCap, shortDate, parseIso, dayLabel } from '../lib/format';
import { period, payFor } from '../lib/calc';

export function Historico({ data }: { data: Data; route: ReturnType<typeof UR> }) {
  const [p, setP] = useState<'dia' | 'semana' | 'mes'>('semana');
  const [open, setOpen] = useState<string | null>(null);
  const [a, b] = p === 'dia' ? [today(), today()] : p === 'semana' ? weekRange() : monthRange();
  const per = period(a, b, data);

  const days = useMemo(() => {
    const out: string[] = []; let d = b;
    while (d >= a) { out.push(d); d = addDays(d, -1); }
    return out.filter(x => x <= today());
  }, [a, b]);
  const rows = days.map(d => ({ d, p: period(d, d, data) })).filter(x => x.p.delivered || x.p.failed || x.p.spending || x.d === today());
  const chart = (p === 'mes' ? days.slice().reverse() : days.slice().reverse()).map(d => {
    const pp = period(d, d, data);
    return { label: p === 'mes' ? String(parseIso(d).getDate()) : weekdayCap(d).slice(0, 3), v: pp.delivered, hi: d === today(), title: `${shortDate(d)}: ${pp.delivered} entregas, ${brl(pp.profit)}` };
  });

  return (
    <>
      <TopBar title="Histórico de entregas" />
      <div className="page" style={{ maxWidth: 980 }}>
        <Seg value={p} onChange={setP} options={[['dia', 'Hoje'], ['semana', 'Semana'], ['mes', 'Mês']]} />
        <div className="grid g4 collapse">
          <div className="tile plain"><span className="ic"><Icon name="box" /></span><span className="v">{per.delivered}</span><span className="l muted">Entregas</span></div>
          <div className="tile plain"><span className="ic" style={{ background: 'var(--good-50)', color: 'var(--good)' }}><Icon name="dollar" /></span><span className="v">{brl(per.revenue)}</span><span className="l muted">Ganhos</span></div>
          <div className="tile plain"><span className="ic" style={{ background: 'var(--bad-50)', color: 'var(--bad)' }}><Icon name="receipt" /></span><span className="v">{brl(per.spending)}</span><span className="l muted">Despesas</span></div>
          <div className="tile lime"><span className="ic"><Icon name="wallet" /></span><span className="v">{brl(per.profit)}</span><span className="l">Lucro líquido</span></div>
        </div>
        {p !== 'dia' && <div className="card"><h3>Entregas por dia</h3><MiniBars data={chart} /></div>}
        <div className="card pad0">
          <div className="list">
            {rows.length === 0 && <p className="muted small" style={{ padding: 16 }}>Ainda sem histórico neste período.</p>}
            {rows.map(({ d, p: pp }) => (
              <button key={d} className="li" onClick={() => setOpen(d)}>
                <span className="col grow" style={{ gap: 0 }}><span className="t">{weekdayCap(d)}</span><span className="s">{shortDate(d)}{pp.failed ? ` · ${pp.failed} ${pp.failed === 1 ? 'não entregue' : 'não entregues'}` : ''}</span></span>
                <span className="small muted">{pp.delivered} {pp.delivered === 1 ? 'entrega' : 'entregas'}</span>
                <b className="num" style={{ color: 'var(--good)', minWidth: 84, textAlign: 'right' }}>{brl(pp.profit)}</b>
                <Icon name="right" size={18} />
              </button>
            ))}
          </div>
        </div>
      </div>
      <Sheet open={!!open} onClose={() => setOpen(null)} title={open ? dayLabel(open) : ''}>
        {open && <DayDetail data={data} day={open} />}
      </Sheet>
    </>
  );
}

function DayDetail({ data, day }: { data: Data; day: string }) {
  const p = period(day, day, data);
  const list = data.deliveries.filter(d => d.date === day).sort((a, b) => (a.doneAt || '').localeCompare(b.doneAt || ''));
  return (
    <div className="col">
      <div className="grid g3">
        <div className="stat"><b>{p.delivered}</b><span>Entregues</span></div>
        <div className="stat"><b>{Math.round(p.km)} km</b><span>{p.kmReal ? 'hodômetro' : 'estimado'}</span></div>
        <div className="stat"><b style={{ color: 'var(--good)' }}>{brl(p.profit)}</b><span>Lucro</span></div>
      </div>
      <div className="card pad0 flat">
        <div className="list">
          {list.map(d => (
            <a key={d.id} className="li" href={'#entregas/ver/' + d.id}>
              <span className="col grow" style={{ gap: 2 }}><span className="t">{addrLine(d)}</span><span className="s">{[d.customer, d.doneBy].filter(Boolean).join(' · ')}</span></span>
              <StatusChip d={d} /><b className="num small">{brl(payFor(d, data))}</b>
            </a>
          ))}
        </div>
      </div>
    </div>
  );
}
