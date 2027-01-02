import { BotTopo } from '../novo/BotTopo';
import { playNoel } from '../components/Noel';
import { BotStage } from '../components/BotStage';
import { FestaGarland, FestaScene } from '../components/Festa';
import { useSeason } from '../lib/season';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import { Bar, Empty, Field, NumInput, Ring, Sheet, avatarFor } from '../components/ui';
import { type Data, type useRoute as UR, go, toast, useOnline } from '../lib/store';
import { save, patch, getSession, type Shift } from '../lib/db';
import { num, brl, dur, greeting, today, addDays, hhmm, weekday, daysBetween, dayLabel, shortDate } from '../lib/format';
import { nextHoliday, payRate } from '../lib/pay';
import { goalForecast, hasHistory, payFor, periodMonth, periodToday, periodWeek, shiftMinutes, unitsOf } from '../lib/calc';
import { cloudReady, startUpgrade, syncNow, type SyncState } from '../lib/sync';
import { syncLabel } from '../App';
import { navLinks, normStreet } from '../lib/geo';
import { memoriaDoDia, type MRow } from '../lib/memoria';
import { aConferir } from '../lib/conferir';
import { autoPlan, nextPayment } from '../lib/forecast';
import { useGarageVisual } from '../components/DailyGoalBar';
import { RuaCard } from '../components/Rua';
import { HeroInfo } from '../components/HeroInfo';
import { FechoDia, diaFechado, resumoHoje } from '../components/FechoDia';
import { onRoute } from '../lib/version';
import { FecharDias } from '../components/FecharDias';
import { PermsCard } from '../components/PermsCard';
import { useNovo, calma } from '../novo/novo';

