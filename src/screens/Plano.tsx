import { useEffect, useMemo, useState } from 'react';
import { Icon } from '../components/Icon';
import { Field, NumInput, Seg, TopBar } from '../components/ui';
import { type Data, type useRoute as UR, go, toast } from '../lib/store';
import { save, type Plan } from '../lib/db';
import { brl, dayLabel, dur, num, today, tomorrow, addDays } from '../lib/format';
import { advisorBase, evalN, maxFit, remindersFor, verdict } from '../lib/calc';
import { planRoutes } from '../lib/geo';
import { askNotif, notifPermission } from '../lib/notify';

export function Plano({ data }: { data: Data; route: ReturnType<typeof UR> }) {
  const [tab, setTab] = useState<'plano' | 'vale'>('plano');
  return (
    <>
      <TopBar title="Plano do dia" noBack />
      <div className="page" style={{ maxWidth: 980 }}>
        <Seg value={tab} onChange={setTab} options={[['plano', 'Planejar o dia'], ['vale', 'Vale a pena?']]} />
        {tab === 'plano' ? <Planner data={data} /> : <Advisor data={data} />}
      </div>
    </>
  );
}

function Planner({ data }: { data: Data }) {
  const s = data.settings;
  const [date, setDate] = useState(tomorrow());
  const existing = data.plans.find(p => p.date === date);
  const dels = data.deliveries.filter(d => d.date === date && d.status === 'pendente');
  const [count, setCount] = useState<number | undefined>(existing?.count ?? (dels.length || undefined));
  const [start, setStart] = useState(existing?.startTime || '08:00');
  const [route, setRoute] = useState<{ km: number; min: number; trips: number; first?: string; last?: string; source: string } | null>(null);
  const [perm, setPerm] = useState(notifPermission());

  useEffect(() => { setCount(existing?.count ?? (dels.length || undefined)); setStart(existing?.startTime || '08:00'); setRoute(null); }, [date]);

  // com entregas reais e localizadas, calcula a rota de verdade
  useEffect(() => {
    const loc = dels.filter(d => d.lat != null);
    if (loc.length < 2) { setRoute(null); return; }
    let alive = true;
    planRoutes(loc.map(d => ({ id: d.id, lat: d.lat!, lng: d.lng!, packages: d.packages || 1 })), { base: s.base, returnToBase: s.endAtBase, capacity: s.tripCapacity, detour: s.detour, speedKmh: s.speedKmh, stopMin: s.stopMin })
      .then(p => {
        if (!alive) return;
        const firstId = p.trips[0]?.stops[0]; const lastT = p.trips[p.trips.length - 1]; const lastId = lastT?.stops[lastT.stops.length - 1];
        const f = loc.find(d => d.id === firstId), l = loc.find(d => d.id === lastId);
        setRoute({ km: p.km, min: p.min, trips: p.trips.length, first: f ? [f.district, f.street].filter(Boolean).join(' · ') : undefined, last: l ? [l.district, l.street].filter(Boolean).join(' · ') : undefined, source: p.source });
      }).catch(() => {});
    return () => { alive = false; };
  }, [date, dels.map(d => d.id + d.lat).join()]);

  const n = count || 0;
  const e = evalN(n, data);
  const km = route?.km ?? e.km, min = route?.min ?? e.minutes;
  const trips = route?.trips ?? Math.max(1, Math.ceil(n / s.tripCapacity));
  const fuel = (km / (data.vehicle?.kmPerL || 12)) * s.fuelPrice;
  const maint = km * s.maintPerKm;
  const rev = n * advisorBase(data).avgPay;
  const [h, m] = start.split(':').map(Number);
  const endAt = new Date(); endAt.setHours(h, m + Math.round(min), 0, 0);
  const rems = n ? remindersFor(date, start, min, trips) : [];
  const v = verdict({ ...e, km, minutes: min, fuel, maint, revenue: rev, profit: rev - fuel - maint, perHour: min ? (rev - fuel - maint) / (min / 60) : 0 }, data);

  const savePlan = async () => {
    if (!n) return toast('Escreva quantas entregas vão pegar.', 'err');
    await save<Plan>({ ...(existing || {}), kind: 'plan', date, count: n, startTime: start, notes: '', minutes: Math.round(min), trips } as any);
    if (perm === 'default') setPerm(await askNotif() as any);
    toast(`Plano de ${dayLabel(date).toLowerCase()} guardado. Lembretes ativos.`);
  };

  return (
    <div className="two-col">
      <div className="col">
        <div className="card col">
          <div className="row wrap">
            {[today(), tomorrow(), addDays(today(), 2)].map(d => <button key={d} className={'chip ' + (d === date ? 'lime' : 'gray')} style={{ padding: '10px 14px', border: 0 }} onClick={() => setDate(d)}>{dayLabel(d)}</button>)}
            <input type="date" className="chip gray" style={{ padding: '8px 10px' }} value={date} onChange={e => e.target.value && setDate(e.target.value)} aria-label="Outro dia" />
          </div>
          <div className="form-grid">
            <Field className="s3" label="Quantas entregas vão pegar?" hint={dels.length ? `${dels.length} já cadastradas para este dia` : 'Só o número já chega para planejar'}>
              <NumInput value={count} onChange={setCount} decimals={0} suffix="entregas" />
            </Field>
            <Field className="s3" label="Hora de saída"><input className="input" type="time" value={start} onChange={e => setStart(e.target.value)} /></Field>
          </div>
        </div>
        {n > 0 && (
          <div className="card">
            <div className="grid g4 collapse">
              <div className="stat"><b>{dur(min)}</b><span>Tempo total</span></div>
              <div className="stat"><b>{num(km, 0)} km</b><span>Distância</span></div>
              <div className="stat"><b>{brl(fuel)}</b><span>Combustível</span></div>
              <div className="stat"><b style={{ color: 'var(--good)' }}>{brl(rev - fuel - maint)}</b><span>Lucro previsto</span></div>
            </div>
            <div className="divider" style={{ margin: '12px 0' }} />
            <div className="col" style={{ gap: 8 }}>
              <div className="row"><span className="badge-ic"><Icon name="play" size={18} /></span><div><b>Saída às {start}</b><p className="small muted">{route?.first ? `Comecem por ${route.first}` : s.base ? `Da base (${s.base.label}) para a entrega mais perto; o app ordena tudo quando cadastrarem as moradas.` : 'Comecem pela entrega mais afastada e venham voltando em direção a casa.'}</p></div></div>
              {trips > 1 && <div className="row"><span className="badge-ic"><Icon name="refresh" size={18} /></span><div><b>{trips} viagens</b><p className="small muted">O carro leva {s.tripCapacity} pacotes. Voltem à base entre viagens; a primeira cobre o lado mais longe.</p></div></div>}
              <div className="row"><span className="badge-ic"><Icon name="flag" size={18} /></span><div><b>Fim por volta das {endAt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</b><p className="small muted">{route?.last ? `Última entrega em ${route.last}${s.endAtBase && s.base ? ', depois volta à base' : ''}.` : s.endAtBase ? 'Terminam de volta à base.' : 'Terminam na última entrega.'}{route ? (route.source === 'osrm' ? ' (rota pelas ruas)' : ' (estimativa)') : ' (estimado pelo histórico)'}</p></div></div>
            </div>
            <div className={'callout ' + (v.tone === 'good' ? 'good' : v.tone === 'warn' ? 'warn' : 'bad')} style={{ marginTop: 12 }}><Icon name={v.tone === 'good' ? 'checkCircle' : 'alert'} /><p><b>{v.title}.</b> {v.text}</p></div>
            <div className="row" style={{ marginTop: 12 }}>
              <button className="btn lime grow lg" onClick={savePlan}><Icon name="bell" size={18} /> Guardar plano e lembretes</button>
            </div>
            {dels.length > 1 && <button className="btn soft block" style={{ marginTop: 8 }} onClick={() => go('rotas')}><Icon name="route" size={18} /> Ver a rota no mapa</button>}
          </div>
        )}
      </div>
      <div className="col">
        <div className="card">
          <div className="card-h"><h3>Lembretes</h3>{perm === 'granted' ? <span className="chip good">Notificações ativas</span> : perm === 'unsupported' ? <span className="chip gray">Só no app</span> : <button className="btn soft sm" onClick={async () => setPerm(await askNotif() as any)}>Ativar notificações</button>}</div>
          {rems.length === 0 ? <p className="small muted">Escreva o número de entregas para ver os lembretes do dia.</p> : (
            <div className="list">
              {rems.map(r => (
                <div key={r.key} className="li" style={{ padding: '10px 0' }}>
                  <span className="badge-ic"><Icon name="bell" size={18} /></span>
                  <span className="col grow" style={{ gap: 0 }}><span className="t">{r.title}</span><span className="s">{r.body}</span></span>
                  <b className="num small r">{r.at.toLocaleString('pt-BR', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}</b>
                </div>
              ))}
            </div>
          )}
          <p className="tiny muted" style={{ marginTop: 8 }}>Os lembretes tocam com o app aberto ou instalado. No iPhone, instale o app no ecrã principal para receber notificações.</p>
        </div>
        {data.plans.filter(p => p.date >= today()).length > 0 && (
          <div className="card pad0">
            <div className="list">
              {data.plans.filter(p => p.date >= today()).sort((a, b) => a.date.localeCompare(b.date)).map(p => (
                <button key={p.id} className="li" onClick={() => setDate(p.date)}><span className="badge-ic"><Icon name="calendar" size={18} /></span><span className="t grow">{dayLabel(p.date)}</span><span className="s">{p.count} entregas · {p.startTime}</span></button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Advisor({ data }: { data: Data }) {
  const base = advisorBase(data);
  const lastDays = useMemo(() => {
    const m = new Map<string, number>();
    data.deliveries.filter(d => d.status === 'entregue').forEach(d => m.set(d.date, (m.get(d.date) || 0) + 1));
    return [...m.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [data.deliveries]);
  const lastN = lastDays[0]?.[1];
  const [n, setN] = useState<number | undefined>(lastN ? lastN + 10 : 60);
  const [ref, setRef] = useState<number | undefined>(lastN || 50);
  const N = n || 0, R = ref || 0;
  const e = evalN(N, data, base), r = evalN(R, data, base);
  const v = verdict(e, data);
  const days = data.settings.daysPerWeek;
  const fit2 = maxFit(120, data), fit4 = maxFit(240, data), fitDay = maxFit(data.settings.hoursPerDay * 60, data);
  const scen = [N - 20, N - 10, N, N + 10, N + 20].filter(x => x > 0);

  return (
    <div className="two-col">
      <div className="col">
        <div className="card col">
          <p className="muted">Ex.: “Hoje fizemos 60. Amanhã dá para pegar 70?” Compare e veja se compensa.</p>
          <div className="form-grid">
            <Field className="s3" label="Hoje / costume"><NumInput value={ref} onChange={setRef} decimals={0} suffix="entregas" /></Field>
            <Field className="s3" label="Querem pegar"><NumInput value={n} onChange={setN} decimals={0} suffix="entregas" /></Field>
          </div>
          <p className="tiny muted">{base.learned ? `Calculado com o vosso histórico: ${num(base.kmPerDel, 2)} km e ${base.minPerDel ? num(base.minPerDel, 1) + ' min' : '—'} por entrega.` : 'Ainda com médias iniciais (1,6 km por entrega). Fica mais certeiro depois de alguns dias com km inicial e final registados.'}</p>
        </div>
        {N > 0 && (
          <>
            <div className={'callout ' + (v.tone === 'good' ? 'good' : v.tone === 'warn' ? 'warn' : 'bad')}><Icon name={v.tone === 'good' ? 'checkCircle' : 'alert'} /><p><b>{N} entregas: {v.title}.</b> {v.text}</p></div>
            <div className="card">
              <h3 style={{ marginBottom: 8 }}>{R} vs {N} entregas por dia</h3>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '.9rem' }} className="num">
                <thead><tr className="small muted"><th style={{ textAlign: 'left', padding: '6px 0' }}></th><th style={{ textAlign: 'right' }}>{R}</th><th style={{ textAlign: 'right' }}>{N}</th><th style={{ textAlign: 'right' }}>Diferença</th></tr></thead>
                <tbody>
                  {([
                    ['Tempo', dur(r.minutes), dur(e.minutes), (e.minutes - r.minutes >= 0 ? '+' : '') + dur(Math.abs(e.minutes - r.minutes))],
                    ['Distância', num(r.km, 0) + ' km', num(e.km, 0) + ' km', '+' + num(e.km - r.km, 0) + ' km'],
                    ['Combustível', brl(r.fuel), brl(e.fuel), '+' + brl(e.fuel - r.fuel)],
                    ['Manutenção', brl(r.maint), brl(e.maint), '+' + brl(e.maint - r.maint)],
                    ['Ganho', brl(r.revenue), brl(e.revenue), '+' + brl(e.revenue - r.revenue)],
                    ['Lucro', brl(r.profit), brl(e.profit), (e.profit - r.profit >= 0 ? '+' : '') + brl(e.profit - r.profit)],
                    ['Lucro por hora', brl(r.perHour), brl(e.perHour), ''],
                  ] as string[][]).map(row => (
                    <tr key={row[0]} style={{ borderTop: '1px dashed var(--line)' }}>
                      <td style={{ padding: '7px 0' }}>{row[0]}</td><td style={{ textAlign: 'right' }}>{row[1]}</td><td style={{ textAlign: 'right', fontWeight: 700 }}>{row[2]}</td><td style={{ textAlign: 'right', color: row[0] === 'Lucro' ? (e.profit >= r.profit ? 'var(--good)' : 'var(--bad)') : 'var(--muted)' }}>{row[3]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
      <div className="col">
        {N > 0 && (
          <div className="card">
            <h3 style={{ marginBottom: 8 }}>Se fizerem {N} por dia</h3>
            <div className="grid g3">
              <div className="stat"><b style={{ color: 'var(--good)' }}>{brl(e.profit)}</b><span>Lucro/dia</span></div>
              <div className="stat"><b style={{ color: 'var(--good)' }}>{brl(e.profit * days)}</b><span>Semana ({days} dias)</span></div>
              <div className="stat"><b style={{ color: 'var(--good)' }}>{brl(e.profit * days * 4.33)}</b><span>Mês</span></div>
              <div className="stat"><b>{brl(e.fuel * days * 4.33)}</b><span>Combustível/mês</span></div>
              <div className="stat"><b>{num(e.liters * days * 4.33, 0)} L</b><span>Litros/mês</span></div>
              <div className="stat"><b>{num(e.km * days * 4.33, 0)} km</b><span>Rodagem/mês</span></div>
            </div>
          </div>
        )}
        <div className="card">
          <h3 style={{ marginBottom: 8 }}>Quantas cabem no tempo?</h3>
          <div className="grid g3">
            <div className="tile plain"><span className="v">{fit2}</span><span className="l muted">em 2 horas</span></div>
            <div className="tile plain"><span className="v">{fit4}</span><span className="l muted">em 4 horas</span></div>
            <div className="tile plain"><span className="v">{fitDay}</span><span className="l muted">em {data.settings.hoursPerDay}h (dia)</span></div>
          </div>
          <p className="tiny muted" style={{ marginTop: 8 }}>Para as duas juntas em carros separados, dobre. No mesmo carro, uma conduz e a outra entrega: costuma poupar ~30% do tempo de paragem.</p>
        </div>
        {N > 0 && (
          <div className="card pad0">
            <div className="list">
              {scen.map(x => { const ev = evalN(x, data, base), vv = verdict(ev, data); return (
                <button key={x} className="li" onClick={() => setN(x)}>
                  <span className={'seqn ' + (vv.tone === 'good' ? 'done' : vv.tone === 'bad' ? 'fail' : '')} style={vv.tone === 'warn' ? { background: '#f59e0b' } : undefined}>{x}</span>
                  <span className="col grow" style={{ gap: 0 }}><span className="t">{vv.title}</span><span className="s">{dur(ev.minutes)} · {num(ev.km, 0)} km</span></span>
                  <b className="num r" style={{ color: ev.profit > 0 ? 'var(--good)' : 'var(--bad)' }}>{brl(ev.profit)}</b>
                </button>
              ); })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
