import { icone } from '../lib/season';
import { useState } from 'react';
import { Icon } from '../components/Icon';
import { TopBar } from '../components/ui';
import { type Data, type useRoute as UR } from '../lib/store';
import { brl, monthName, monthRange, num, parseIso, iso, today, dur } from '../lib/format';
import { payFor, period, kmPerL, units } from '../lib/calc';
import { CATS } from './Financeiro';
import { downloadText, exportCsv } from './Entregas';
import type { ExpenseCat } from '../lib/db';

export function Relatorio({ data }: { data: Data; route: ReturnType<typeof UR> }) {
  const [ref, setRef] = useState(today());
  const [a, b] = monthRange(ref);
  const p = period(a, b, data);
  const d = parseIso(ref);
  const prev = () => setRef(iso(new Date(d.getFullYear(), d.getMonth() - 1, 1)));
  const next = () => setRef(iso(new Date(d.getFullYear(), d.getMonth() + 1, 1)));
  const year = period(`${d.getFullYear()}-01-01`, b, data);
  const dels = data.deliveries.filter(x => x.date >= a && x.date <= b && x.status === 'entregue');
  const bySup = new Map<string, { n: number; v: number }>();
  for (const x of dels) { const k = data.suppliers.find(s => s.id === x.supplierId)?.name || 'Padrão'; const r = bySup.get(k) || { n: 0, v: 0 }; r.n += units(x); r.v += payFor(x, data); bySup.set(k, r); }
  const workDays = new Set(dels.map(x => x.date)).size;
  const exps = data.expenses.filter(e => e.date >= a && e.date <= b);
  const title = `${monthName(a)[0].toUpperCase() + monthName(a).slice(1)} de ${d.getFullYear()}`;

  const csvExp = () => {
    const esc = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = exps.map(e => [e.date, CATS[e.cat as ExpenseCat]?.l, e.note, e.amount.toFixed(2).replace('.', ','), e.liters ?? '', e.by].map(esc).join(';'));
    downloadText(`despesas-${a.slice(0, 7)}.csv`, '﻿data;categoria;descricao;valor;litros;quem\n' + lines.join('\n'), 'text/csv');
  };

  return (
    <>
      <TopBar title="Relatório mensal" right={<button className="iconbtn no-print" aria-label="Imprimir ou salvar PDF" onClick={() => window.print()}><Icon name="download" /></button>} />
      <div className="page" style={{ maxWidth: 820 }}>
        <div className="row between no-print">
          <button className="iconbtn" aria-label="Mês anterior" onClick={prev}><Icon name="left" /></button>
          <h2>{title}</h2>
          <button className="iconbtn" aria-label="Mês seguinte" onClick={next} disabled={b >= monthRange()[1]}><Icon name="right" /></button>
        </div>
        <div className="card">
          <div className="row between" style={{ marginBottom: 10 }}>
            <div><p className="eyebrow">B2 Rota · relatório de atividade</p><h2>{title}</h2></div>
            <img src={icone()} alt="" style={{ width: 44, height: 44, borderRadius: 12 }} />
          </div>
          <h3 style={{ margin: '8px 0' }}>Receitas</h3>
          <div className="kv"><span>Receita bruta (entregas)</span><span>{brl(p.revenue)}</span></div>
          {[...bySup.entries()].map(([k, v]) => <div key={k} className="kv"><span style={{ paddingLeft: 12 }}>{k} · {v.n} {v.n === 1 ? 'entrega' : 'entregas'}</span><span>{brl(v.v)}</span></div>)}
          <div className="kv"><span>Receita bruta acumulada em {d.getFullYear()}</span><span>{brl(year.revenue)}</span></div>
          <h3 style={{ margin: '14px 0 8px' }}>Custos</h3>
          <div className="kv"><span>Combustível consumido ({num(p.km, 0)} km · {num(p.km / kmPerL(data))} L)</span><span>{brl(p.fuel)}</span></div>
          <div className="kv"><span>Manutenção (reserva {brl(data.settings.maintPerKm)}/km)</span><span>{brl(p.maintProvision + p.maintOver)}</span></div>
          {(['estacionamento', 'alimentacao', 'outros', 'perda'] as ExpenseCat[]).filter(c => p.byCat[c]).map(c => <div key={c} className="kv"><span>{CATS[c].l}</span><span>{brl(p.byCat[c])}</span></div>)}
          <div className="kv total"><span>Lucro do mês</span><span>{brl(p.profit)}</span></div>
          <h3 style={{ margin: '14px 0 8px' }}>Atividade</h3>
          <div className="kv"><span>Entregas feitas / não entregues</span><span>{p.delivered} / {p.failed}</span></div>
          <div className="kv"><span>Dias trabalhados</span><span>{workDays}</span></div>
          <div className="kv"><span>Horas registradas</span><span>{dur(p.minutes)}</span></div>
          <div className="kv"><span>Abastecimentos pagos</span><span>{brl(p.refuels)}{p.refuelLiters ? ` · ${num(p.refuelLiters)} L` : ''}</span></div>
          {Object.entries(p.byPerson).map(([k, v]) => <div key={k} className="kv"><span>{k}</span><span>{v.n} entregas · {brl(v.rev)}</span></div>)}
          <p className="tiny muted" style={{ marginTop: 12 }}>Combustível e manutenção calculados pelos km {p.kmReal ? 'do hodômetro' : 'estimados'}. Guarde os comprovantes dos abastecimentos e serviços. Este resumo ajuda na declaração (MEI/IR), mas não substitui um contador.</p>
        </div>
        <div className="grid g2 no-print">
          <button className="btn purple" style={{ gridColumn: '1/-1' }} onClick={() => window.print()}><Icon name="file" size={18} /> Imprimir / PDF</button>
          <button className="btn soft" onClick={() => exportCsv(data.deliveries.filter(x => x.date >= a && x.date <= b), data, `entregas-${a.slice(0, 7)}`)}><Icon name="download" size={18} /> Entregas</button>
          <button className="btn soft" onClick={csvExp}><Icon name="download" size={18} /> Despesas</button>
        </div>
      </div>
    </>
  );
}