export function Home({ data, sync, route }: { data: Data; route: ReturnType<typeof UR>; sync?: SyncState }) {
  const me = getSession()!, garage = useGarageVisual();
  const online = useOnline();
  const t = today();
  const todays = data.deliveries.filter(d => d.date === t);
  const done = todays.filter(d => d.status === 'entregue');
  const pending = todays.filter(d => d.status === 'pendente').sort((a, b) => (a.seq ?? 999) - (b.seq ?? 999));
  const expected = todays.filter(d => d.status !== 'falhou').reduce((a, d) => a + payFor(d, data), 0);
  const p = periodToday(data), w = periodWeek(data), m = periodMonth(data);
  const gw = goalForecast(w, data.settings.goals.profitWeek, 'profit', data);
  const gm = goalForecast(m, data.settings.goals.profitMonth, 'profit', data);
  const shift = data.shifts.find(s => s.date === t && s.by === me.name);
  const pay = useMemo(() => nextPayment(data), [data]);
  const plan = useMemo(() => autoPlan(data), [data]);
  const [tudo, setTudo] = useState(false);
  const [shiftOpen, setShiftOpen] = useState<null | 'start' | 'end'>(null);
  const next = pending[0];
  const nh = nextHoliday(t);
  const special = [[t, 'Hoje'], [addDays(t, 1), 'Amanhã']].map(([d, day]) => ({ ...payRate(d, undefined, data), day })).find(r => r.x !== 1);
  // pacotes (vários no mesmo endereço contam todos)
  const nAll = unitsOf(todays), nDone = unitsOf(done), nLeft = unitsOf(pending);
  const memoria = useMemo(() => memoriaDoDia(pending as MRow[], data.deliveries as MRow[], normStreet), [pending.map(d => d.id).join()]);

  const alerts = useMemo(() => {
    const out: { tone: 'warn' | 'bad' | 'info'; icon: string; text: string; go: string }[] = [];
    const soon = data.bills.filter(b => !b.paidAt && daysBetween(t, b.due) <= 3);
    if (soon.length) out.push({ tone: soon.some(b => b.due < t) ? 'bad' : 'warn', icon: 'receipt', text: `${(n => n === soon.length ? (n === 1 ? 'Conta atrasada' : `${n} contas atrasadas`) : n ? `${soon.length} contas (${n} atrasada${n > 1 ? 's' : ''})` : soon.length === 1 ? 'Conta a vencer' : `${soon.length} contas a vencer`)(soon.filter(b => b.due < t).length)}: ${soon.slice(0, 2).map(b => b.name).join(', ')}`, go: 'financeiro/contas' });
    const pg = aConferir(data, t); if (pg) out.push({ tone: 'info', icon: 'wallet', text: `O pagamento veio certo? Pelo app são ${brl(pg.valor)}`, go: 'financeiro/pagamento' });
    const ret = data.deliveries.filter(d => d.returnState === 'devolver').length;
    if (ret) out.push({ tone: 'warn', icon: 'undo', text: `${ret} ${ret === 1 ? 'pacote' : 'pacotes'} para devolver à base`, go: 'entregas/devolucoes' });
    const dmg = data.damages.filter(d => d.status === 'aberto');
    if (dmg.length) out.push({ tone: 'warn', icon: 'wrench', text: dmg.length === 1 ? '1 problema no carro para resolver' : `${dmg.length} problemas no carro para resolver`, go: 'carro/danos' });
    const v = data.vehicle;
    const lastKm = Math.max(v?.odometer || 0, ...data.shifts.map(s => s.kmEnd || s.kmStart || 0));
    if (v?.nextServiceKm && lastKm && v.nextServiceKm - lastKm < 500) out.push({ tone: v.nextServiceKm <= lastKm ? 'bad' : 'warn', icon: 'gauge', text: `Revisão${v.nextServiceNote ? ` (${v.nextServiceNote})` : ''} aos ${v.nextServiceKm.toLocaleString('pt-BR')} km`, go: 'carro/danos' });
    if (todays.length && !data.checklists.some(c => c.date === t)) out.push({ tone: 'info', icon: 'checkCircle', text: 'Checklist do carro de hoje ainda não feito', go: 'carro/checklist' });
    if (w.spending > data.settings.goals.spendWeek && data.settings.goals.spendWeek > 0) out.push({ tone: 'bad', icon: 'alert', text: `Gastos da semana passaram o teto (${brl(w.spending)} de ${brl(data.settings.goals.spendWeek)})`, go: 'financeiro' });
    return out;
  }, [data, t]);

  const festa = useSeason(), nova = useNovo();
  const shiftState = !shift?.startAt ? 'none' : shift.endAt ? 'ended' : shift.pauses?.some(x => !x.to) ? 'paused' : 'active';
  const [, force] = useState(0);
  useEffect(() => { if (shiftState === 'active') { const i = setInterval(() => force(x => x + 1), 30000); return () => clearInterval(i); } }, [shiftState]);

  const jornada = (
        <div className="card">
          <div className="row">
            <span className="badge-ic"><Icon name="clock" /></span>
            <div className="grow">
              <h3>Jornada de {me.name}</h3>
              <p className="small muted">
                {shiftState === 'none' && 'Anote o km do painel ao sair: o combustível fica certinho.'}
                {shiftState === 'active' && `Desde ${hhmm(shift!.startAt)} · km inicial ${shift!.kmStart?.toLocaleString('pt-BR') ?? '—'}`}
                {shiftState === 'paused' && 'Em pausa'}
                {shiftState === 'ended' && `${hhmm(shift!.startAt)}–${hhmm(shift!.endAt)} · ${dur(shiftMinutes(shift!))} · ${shift!.kmEnd && shift!.kmStart ? (shift!.kmEnd - shift!.kmStart) + ' km' : 'sem km'}`}
              </p>
            </div>
          </div>
          <div className="row" style={{ marginTop: 12 }}>
            {shiftState === 'none' && <button className="btn lime grow" onClick={() => setShiftOpen('start')}><Icon name="play" size={18} /> Começar o dia</button>}
            {shiftState === 'active' && <>
              <button className="btn line" onClick={async () => { await patch<Shift>(shift!.id, { pauses: [...(shift!.pauses || []), { from: new Date().toISOString() }] }); toast('Pausa iniciada. Bom descanso!'); }}>Pausar</button>
              <button className="btn purple grow" onClick={() => go('inicio/fechar')}><Icon name="flag" size={18} /> Terminar o dia</button>
            </>}
            {shiftState === 'paused' && <button className="btn lime grow" onClick={async () => { await patch<Shift>(shift!.id, { pauses: (shift!.pauses || []).map(x => x.to ? x : { ...x, to: new Date().toISOString() }) }); toast('De volta à estrada!'); }}><Icon name="play" size={18} /> Retomar</button>}
            {shiftState === 'ended' && <button className="btn soft grow" onClick={() => setShiftOpen('end')}><Icon name="edit" size={18} /> Corrigir km/hora</button>}
          </div>
        </div>
  );
  const hojeR = resumoHoje(data), pedeFecho = !diaFechado() && !onRoute() && hojeR.feitas.length + hojeR.nao.length > 0 && (!hojeR.falta.length || new Date().getHours() >= 18);
  const cartaoFecho = pedeFecho ? <button className="card fdia rise" style={{ width: '100%', cursor: 'pointer', font: 'inherit', color: 'inherit' }} onClick={() => go('inicio/fechar')}><span className="badge-ic"><Icon name="flag" /></span><span className="fdia-t"><b>Fechar o dia</b><span>{hojeR.falta.length ? `${hojeR.falta.length} sem marcar. Veja o resumo e acerte.` : 'Tudo marcado. Veja quanto sobrou.'}</span></span><Icon name="right" size={18} /></button> : null;
  const fecha = <><FechoDia data={data} open={route.sub === 'fechar'} jornada={shiftState === 'active' || shiftState === 'paused'} onClose={() => go('inicio')} onKm={() => setShiftOpen('end')} /><ShiftSheet open={!!shiftOpen} mode={shiftOpen || 'start'} shift={shift} data={data} onClose={() => setShiftOpen(null)} /></>;
  if (nova) {
    const cena = festa && ['natal', 'anonovo'].includes(festa.id) ? festa.id : 'b2', pct = nAll ? nDone / nAll : 0;
    return (
      <div className="ini">
        <section className="ini-cena" style={festa ? { ['--c1' as any]: festa.c[0], ['--c2' as any]: festa.c[1] } : undefined}>
          <Planeta src={`/media/novo/${cena}.webp`} />
          <FestaScene /><FestaGarland />{cena === 'natal' && <button className="ini-treno" aria-label="Ver o trenó de Natal" onClick={playNoel}><i /></button>}
          <div className="ini-topo"><div className="grow"><h1>{greeting()}, {me.name}</h1><p>{festa ? festa.hi : weekday(t)[0].toUpperCase() + weekday(t).slice(1)}{shiftState === 'active' ? ` · jornada ${dur(shiftMinutes(shift!))}` : ''}</p></div>
            <BotTopo className="no-ceu" /><button className="ini-sino" aria-label={alerts.length ? `${alerts.length} avisos` : 'Plano e lembretes'} onClick={() => alerts.length ? document.getElementById('avisos')?.scrollIntoView({ behavior: calma() ? 'auto' : 'smooth', block: 'center' }) : go('plano')}><Icon name="bell" size={22} />{alerts.length > 0 && <b>{alerts.length}</b>}</button></div>
        </section>
        <div className="page ini-pag">
          <section className="ini-hoje rise">
            <div className="ini-n"><b className="num">{nDone} <i>de {nAll}</i></b><span>{nAll === 0 ? 'nada marcado para hoje' : nLeft ? `pacotes · faltam ${nLeft}${p.failed ? ` · ${p.failed} não deu` : ''}` : 'tudo entregue!'}</span></div>
            <div className="ini-pista" role="img" aria-label={`${Math.round(pct * 100)}% do dia`}><i style={{ width: `${pct * 100}%` }} /><img src={`/media/garage/${garage?.selected || 'car'}-dir.webp`} alt="" style={{ left: `calc(${pct} * (100% - 30px) + 26px)` }} /></div>
            {next && <button className="ini-prox" onClick={() => go('entregas/ver/' + next.id)}><span className="badge-ic"><Icon name="pin" /></span><span className="grow"><span>Próxima parada</span><b>{next.street}{next.number ? `, ${next.number}` : ''}</b></span><Icon name="right" size={18} /></button>}
            {nAll === 0 ? <button className="btn lime lg block" onClick={() => go('entregas/lista')}><Icon name="list" size={20} /> Ler a lista do dia</button>
              : pending.length ? <button className="btn lime lg block brilha" onClick={() => go('rotas')}><Icon name="nav" size={20} /> {done.length && next?.seq != null ? 'Continuar rota' : 'Abrir a rota'}</button>
                : <p className="small muted" style={{ margin: 0 }}>Não esqueça de terminar a jornada com o km final.</p>}
          </section>
          <button className="ini-din rise" style={{ ['--i' as any]: 1 }} onClick={() => go('financeiro')}><span><i>Lucro de hoje</i><b className="num">{brl(p.profit)}</b></span><span><i>{gw.target > 0 ? 'Meta da semana' : 'Previsto hoje'}</i><b className="num">{gw.target > 0 ? Math.round(gw.pct * 100) + '%' : brl(expected)}</b></span><Icon name="right" size={18} /></button>
          <div className="ini-atalhos">{([['entregas/lista', 'list', 'Ler lista'], ['entregas/nova/foto', 'camera', 'Etiqueta'], ['financeiro/despesa', 'fuel', 'Despesa'], ['carro', 'car', 'Garagem']] as const).map(([to, ic, l], i) => <button key={to} className="rise" style={{ ['--i' as any]: i + 2 }} onClick={() => go(to)}><Icon name={ic} size={24} />{l}</button>)}</div>
          {special && <button className="special-day" onClick={() => go('perfil/ganhos')}><span>{special.x}×</span><div><b>{special.day}: {special.why}</b><small>Cada pacote vale {brl(special.rate)} em vez de {brl(special.base)}</small></div></button>}
          {alerts.length > 0 && <div className="ini-avisos" id="avisos">{(tudo ? alerts : alerts.slice(0, 2)).map((x, i) => <button key={i} className={x.tone} onClick={() => go(x.go)}><Icon name={x.icon} size={20} /><span className="grow">{x.text}</span><Icon name="right" size={16} /></button>)}{alerts.length > 2 && <button className="ini-mais" onClick={() => setTudo(!tudo)}>{tudo ? 'Mostrar menos' : `Ver mais ${alerts.length - 2}`}<Icon name={tudo ? 'up' : 'down'} size={16} /></button>}</div>}
          {me.mode === 'local' && cloudReady && <div className="callout warn" style={{ alignItems: 'center' }}><Icon name="cloud" /><p className="grow"><b>Crie a sua conta.</b> Hoje os dados estão só neste celular.</p><button className="btn lime sm" onClick={() => void startUpgrade()}>Criar conta</button></div>}
          {cartaoFecho || <FecharDias data={data} />}<FirstSteps data={data} /><PermsCard />
          {jornada}
          {!nAll || <RuaCard data={data} />}
          <BotStage info={{ name: me.name, left: nLeft, all: nAll, done: nDone, earned: p.revenue, expected, next: next?.street || undefined, failed: p.failed, memoria, alerts: alerts.map(a => a.text) }} />
          {data.settings.payHolidayX == null && nh && <div className="callout info" style={{ alignItems: 'center' }}><Icon name="calendar" /><p className="grow"><b>Quanto vocês ganham no feriado?</b> O próximo é {nh.name}, {shortDate(nh.date)}.</p><button className="btn lime sm" onClick={() => go('perfil/ganhos')}>Definir</button></div>}
          <div className="ini-links">{([['plano', 'calendar', hasHistory(data) ? `Amanhã: ${plan.suggested} entregas` : 'Plano do dia'], ['historico', 'chart', 'Histórico'], ['relatorio', 'bars', 'Relatório do mês'], ['perfil/ajuda', 'chat', 'Pedir ajuda']] as const).map(([to, ic, l]) => <button key={to} onClick={() => go(to)}><Icon name={ic} size={20} /><span>{l}</span></button>)}</div>
          <button className="offline-pill ini-sinc" onClick={() => { void syncNow(); toast(online ? syncLabel(sync) : 'Offline · tudo salvo', 'info'); }}><Icon name="cloud" size={15} /> {online ? syncLabel(sync) : 'Offline · tudo salvo'}</button>
        </div>
        {fecha}
      </div>
    );
  }

  return (
    <>
      <section className="hero">
        <FestaScene /><FestaGarland />
        <svg className="road" viewBox="0 0 260 120" aria-hidden="true"><path d="M0 110 C 80 110, 90 40, 170 40 S 250 10, 260 0" fill="none" stroke="#b6ef2b" strokeWidth="18" strokeLinecap="round" /><path d="M0 110 C 80 110, 90 40, 170 40 S 250 10, 260 0" fill="none" stroke="#2a0b6e" strokeWidth="2" strokeDasharray="8 10" /></svg>
        <div className="hero-in">
          <div className="row">
            <img className="avatar" src={avatarFor(me.name)} alt="" />
            <div className="grow">
              <h1>{greeting()}, {me.name}! 👋</h1>
              <p className="small">{todays.length ? `${weekday(t)[0].toUpperCase() + weekday(t).slice(1)} · ${nLeft} por entregar` : 'Tudo pronto para as entregas de hoje?'}</p>
            </div>
            <button className="iconbtn" aria-label="Plano e lembretes" onClick={() => go('plano')}><Icon name="bell" />{alerts.length > 0 && <span className="dot" />}</button>
          </div>
          <HeroInfo data={data} />
          <div className="row wrap">
            <button className="offline-pill" style={{ border: 0, cursor: 'pointer', font: 'inherit' }} onClick={() => { void syncNow(); if (sync?.status === 'error') toast('Tentando de novo… Detalhe: ' + (sync.error || 'sem detalhe'), 'info'); else if (sync?.conflicts) toast(`A nuvem tinha uma versão mais nova de: ${sync.conflict}. Você está vendo a da nuvem; a sua ficou salva e não foi enviada. Abra, confira e salve de novo.`, 'info'); else if (sync?.held) toast(`${sync.held} item(ns) salvo(s) à parte neste aparelho: não são deste perfil ou não se sabe de quem são. Não são enviados nem apagados.`, 'info'); }}><Icon name={online ? (sync?.status === 'error' ? 'alert' : sync?.pending ? 'cloud' : 'cloudCheck') : 'wifiOff'} size={14} /> {online ? syncLabel(sync) : 'Offline · tudo salvo'}</button>
            {shiftState === 'active' && <span className="offline-pill" style={{ background: 'var(--lime)', color: 'var(--lime-ink)' }}><Icon name="clock" size={14} /> Em jornada · {dur(shiftMinutes(shift!))}</span>}
          </div>
        </div>
      </section>

      <div className="page">
       <div className="home-grid">
        <div className="col" style={{ gap: 16 }}>
        {data.settings.payHolidayX == null && nh && <div className="callout info" style={{ alignItems: 'center' }}><Icon name="calendar" /><p className="grow"><b>Quanto vocês ganham no feriado?</b> O próximo é {nh.name}, {shortDate(nh.date)}. Defina uma vez e o app soma o valor certo.</p><button className="btn lime sm" onClick={() => go('perfil/ganhos')}>Definir</button></div>}
        {special && <button className="special-day" onClick={() => go('perfil/ganhos')}><span>{special.x}×</span><div><b>{special.day}: {special.why}</b><small>Cada pacote vale {brl(special.rate)} em vez de {brl(special.base)}</small></div></button>}
        {me.mode === 'local' && cloudReady && (
          <div className="callout warn" style={{ alignItems: 'center' }}>
            <Icon name="cloud" />
            <p className="grow"><b>Crie a sua conta.</b> Hoje os dados estão só neste celular: se o perder, perde tudo. Com conta ficam salvos e a equipe vê o mesmo.</p>
            <button className="btn lime sm" onClick={() => void startUpgrade()}>Criar conta</button>
          </div>
        )}
        <div className="today-card rise" style={{ ['--i' as any]: 0 }}>
          <div className="row" style={{ gap: 16, alignItems: 'center' }}>
            <div className="today-ring" style={{ ['--p' as any]: nAll ? nDone / nAll : 0 }}>
              <div><b className="num">{nDone}</b><span>de {nAll}</span></div>
            </div>
            <div className="grow" style={{ minWidth: 0 }}>
              <span className="eyebrow" style={{ color: '#cbb8ff' }}>Hoje</span>
              <div className="today-money num">{brl(expected)}</div>
              <span className="small" style={{ color: '#d9ccff' }}>previsto · lucro {brl(p.profit)}{p.failed ? ` · ${p.failed} não entregue${p.failed > 1 ? 's' : ''}` : ''}</span>
            </div>
          </div>
          <div className="today-bar"><i style={{ width: `${nAll ? (nDone / nAll) * 100 : 0}%` }} /></div>
          {todays.length === 0
            ? <button className="btn lime block" onClick={() => go('entregas/lista')}><Icon name="list" size={18} /> Ler a lista do dia</button>
            : pending.length
              ? <button className="btn lime block" onClick={() => go('rotas')}><Icon name="route" size={18} /> {next?.seq != null ? 'Continuar a rota' : 'Montar a rota'} · faltam {nLeft}</button>
              : <p className="small" style={{ color: '#d9ccff', margin: 0 }}>🎉 Tudo entregue hoje! Não se esqueça de terminar a jornada com o km final.</p>}
        </div>

        <RuaCard data={data} />
        <BotStage info={{ name: me.name, left: nLeft, all: nAll, done: nDone, earned: p.revenue, expected, next: next?.street || undefined, failed: p.failed, memoria, alerts: alerts.map(a => a.text) }} />
        <button className="card garage-home-link rise" onClick={() => go('carro')} aria-label="Abrir a Garagem 3D">
          <img src={`/media/garage/${garage?.selected || 'car'}-mini.webp`} alt="" width={84} height={56} style={{ flex: 'none', objectFit: 'contain' }} />
          <span className="grow"><b>Garagem 3D</b><br /><span className="garage-link-copy">Seu veículo, checklist e desempenho do dia</span></span>
          <Icon name="right" size={18} />
        </button>
        <div className="quick-actions">
          {([
            ['entregas/lista', 'list', 'Ler lista'],
            ['entregas/nova/foto', 'camera', 'Etiqueta'],
            ['rotas', 'route', 'Rota'],
            ['financeiro/despesa', 'fuel', 'Despesa'],
          ] as const).map(([to, ic, l], i) => (
            <button key={to} className="qa rise" style={{ ['--i' as any]: i + 1 }} onClick={() => go(to)}>
              <span className="qa-ic"><Icon name={ic} size={22} /></span><span>{l}</span>
            </button>
          ))}
        </div>

        {cartaoFecho || <FecharDias data={data} />}<FirstSteps data={data} />
        <PermsCard />

        {jornada}

        {next ? (
          <div className="nowcard">
            <div className="row between"><span className="eyebrow" style={{ color: '#cbb8ff' }}>Próxima entrega {next.seq != null ? `· nº ${next.seq + 1}` : ''}</span><span className="chip lime">{nLeft} faltam</span></div>
            <div className="addr">{next.street}{next.number ? `, ${next.number}` : ''}</div>
            <p style={{ color: '#d9ccff' }}>{[next.district, next.customer].filter(Boolean).join(' · ')}</p>
            <div className="row">
              <button className="btn lime grow" onClick={() => go('rotas/nav')}><Icon name="nav" size={18} /> Continuar rota</button>
              {next.lat != null && <a className="btn line" href={navLinks({ lat: next.lat, lng: next.lng! }, undefined, next).waze} target="_blank" rel="noreferrer">Waze</a>}
            </div>
          </div>
        ) : null}

        </div>
        <div className="col" style={{ gap: 16 }}>
        <div className="shortcuts">
          {[
            ['plano', 'calendar', 'Plano'], ['carro', 'car', 'Garagem 3D'], ['historico', 'chart', 'Histórico'], ['relatorio', 'bars', 'Relatórios'],
          ].map(([k, i, l]) => <a key={k} className="shortcut" href={'#' + k}><span className="i"><Icon name={i} size={24} /></span>{l}</a>)}
        </div>

        <button className="card fb-cta" onClick={() => go('perfil/ajuda')}>
          <span className="badge-ic"><Icon name="chat" /></span>
          <span className="grow" style={{ textAlign: 'left' }}><b>Reportar problema ou dar sugestão</b><br /><span className="small muted">Algo não funcionou ou tem uma ideia? Conte pra gente.</span></span>
          <Icon name="right" size={18} />
        </button>

        {hasHistory(data) && <button className="card" style={{ textAlign: 'left', width: '100%', cursor: 'pointer' }} onClick={() => go('plano')}>
          <div className="grid g2">
            <div className="col" style={{ gap: 2 }}>
              <span className="eyebrow">Próximo pagamento</span>
              <b className="num" style={{ fontFamily: 'var(--display)', fontSize: '1.25rem', color: 'var(--good)' }}>{brl(pay.amount)}</b>
              <span className="small muted">{dayLabel(pay.date)} · {shortDate(pay.date)}</span>
            </div>
            <div className="col" style={{ gap: 2 }}>
              <span className="eyebrow">Amanhã (sugerido)</span>
              <b className="num" style={{ fontFamily: 'var(--display)', fontSize: '1.25rem' }}>{plan.suggested} entregas</b>
              <span className="small muted">{dur(plan.tomorrow.minutes)} · lucro {brl(plan.tomorrow.profit)}</span>
            </div>
          </div>
        </button>}

        {alerts.length > 0 && (
          <div className="col">
            {alerts.map((a, i) => (
              <button key={i} className={'callout ' + a.tone} style={{ border: 0, textAlign: 'left', width: '100%', alignItems: 'center' }} onClick={() => go(a.go)}>
                <Icon name={a.icon} /><p className="grow">{a.text}</p><Icon name="right" size={18} />
              </button>
            ))}
          </div>
        )}

        {!(data.settings.goals.profitWeek || data.settings.goals.profitMonth) ? (
          <button className="card" style={{ textAlign: 'left', width: '100%', cursor: 'pointer' }} onClick={() => go('perfil/metas')}>
            <div className="row"><span className="badge-ic"><Icon name="target" /></span><div className="grow"><h3>Defina as suas metas</h3><p className="small muted">Quanto quer ganhar por semana e por mês. O app mostra quanto falta e quantas entregas precisa.</p></div><Icon name="right" size={18} /></div>
          </button>
        ) : <div className="grid g2 collapse" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
          {([['Meta da semana', gw, w], ['Meta do mês', gm, m]] as any[]).filter(([, g]) => g.target > 0).map(([label, g, per]: any) => (
            <div key={label} className="card">
              <div className="row">
                <Ring pct={g.pct} />
                <div className="grow">
                  <p className="eyebrow">{label}</p>
                  <b className="num" style={{ fontFamily: 'var(--display)', fontSize: '1.2rem' }}>{brl(g.have)}</b>
                  <p className="small muted">de {brl(g.target)} de lucro · {per.delivered} entregas</p>
                </div>
              </div>
              <p className="small" style={{ marginTop: 10 }}>
                {g.missing <= 0 ? '🎉 Meta batida! Tudo o que vier agora é extra.'
                  : Number.isFinite(g.delNeeded) ? <>Faltam <b>{brl(g.missing)}</b>: cerca de <b>{Math.ceil(g.perDay)} entregas/dia</b> nos {num(g.left, g.left % 1 ? 1 : 0)} dias de trabalho que restam.</>
                    : 'Registre algumas entregas para o app calcular quanto falta.'}
              </p>
            </div>
          ))}
        </div>}
        </div>
       </div>
      </div>

      {fecha}
    </>
  );
}

