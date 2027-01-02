import { useEffect, useMemo, useState } from 'react';
import { CartaoPagamento, Conferir } from '../components/Conferir';
import { Icon } from '../components/Icon';
import { Bar, Confirm, Field, NumInput, Seg, Sheet, TopBar, Toggle } from '../components/ui';
import { type Data, type useRoute as UR, go, toast } from '../lib/store';
import { getSession, patch, remove, save, type Bill, type Expense, type ExpenseCat } from '../lib/db';
import { brl, dur, num, today, weekRange, monthRange, shortDate, daysBetween, addDays, parseIso, iso } from '../lib/format';
import { goalForecast, kmPerL, period } from '../lib/calc';
import { useNovo, vibra } from '../novo/novo';

export const CATS: Record<ExpenseCat, { l: string; i: string }> = {
  combustivel: { l: 'Combustível', i: 'fuel' }, manutencao: { l: 'Manutenção', i: 'wrench' }, estacionamento: { l: 'Estacionamento', i: 'parking' },
  alimentacao: { l: 'Alimentação', i: 'food' }, perda: { l: 'Perda / multa', i: 'alert' }, outros: { l: 'Outros', i: 'more' },
};

type P = 'dia' | 'semana' | 'mes';
/** O lucro em destaque; tocar numa barra mostra aquele dia. */
function Resumo({ a, b, p, per, goal, data, pagar }: { a: string; b: string; p: P; per: ReturnType<typeof period>; goal: number; data: Data; pagar: Bill[] }) {
  const [sel, setSel] = useState<string | null>(null); useEffect(() => setSel(null), [p]);
  const dias = useMemo(() => { if (p === 'dia') return []; const r: { d: string; v: number; n: number }[] = []; for (let d = a; d <= b; d = addDays(d, 1)) { if (d > today()) { r.push({ d, v: 0, n: -1 }); continue; } const x = period(d, d, data); r.push({ d, v: x.profit, n: x.delivered }); } return r; }, [a, b, p, data]);
  const mx = Math.max(1, ...dias.map(x => x.v)), at = dias.find(x => x.d === sel), pct = goal > 0 ? Math.max(0, Math.min(1, per.profit / goal)) : 0;
  return (
    <>
      <section className="fin rise">
        <span className="fin-r">{at ? `Lucro de ${shortDate(at.d)}` : `Lucro ${p === 'dia' ? 'de hoje' : p === 'semana' ? 'da semana' : 'do mês'}`}</span>
        <b className="fin-v num" key={sel || p}>{brl(at ? at.v : per.profit)}</b>
        <span className="fin-s">{at ? `${at.n} ${at.n === 1 ? 'entrega' : 'entregas'}` : `${brl(per.revenue)} de ganhos, ${brl(per.spending)} de gastos`}</span>
        {goal > 0 && !at && <><div className="fin-m" role="img" aria-label={`${Math.round(pct * 100)}% da meta`}><i style={{ width: `${pct * 100}%` }} /></div><span className="fin-s">{pct >= 1 ? 'Meta batida!' : `Faltam ${brl(goal - per.profit)} para a meta de ${brl(goal)}`}</span></>}
        {dias.length > 0 && <div className={'fin-b ' + p + (dias.some(x => x.v) ? '' : ' nada')}>{dias.map((x, i) => <button key={x.d} disabled={x.n < 0} aria-pressed={sel === x.d} aria-label={`${shortDate(x.d)}: ${brl(x.v)}`} onClick={() => { vibra(5); setSel(sel === x.d ? null : x.d); }}><i style={{ height: `${x.n < 0 ? 3 : Math.max(5, x.v / mx * 100)}%`, animationDelay: `${i * (p === 'mes' ? 12 : 45)}ms` }} className={(x.d === today() ? 'hoje' : '') + (x.v < 0 ? ' neg' : '')} />{p === 'semana' && <span>{['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'][parseIso(x.d).getDay()]}</span>}</button>)}</div>}
      </section>
      {pagar.map(x => <button key={x.id} className="fin-c" onClick={() => document.getElementById('contas')?.scrollIntoView({ behavior: 'smooth' })}><span className="badge-ic"><Icon name="receipt" /></span><span className="grow"><b>{x.name}</b><span>{daysBetween(today(), x.due) === 0 ? 'Vence hoje' : 'Atrasada'} · {brl(x.amount)}</span></span><Icon name="right" size={18} /></button>)}
    </>
  );
}