/** Planetinha do Início: mexe um pouco com a rolagem e com o dedo. */
function Planeta({ src }: { src: string }) {
  const el = useRef<HTMLImageElement>(null);
  useEffect(() => { const e = el.current; if (!e || calma()) return; let r = 0, x = 0; const p = () => { r = 0; const y = Math.min(scrollY, 420); e.style.transform = `translate3d(${x}px, ${y * .32}px, 0) scale(${1.04 + y * .0004})`; }, pede = () => { if (!r) r = requestAnimationFrame(p); }, m = (ev: PointerEvent) => { if (ev.clientY > 420) return; x = (ev.clientX / innerWidth - .5) * -16; pede(); };
    addEventListener('scroll', pede, { passive: true }); addEventListener('pointermove', m, { passive: true }); p(); return () => { cancelAnimationFrame(r); removeEventListener('scroll', pede); removeEventListener('pointermove', m); }; }, []);
  return <img ref={el} className="ini-planeta" src={src} alt="B2-Bot dirigindo pelo planetinha" />;
}

function ShiftSheet({ open, mode, shift, data, onClose }: { open: boolean; mode: 'start' | 'end'; shift?: Shift; data: Data; onClose: () => void }) {
  const me = getSession()!;
  const lastKm = Math.max(data.vehicle?.odometer || 0, ...data.shifts.map(s => s.kmEnd || s.kmStart || 0));
  const [km, setKm] = useState<number | undefined>();
  const [time, setTime] = useState('');
  useEffect(() => {
    if (!open) return;
    const now = new Date();
    setTime(`${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`);
    setKm(mode === 'start' ? (lastKm || undefined) : (shift?.kmEnd ?? undefined));
  }, [open]);
  const at = () => { const [h, m] = time.split(':').map(Number); const d = new Date(); d.setHours(h, m, 0, 0); return d.toISOString(); };
  const ok = async () => {
    if (mode === 'start') {
      await save<Shift>({ kind: 'shift', date: today(), by: me.name, kmStart: km, startAt: at(), pauses: [] } as any);
      toast('Boa jornada! 🚗');
    } else if (shift) {
      if (km != null && shift.kmStart != null && km < shift.kmStart) { toast('O km final é menor que o inicial.', 'err'); return; }
      await patch<Shift>(shift.id, { kmEnd: km, endAt: at(), pauses: (shift.pauses || []).map(x => x.to ? x : { ...x, to: at() }) });
      if (km && data.vehicle && km > (data.vehicle.odometer || 0)) await patch(data.vehicle.id, { odometer: km } as any);
      toast('Dia encerrado. Descansem! 💜');
    }
    onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title={mode === 'start' ? 'Começar o dia' : 'Terminar o dia'}>
      <div className="col">
        <Field label={mode === 'start' ? 'Km no painel agora' : 'Km final no painel'} hint={lastKm ? `Último registro: ${lastKm.toLocaleString('pt-BR')} km` : 'Pode deixar vazio, mas o cálculo do combustível fica estimado.'}>
          <NumInput value={km} onChange={setKm} suffix="km" decimals={0} autoFocus />
        </Field>
        <Field label="Hora"><input className="input" type="time" value={time} onChange={e => setTime(e.target.value)} /></Field>
        {mode === 'end' && shift?.kmStart != null && km != null && km > shift.kmStart && (
          <div className="callout info"><Icon name="fuel" /><p>Hoje: <b>{km - shift.kmStart} km</b> ≈ {brl(((km - shift.kmStart) / (data.vehicle?.kmPerL || 12)) * data.settings.fuelPrice)} de combustível.</p></div>
        )}
        <button className="btn lime lg block" onClick={ok}>{mode === 'start' ? 'Começar' : 'Salvar'}</button>
      </div>
    </Sheet>
  );
}

// Lista de primeiros passos: some quando tudo estiver feito (ou se a pessoa fechar)
function FirstSteps({ data }: { data: Data }) {
  const nova = useNovo();
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem('b2-first-steps') === 'off'; } catch { return false; } });
  const steps: [boolean, string, string, string][] = [
    [data.deliveries.length > 0, 'Importar a primeira lista', 'entregas/lista', 'list'],
    [data.deliveries.some(d => d.seq != null), 'Fazer a primeira rota', 'rotas', 'route'],
    [!!data.settings.base, 'Definir a base (onde começa o dia)', 'perfil/rota', 'pin'],
    [!!(data.settings.goals.profitWeek || data.settings.goals.profitMonth), 'Definir as metas', 'perfil/metas', 'target'],
  ];
  const todo = steps.filter(x => !x[0]);
  if (hidden || !todo.length) return null;
  const some = () => { setHidden(true); try { localStorage.setItem('b2-first-steps', 'off'); } catch { /* */ } };
  if (nova) { const [, label, to, icon] = todo[0]; return (
    <div className="passo rise">
      <button className="passo-vai" onClick={() => go(to)}><Icon name={icon} size={22} /><span><i>Passo {steps.length - todo.length + 1} de {steps.length}</i><b>{label}</b></span><Icon name="right" size={16} /></button>
      <button className="iconbtn ghost" aria-label="Esconder próximos passos" onClick={some}><Icon name="x" size={16} /></button>
    </div>
  ); }
  return (
    <div className="card">
      <div className="row between" style={{ marginBottom: 4 }}>
        <h3>Próximos passos</h3>
        <button className="iconbtn ghost" aria-label="Esconder próximos passos" onClick={some}><Icon name="x" size={16} /></button>
      </div>
      <div className="col" style={{ gap: 4 }}>
        {todo.map(([, label, to, icon], i) => (
          <button key={to} className={'row first-step' + (i === 0 ? ' vez' : '')} onClick={() => go(to)}>
            <Icon name={icon} size={18} />
            <span className="grow" style={{ textAlign: 'left' }}>{label}</span>
            <Icon name="right" size={16} />
          </button>
        ))}
      </div>
    </div>
  );
}

export const _unused = addDays;