export function Financeiro({ data, route }: { data: Data; route: ReturnType<typeof UR> }) {
  const [p, setP] = useState<P>('semana');
  const nova = useNovo();
  const [exp, setExp] = useState(false);
  const [bill, setBill] = useState<Bill | 'new' | null>(null);
  const [delExp, setDelExp] = useState<Expense | null>(null);
  useEffect(() => { if (route.sub === 'despesa') { setExp(true); } }, [route.sub]);
  useEffect(() => { if (route.sub === 'contas') setTimeout(() => document.getElementById('contas')?.scrollIntoView({ behavior: 'smooth' }), 200); }, [route.sub]);

  const [a, b] = p === 'dia' ? [today(), today()] : p === 'semana' ? weekRange() : monthRange();
  const per = period(a, b, data);
  const g = data.settings.goals;
  const goalProfit = p === 'dia' ? g.profitDay : p === 'semana' ? g.profitWeek : g.profitMonth;
  const goalDel = p === 'dia' ? g.delDay : p === 'semana' ? g.delWeek : g.delMonth;
  const ceiling = p === 'dia' ? g.spendWeek / Math.max(1, data.settings.daysPerWeek) : p === 'semana' ? g.spendWeek : g.spendMonth;
  const fc = goalForecast(per, goalProfit, 'profit', data);
  const exps = data.expenses.filter(e => e.date >= a && e.date <= b);
  const people = Object.entries(per.byPerson);
  const totalN = people.reduce((s, [, v]) => s + v.n, 0);
  const openBills = data.bills.filter(x => !x.paidAt);
  const paidBills = data.bills.filter(x => x.paidAt).slice(-5).reverse();
  const measured = (() => {
    const fuelExp = data.expenses.filter(e => e.cat === 'combustivel' && e.liters);
    const L = fuelExp.reduce((s, e) => s + (e.liters || 0), 0);
    const km = data.shifts.reduce((s, x) => s + (x.kmEnd && x.kmStart ? x.kmEnd - x.kmStart : 0), 0);
    return L > 20 && km > 100 ? km / L : null;
  })();

  return (
    <>
      <TopBar title="Financeiro" noBack right={<button className="btn lime sm" onClick={() => setExp(true)}><Icon name="plus" size={18} /> Despesa</button>} />
      <div className="page">
        <Seg value={p} onChange={setP} options={[['dia', 'Hoje'], ['semana', 'Semana'], ['mes', 'Mês']]} />
        <p className="small muted" style={{ marginTop: -6 }}>{a === b ? shortDate(a) : `${shortDate(a)} a ${shortDate(b)}`}</p>

        {nova ? <Resumo a={a} b={b} p={p} per={per} goal={goalProfit} data={data} pagar={openBills.filter(x => daysBetween(today(), x.due) <= 0)} /> : <div className="grid g4 collapse">
          <div className="tile plain"><span className="ic"><Icon name="box" /></span><span className="v">{per.delivered}</span><span className="l muted">Entregas</span></div>
          <div className="tile plain"><span className="ic" style={{ background: 'var(--good-50)', color: 'var(--good)' }}><Icon name="dollar" /></span><span className="v">{brl(per.revenue)}</span><span className="l muted">Ganhos</span></div>
          <div className="tile plain"><span className="ic" style={{ background: 'var(--bad-50)', color: 'var(--bad)' }}><Icon name="receipt" /></span><span className="v">{brl(per.spending)}</span><span className="l muted">Despesas</span></div>
          <div className="tile lime"><span className="ic"><Icon name="wallet" /></span><span className="v">{brl(per.profit)}</span><span className="l">Lucro líquido</span></div>
        </div>}

        <CartaoPagamento data={data} />
        <div className="two-col">
          <div className="col">
            <div className="card">
              <div className="row" style={{ gap: 16 }}>
                <FuelGauge pct={ceiling > 0 ? per.spending / ceiling : 0} value={brl(per.fuel)} />
                <div className="col grow" style={{ gap: 8 }}>
                  <div className="row"><Icon name="fuel" size={18} style={{ color: 'var(--brand)' }} /><div><b className="num">{num(per.km / kmPerL(data))} L</b><p className="tiny muted">gastos em {num(per.km, 0)} km {per.kmReal ? '(hodômetro)' : '(estimado)'}</p></div></div>
                  <div className="row"><Icon name="tag" size={18} style={{ color: 'var(--brand)' }} /><div><b className="num">{brl(data.settings.fuelPrice)}/L</b><p className="tiny muted">preço · {data.vehicle?.kmPerL} km/L{measured ? ` · medido ${num(measured)} km/L` : ''}</p></div></div>
                  {per.minutes > 0 && <div className="row"><Icon name="clock" size={18} style={{ color: 'var(--brand)' }} /><div><b className="num">{dur(per.minutes)}</b><p className="tiny muted">{brl(per.perHour)}/hora de lucro</p></div></div>}
                </div>
              </div>
            </div>

            <div className="card">
              <h3 style={{ marginBottom: 8 }}>Como chegamos ao lucro</h3>
              <div className="kv"><span>Ganhos das entregas</span><span style={{ color: 'var(--good)' }}>{brl(per.revenue)}</span></div>
              <div className="kv"><span>Combustível ({num(per.km, 0)} km)</span><span>− {brl(per.fuel)}</span></div>
              <div className="kv"><span>Reserva de manutenção ({brl(data.settings.maintPerKm)}/km)</span><span>− {brl(per.maintProvision)}</span></div>
              {per.maintOver > 0 && <div className="kv"><span>Manutenção acima da reserva</span><span>− {brl(per.maintOver)}</span></div>}
              {(['estacionamento', 'alimentacao', 'outros'] as ExpenseCat[]).filter(c => per.byCat[c]).map(c => <div key={c} className="kv"><span>{CATS[c].l}</span><span>− {brl(per.byCat[c])}</span></div>)}
              {per.losses > 0 && <div className="kv"><span>Perdas / multas</span><span style={{ color: 'var(--bad)' }}>− {brl(per.losses)}</span></div>}
              <div className="kv total"><span>Lucro líquido</span><span style={{ color: per.profit >= 0 ? 'var(--good)' : 'var(--bad)' }}>{brl(per.profit)}</span></div>
              {per.billsPaid > 0 && <><div className="kv"><span>Contas pagas no período</span><span>− {brl(per.billsPaid)}</span></div><div className="kv"><span><b>Sobra</b></span><span>{brl(per.leftover)}</span></div></>}
              {per.refuels > 0 && <p className="tiny muted" style={{ marginTop: 8 }}>Abastecimentos pagos: {brl(per.refuels)}{per.refuelLiters ? ` (${num(per.refuelLiters)} L)` : ''}. O lucro usa o combustível gasto nos km, não o que ficou no tanque.</p>}
              {per.maintSpent > 0 && <p className="tiny muted">Gasto em manutenção: {brl(per.maintSpent)} (sai primeiro da reserva).</p>}
            </div>

            <div className="card col">
              <h3>Metas {p === 'dia' ? 'do dia' : p === 'semana' ? 'da semana' : 'do mês'}</h3>
              <GoalRow label="Lucro" have={brl(per.profit)} target={brl(goalProfit)} pct={goalProfit ? per.profit / goalProfit : 0} />
              <GoalRow label="Entregas" have={String(per.delivered)} target={String(goalDel)} pct={goalDel ? per.delivered / goalDel : 0} />
              <GoalRow label="Teto de gastos" have={brl(per.spending)} target={brl(ceiling)} pct={ceiling ? per.spending / ceiling : 0} tone={per.spending > ceiling ? 'bad' : per.spending > ceiling * 0.85 ? 'warn' : 'purple'} />
              {p !== 'dia' && fc.missing > 0 && Number.isFinite(fc.delNeeded) && <p className="small">Para bater a meta faltam <b>{brl(fc.missing)}</b> ≈ <b>{fc.delNeeded} entregas</b> ({Math.ceil(fc.perDay)}/dia nos {num(fc.left, fc.left % 1 ? 1 : 0)} dias de trabalho restantes).</p>}
              {p !== 'dia' && fc.missing <= 0 && goalProfit > 0 && <p className="small" style={{ color: 'var(--good)' }}><b>Meta batida! 🎉</b></p>}
              <button className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={() => go('perfil/metas')}>Mudar metas</button>
            </div>
          </div>

          <div className="col">
            <div className="card">
              <div className="card-h"><h3>Divisão na equipe</h3><span className="chip gray">{data.settings.splitMode === 'metade' ? 'meio a meio' : 'por entregas'}</span></div>
              {people.length === 0 ? <p className="muted small">Ainda sem entregas feitas neste período.</p> : (
                <>
                  {people.map(([name, v]) => {
                    const share = data.settings.splitMode === 'metade' ? per.profit / Math.max(1, Math.max(2, people.length)) : per.profit * (v.n / Math.max(1, totalN));
                    return (
                      <div key={name} className="kv"><span><b>{name}</b> · {v.n} {v.n === 1 ? 'entrega' : 'entregas'}</span><span>{brl(share)}</span></div>
                    );
                  })}
                  <p className="tiny muted" style={{ marginTop: 6 }}>Lucro dividido {data.settings.splitMode === 'metade' ? 'em partes iguais' : 'pelo número de entregas de cada uma'}. Mude em Perfil → Ganhos.</p>
                </>
              )}
            </div>

            <div className="card pad0">
              <div className="card-h" style={{ padding: '14px 16px 0' }}><h3>Despesas lançadas</h3><button className="btn ghost sm" onClick={() => setExp(true)}><Icon name="plus" size={16} /> Lançar</button></div>
              {exps.length === 0 ? <p className="muted small" style={{ padding: '4px 16px 16px' }}>Nenhuma despesa neste período. Lance abastecimentos, estacionamento, lanche…</p> : (
                <div className="list">
                  {exps.map(e => (
                    <div key={e.id} className="li">
                      <span className="badge-ic"><Icon name={CATS[e.cat]?.i || 'more'} size={18} /></span>
                      <span className="col grow" style={{ gap: 0 }}><span className="t">{e.note || CATS[e.cat]?.l}</span><span className="s">{shortDate(e.date)} · {CATS[e.cat]?.l}{e.liters ? ` · ${num(e.liters)} L` : ''}{e.by ? ` · ${e.by}` : ''}</span></span>
                      <b className="num r">{brl(e.amount)}</b>
                      <button className="iconbtn ghost" style={{ width: 34, height: 34 }} aria-label="Apagar despesa" onClick={() => setDelExp(e)}><Icon name="trash" size={16} /></button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="card pad0" id="contas">
              <div className="card-h" style={{ padding: '14px 16px 0' }}><h3>Contas a pagar</h3><button className="btn ghost sm" onClick={() => setBill('new')}><Icon name="plus" size={16} /> Conta</button></div>
              {openBills.length === 0 ? <p className="muted small" style={{ padding: '4px 16px 16px' }}>Sem contas pendentes. Registre parcelas do carro, seguro, internet do celular…</p> : (
                <div className="list">
                  {openBills.map(x => {
                    const dd = daysBetween(today(), x.due);
                    return (
                      <div key={x.id} className="li">
                        <span className="badge-ic" style={dd < 0 ? { background: 'var(--bad-50)', color: 'var(--bad)' } : dd <= 3 ? { background: 'var(--warn-50)', color: 'var(--warn)' } : undefined}><Icon name="receipt" size={18} /></span>
                        <button className="col grow" style={{ gap: 0, background: 'none', border: 0, textAlign: 'left', padding: 0, minWidth: 0 }} onClick={() => setBill(x)}>
                          <span className="t">{x.name}</span>
                          <span className="s">{dd < 0 ? dd === -1 ? 'venceu ontem' : `venceu há ${-dd} dias` : dd === 0 ? 'vence hoje' : `vence ${shortDate(x.due)} (em ${dd} dias)`}{x.monthly ? ' · mensal' : ''}</span>
                        </button>
                        <b className="num">{brl(x.amount)}</b>
                        <button className="btn lime sm" onClick={() => payBill(x)}>Pagar</button>
                      </div>
                    );
                  })}
                </div>
              )}
              {paidBills.length > 0 && <details style={{ padding: '0 16px 12px' }}><summary className="small muted" style={{ cursor: 'pointer' }}>Pagas recentemente</summary>{paidBills.map(x => <div key={x.id} className="kv"><span>{x.name} · {shortDate(x.paidAt!.slice(0, 10))}</span><span>{brl(x.amount)}</span></div>)}</details>}
            </div>

            <button className="btn purple lg block" onClick={() => go('relatorio')}><Icon name="file" /> Relatório do mês (MEI / IR)</button>
            <button className="btn soft block" onClick={() => go('historico')}><Icon name="chart" /> Histórico de entregas</button>
          </div>
        </div>
      </div>
      <ExpenseSheet open={exp} onClose={() => { setExp(false); if (route.sub === 'despesa') history.replaceState(null, '', '#financeiro'); }} data={data} />
      <Conferir data={data} open={route.sub === 'pagamento'} valor={Number(route.id) > 0 ? Number(route.id) : undefined} onClose={() => go('financeiro')} />
      <BillSheet bill={bill} onClose={() => setBill(null)} />
      <Confirm open={!!delExp} onClose={() => setDelExp(null)} title="Apagar despesa?" text={delExp ? `${CATS[delExp.cat].l} de ${brl(delExp.amount)}` : ''} ok="Apagar" danger onOk={async () => { if (delExp) { await remove(delExp.id); toast('Despesa apagada'); } }} />
    </>
  );
}

async function payBill(x: Bill) {
  await patch<Bill>(x.id, { paidAt: new Date().toISOString() });
  if (x.monthly) {
    const d = parseIso(x.due); const n = new Date(d.getFullYear(), d.getMonth() + 1, Math.min(d.getDate(), 28));
    await save<Bill>({ kind: 'bill', name: x.name, amount: x.amount, due: iso(n), monthly: true } as any);
  }
  toast('Conta paga ✔' + (x.monthly ? ' · a próxima já está agendada' : ''));
}

function GoalRow({ label, have, target, pct, tone }: { label: string; have: string; target: string; pct: number; tone?: 'purple' | 'warn' | 'bad' }) {
  return (
    <div className="col" style={{ gap: 4 }}>
      <div className="row between small"><span><b>{label}</b></span><span className="num">{have} <span className="muted">/ {target}</span></span></div>
      <Bar pct={pct} tone={tone} />
    </div>
  );
}

function FuelGauge({ pct, value }: { pct: number; value: string }) {
  const p = Math.max(0, Math.min(1, pct));
  const r = 54, c = Math.PI * r;
  const color = pct > 1 ? 'var(--bad)' : pct > 0.85 ? '#f59e0b' : 'var(--lime-600)';
  return (
    <div style={{ position: 'relative', width: 140, height: 92, flex: 'none' }} title="Gasto em relação ao teto">
      <svg width="140" height="92" viewBox="0 0 140 92">
        <path d="M16 80 A54 54 0 0 1 124 80" fill="none" stroke="var(--brand-50)" strokeWidth="14" strokeLinecap="round" />
        <path d="M16 80 A54 54 0 0 1 124 80" fill="none" stroke={color} strokeWidth="14" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - p)} style={{ transition: 'stroke-dashoffset .7s' }} />
      </svg>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 34, textAlign: 'center' }}>
        <b className="num" style={{ fontFamily: 'var(--display)', fontSize: '1.05rem' }}>{value}</b>
        <div className="tiny muted">Combustível</div>
      </div>
    </div>
  );
}

export function ExpenseSheet({ open, onClose, data, preset }: { open: boolean; onClose: () => void; data: Data; preset?: Partial<Expense> }) {
  const [cat, setCat] = useState<ExpenseCat>('combustivel');
  const [amount, setAmount] = useState<number | undefined>();
  const [liters, setLiters] = useState<number | undefined>();
  const [note, setNote] = useState('');
  const [date, setDate] = useState(today());
  useEffect(() => { if (open) { setCat((preset?.cat as ExpenseCat) || 'combustivel'); setAmount(preset?.amount); setLiters(undefined); setNote(preset?.note || ''); setDate(today()); } }, [open]);
  const ok = async () => {
    if (!amount || amount <= 0) return toast('Escreva o valor.', 'err');
    await save<Expense>({ kind: 'expense', cat, amount, liters: cat === 'combustivel' ? liters : undefined, note: note.trim(), date, by: getSession()?.name || '' } as any);
    if (cat === 'combustivel' && liters && liters > 0) {
      const price = amount / liters;
      if (Math.abs(price - data.settings.fuelPrice) > 0.05) {
        toast(`Preço pago: ${brl(price)}/L`, 'info', { label: 'Usar este preço', run: () => patch(data.settings.id, { fuelPrice: Math.round(price * 100) / 100 } as any) });
      }
    }
    toast('Despesa lançada');
    onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title="Lançar despesa">
      <div className="col">
        <div className="grid g3">
          {(Object.keys(CATS) as ExpenseCat[]).map(k => (
            <button key={k} className={'btn ' + (cat === k ? 'purple' : 'line')} style={{ flexDirection: 'column', gap: 2, minHeight: 66, padding: 6, fontSize: '.78rem' }} onClick={() => setCat(k)}>
              <Icon name={CATS[k].i} size={20} />{CATS[k].l}
            </button>
          ))}
        </div>
        <div className="form-grid">
          <Field className={cat === 'combustivel' ? 's3' : ''} label="Valor"><NumInput value={amount} onChange={setAmount} prefix="R$" autoFocus /></Field>
          {cat === 'combustivel' && <Field className="s3" label="Litros"><NumInput value={liters} onChange={setLiters} suffix="L" /></Field>}
          <Field className="s3" label="Data"><input className="input" type="date" value={date} max={addDays(today(), 1)} onChange={e => setDate(e.target.value)} /></Field>
          <Field className="s3" label="Descrição"><input className="input" value={note} onChange={e => setNote(e.target.value)} placeholder={cat === 'combustivel' ? 'Posto…' : cat === 'manutencao' ? 'Troca de óleo…' : ''} /></Field>
        </div>
        {cat === 'manutencao' && <p className="hint">Gastos de manutenção saem primeiro da reserva por km; só o excedente reduz o lucro.</p>}
        <button className="btn lime lg block" onClick={ok}>Salvar despesa</button>
      </div>
    </Sheet>
  );
}

function BillSheet({ bill, onClose }: { bill: Bill | 'new' | null; onClose: () => void }) {
  const [name, setName] = useState(''); const [amount, setAmount] = useState<number | undefined>(); const [due, setDue] = useState(today()); const [monthly, setMonthly] = useState(true);
  const [del, setDel] = useState(false);
  useEffect(() => {
    if (bill && bill !== 'new') { setName(bill.name); setAmount(bill.amount); setDue(bill.due); setMonthly(bill.monthly); }
    else if (bill === 'new') { setName(''); setAmount(undefined); setDue(addDays(today(), 7)); setMonthly(true); }
  }, [bill]);
  const ok = async () => {
    if (!name.trim() || !amount) return toast('Preencha nome e valor.', 'err');
    await save<Bill>({ ...(bill !== 'new' && bill ? bill : {}), kind: 'bill', name: name.trim(), amount, due, monthly } as any);
    toast('Conta salva'); onClose();
  };
  return (
    <Sheet open={!!bill} onClose={onClose} title={bill === 'new' ? 'Nova conta a pagar' : 'Editar conta'}>
      <div className="col">
        <Field label="Nome"><input className="input" value={name} onChange={e => setName(e.target.value)} placeholder="Parcela do carro, seguro, plano do celular…" /></Field>
        <div className="form-grid">
          <Field className="s3" label="Valor"><NumInput value={amount} onChange={setAmount} prefix="R$" /></Field>
          <Field className="s3" label="Vencimento"><input className="input" type="date" value={due} onChange={e => setDue(e.target.value)} /></Field>
        </div>
        <label className="row between"><span>Repete todo mês</span><Toggle checked={monthly} onChange={setMonthly} /></label>
        <button className="btn lime lg block" onClick={ok}>Salvar</button>
        {bill !== 'new' && bill && <button className="btn danger" onClick={() => setDel(true)}>Apagar conta</button>}
      </div>
      <Confirm open={del} onClose={() => setDel(false)} title="Apagar esta conta?" text="Ela sai da lista das duas." ok="Apagar" danger onOk={async () => { if (bill && bill !== 'new') await remove(bill.id); onClose(); }} />
    </Sheet>
  );
}
