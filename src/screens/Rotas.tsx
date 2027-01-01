import { Entradas } from '../novo/Entradas';
import { abreAjudante } from '../components/Ajudante';
import { Etapas } from '../components/Etapas';
import { NaPorta } from '../components/NaPorta';
import { Carregar, NoCarro } from '../novo/Carregar';
import { Avisar } from '../components/Avisar';
import { resolveRouteStart, usableGps, RouteStartError, lastRouteStop } from '../lib/routeStart';
import { liveWhy } from '../lib/live';
import { arrive, failed, feed, metres, newTrack, offRoute, signal, SURE_ACC, type Fix, type Near, type Off, type Signal, type Track } from '../lib/gpsTrack';
import { mascot } from '../lib/season';
import { useEffect, useMemo, useRef, useState } from 'react';
import { navRoute, type Onde, pointAt, project, speak, setVoice, stepAlong, fmtDist, type NavRoute, type Step } from '../lib/nav';
import { Icon, WhatsIcon } from '../components/Icon';
import { MapView, type Info3D, type Pin } from '../components/MapView';
import { useVisual3d } from '../lib/visual3d';
import { Empty, TopBar, Bar, Sheet } from '../components/ui';
import { DeliverSheet, FailSheet, addrLine, Morada, waMessage } from '../components/DeliveryParts';
import { confirmApp } from '../lib/appLink';
import { type Data, type useRoute as UR, go, saveSettings, toast, useOnline } from '../lib/store';
import { RouteChanged, db, getSession, patch, sessionRev, type Delivery, type LatLng } from '../lib/db';
import { routeKey, routeSig, runOptimize, setManual, isManual, setStarted, isStarted, type Cached } from '../lib/optimize';
import {canResumeLegacy,groupStops,legacyRouteCache,manualPinNewerThanCache} from '../lib/geoSafety';
import { hasOrder, mayAutoOptimize, routeActive, sameRouteOrder, swapPatches, startAction } from '../lib/routeGuard';
import { driving } from '../lib/botSay';
import { brl, dur, num, today, tomorrow, dayLabel, telLink, waLink } from '../lib/format';
import { fuelPerKm, payFor, unitsOf } from '../lib/calc';
import { autoTelemetry, manualReport, snapshotStops } from '../lib/report';
import { addrKey, googleRouteTime, haversine, insideCity, navLinks, osrmRoute, planRoutes } from '../lib/geo';
import { offlineStatus } from '../lib/mapOffline';
import { fixNow, geoPerm } from '../lib/device';
import { routeModel, routeRuns, liveEtas, clock } from '../lib/learn';
import { ShareRouteSheet } from '../components/ShareRoute';
import { StartSheet, ZoneSheet, circleCoords, inZone, loadStart, loadZone, saveStart, saveZone, startLabel, zoneLabel, type StartChoice, type Zone } from '../components/ZoneStart';
import { ClearRouteSheet, RowActions, StopSheet, STOP_TYPES, finishStop, stopMinutesBefore, stopSlots } from '../components/RouteEdit';
import type { RouteStop } from '../lib/db';
import { contaIda, usaWaze, useNovo } from '../novo/novo';
import { Folha, folgaDe, type FolhaRef } from '../novo/Folha';
import { Desliza } from '../novo/Desliza';
import { useSeason } from '../lib/season';
import '../novo/novo.css';

const TRES_LAGOAS_PT = { lat: -20.7849, lng: -51.7007 };
const TRIP_COLORS = ['#6b21d6', '#0ea5e9', '#e11d48', '#f59e0b', '#16a34a'];

export default function Rotas({ data, route }: { data: Data; route: ReturnType<typeof UR> }) {
  const [date, setDate] = useState(() => { try { return sessionStorage.getItem('b2-auto-opt') || today(); } catch { return today(); } });
  const online = useOnline();
  const s = data.settings;
  const all = data.deliveries.filter(d => d.date === date);
  const okPt = (d: Delivery) => d.lat != null && d.lng != null && insideCity({ lat: d.lat, lng: d.lng });
  const located = all.filter(okPt);
  const missing = all.filter(d => !okPt(d) && d.status === 'pendente');
  // zona do dia e ponto de partida (guardados por dia neste celular)
  const [zone, setZoneS] = useState<Zone>(() => loadZone(date));
  const [startC, setStartS] = useState<StartChoice>(() => loadStart(date));
  useEffect(() => { setZoneS(loadZone(date)); setStartS(loadStart(date)); }, [date]);
  const setZone = (z: Zone) => { setZoneS(z); saveZone(date, z); };
  const startChoicePending = useRef(false);
  useEffect(() => { startChoicePending.current = false; }, [date]);
  const setStartC = (c: StartChoice) => { startChoicePending.current = true; setStartS(c); saveStart(date, c); };
  const [mapMode, setMapMode] = useState<null | 'zona' | 'inicio'>(null);
  const [zoneSheet, setZoneSheet] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [startSheet, setStartSheet] = useState(false);
  const pendingAll = located.filter(d => d.status === 'pendente');
  const pending = pendingAll.filter(d => inZone(zone, d));
  const approx = pendingAll.filter(d => d.geo !== 'num' && d.geo !== 'manual');
  const outZone = pendingAll.filter(d => !inZone(zone, d));
  const ordered = [...pending].sort((a, b) => (a.trip ?? 99) - (b.trip ?? 99) || (a.seq ?? 999) - (b.seq ?? 999));
  // nº da parada: entregas na mesma morada partilham o número (no mapa é um só pino)
  const stopNo = new Map<string, number>(); const stopCount = new Map<number, number>();
  const stopPin = new Map<number, string>(); // entrega que dá o pino da parada (pino manual primeiro)
  { const groupOf = new Map(groupStops(ordered, addrKey, 0).flatMap(g => g.map(d => [d.id, g[0].id] as const)));
    let k = 0; let prev = ''; for (const d of ordered) { const g = groupOf.get(d.id)!; if (g !== prev) k++; prev = g; stopNo.set(d.id, k); stopCount.set(k, (stopCount.get(k) || 0) + 1); if (!stopPin.has(k) || g === d.id) stopPin.set(k, d.id); } }
  const nStops = stopCount.size;
  const sigOf = (list: Delivery[]) => routeSig(list, s, zone, startC);
  const sig = sigOf(located);
  const key = routeKey(date);
  const [cache, setCache] = useState<Cached | null>(null);
  const [busy, setBusy] = useState(false);
  const [mapOk, setMapOk] = useState<boolean | null>(null);
  const navMode = route.sub === 'nav';
  const model = useMemo(() => routeModel(data.deliveries, s), [data.deliveries, s.stopMin, s.learnSince]);
  const runs = useMemo(() => routeRuns(data.deliveries), [data.deliveries]);
  const [share, setShare] = useState(false);
  const [stopSheet, setStopSheet] = useState<{ edit: RouteStop | null } | null>(null);
  const [rowAct, setRowAct] = useState<Delivery | null>(null);
  const [clear, setClear] = useState(false);
  const nAmanha = date === tomorrow() ? 0 : data.deliveries.filter(d => d.date === tomorrow()).length;
  const [avisa, setAvisa] = useState(false);
  const nova = useNovo(), festa = useSeason(), folha = useRef<FolhaRef>(null), [tapa, setTapa] = useState(330), [aberta, setAberta] = useState('meia'), [sel, setSel] = useState<string | null>(null), [sim, setSim] = useState<Delivery | null>(null), [nao, setNao] = useState<Delivery | null>(null);
  const dayStops = data.routeStops.filter(x => x.date === date);

  useEffect(() => { db.meta.get(key).then(r => setCache(r?.value ?? null)); }, [key]);
  useEffect(() => { const f = () => { void db.meta.get(key).then(r => setCache(r?.value ?? null)); }; addEventListener('b2-route', f); return () => removeEventListener('b2-route', f); }, [key]);
  useEffect(() => { offlineStatus().then(st => setMapOk(!!st)); }, []);

  // a meio do dia, otimiza a partir da última entrega feita (não da base)
  // sem base definida, hoje: parte de onde ela está (GPS)
  const startPoint = async (forceGps = false) => resolveRouteStart({
    choice: startC, forceGps, today: date === today(), base: s.base, all, pending,
    gps: async () => (await geoPerm()) === 'denied' ? null : fixNow(9000, 10000),
    inside: insideCity, address: addrLine,
  });
  // rota começada: a ordem só muda com um pedido explícito da pessoa
  useEffect(() => { if (navMode) setStarted(date, true); }, [navMode, date]);
  const mayAuto = mayAutoOptimize({ nav: navMode, manual: isManual(date), active: routeActive(isStarted(date), all) });
  const [ask, setAsk] = useState<null | 'iniciar' | 'refazer'>(null);
  const agora = useRef({ all, pending, located, sigOf }); agora.current = { all, pending, located, sigOf };
  const [fase, setFase] = useState(0);
  const optimize = async (here = false, auto = false, vez = 1): Promise<boolean> => {
    const { all, pending: pendingRaw, located, sigOf } = agora.current; // o que está na tela agora, não quando o botão foi desenhado
    if (!pendingRaw.length) return false;
    const rev = sessionRev();
    // vista outra vez antes de gravar: entretanto pode ter mudado a conta ou começado a rota
    const allow = () => sessionRev() === rev && !driving() && (!auto || mayAutoOptimize({ nav: false, manual: isManual(date), active: isStarted(date) }));
    setBusy(true);
    try {
      const chosen = await startPoint(here);
      if (!allow()) return false;
      liveWhy(auto ? 'o app recalculou sozinho, antes de a rota começar' : here ? 'ela tocou em Refazer daqui' : 'ela tocou em Otimizar');
      const r = await runOptimize({ all, pending: pendingRaw, date, s, model, sp: chosen.point, sigOf, base: located, startSource: chosen.source, startFallback: chosen.fallback, plans: data.plans, allow, fase: setFase });
      if (!r) return false;
      const plan = r.plan; setCache(r.cached); setManual(date, false); startChoicePending.current = false;
      if (chosen.fallback) toast('GPS indisponível. Rota calculada com ' + chosen.label + ', não com a posição atual.', 'info');
      toast(plan.source === 'osrm' ? 'Rota otimizada pelas ruas ✨' : 'Rota otimizada (estimativa, sem internet)', plan.source === 'osrm' ? 'ok' : 'info');
      return true;
    } catch (e) {
      // uma entrega nova ou um ponto corrigido a meio da conta: refaz com o que há agora, sem pedir à pessoa
      if (e instanceof RouteChanged && e.refaz && vez < 3 && allow()) { await new Promise(r => setTimeout(r, 900)); if (allow()) return optimize(here, auto, vez + 1); }
      toast(e instanceof RouteStartError || e instanceof RouteChanged ? e.message : 'Não consegui otimizar agora. Tente de novo.', 'err'); if (e instanceof RouteStartError && e.needsChoice) setStartSheet(true); return false;
    } finally { setBusy(false); }
  };

  // pedido feito ao ajudante ("refaz a rota"), já confirmado por ela
  const pedido = useRef(optimize); pedido.current = optimize;
  useEffect(() => {
    const f = () => { let p = null; try { p = sessionStorage.getItem('b2-pede-opt'); } catch { /* */ } if (!p || navMode || !agora.current.all.length) return; try { sessionStorage.removeItem('b2-pede-opt'); } catch { /* */ } void pedido.current(false); };
    f(); addEventListener('b2-refazer', f); return () => removeEventListener('b2-refazer', f);
  }, [navMode, all.length > 0]);

  // depois de importar uma lista: otimiza sozinha quando as entregas já estão no mapa
  const autoRan = useRef(false);
  useEffect(() => {
    let flag: string | null = null; try { flag = sessionStorage.getItem('b2-auto-opt'); } catch { /* */ }
    if (autoRan.current || flag !== date || busy || navMode || pending.length < 2) return;
    if (missing.length && navigator.onLine && pending.length < all.filter(d => d.status === 'pendente').length * 0.8) return; // ainda a localizar
    autoRan.current = true; try { sessionStorage.removeItem('b2-auto-opt'); } catch { /* */ }
    if (!mayAuto) { toast('Entregas novas no fim da lista. A ordem que já tinha não mudou.', 'info'); return; }
    void optimize(false, true);
  }, [date, pending.length, missing.length]);

  const recentManualPin=!!cache&&manualPinNewerThanCache(pending,cache.at,cache.sig);
  const legacy=!!cache&&!recentManualPin&&canResumeLegacy(cache.sig,located,s.base,zone,startC);
  const stale = cache && cache.sig !== sig && !legacy;
  // a ordem mudou depois do traçado (à mão ou noutro celular): não desenhar a linha antiga
  const orderChanged = !!cache && !stale && (legacy || !sameRouteOrder(cache.trips, ordered.map(d => d.id))); // rota antiga não guardava a longitude: mantém a ordem, mas a linha não vale
  // Antes de recalcular, não desenhar partida da base como se fosse GPS escolhido.
  const provisionalStart = startC.type === 'base' ? s.base : null;
  // entraram entregas novas ou um ponto foi corrigido: refaz a ordem sozinha (uma vez por mudança)
  const redone = useRef('');
  useEffect(() => {
    if (!cache || legacyRouteCache(cache.sig) || typeof cache.sig!=='string' || !mayAuto || recentManualPin || startChoicePending.current || !stale || busy || !online || pending.length < 2 || date < today() || redone.current === sig) return;
    const t = setTimeout(() => { redone.current = sig; void optimize(false, true); }, 2500);
    return () => clearTimeout(t);
  }, [cache, sig, busy, mayAuto, online, date]);
  const totals = useMemo(() => {
    if (cache && !stale) return { km: cache.trips.reduce((a, t) => a + t.km, 0), min: cache.trips.reduce((a, t) => a + t.min, 0), trips: cache.trips.length };
    // estimativa rápida em linha reta
    let km = 0; let prev: LatLng | null = provisionalStart;
    for (const d of ordered) { const p = { lat: d.lat!, lng: d.lng! }; if (prev) km += haversine(prev, p) * s.detour; prev = p; }
    if (s.endAtBase && s.base && prev) km += haversine(prev, s.base) * s.detour;
    return { km, min: (km / s.speedKmh) * 60 + ordered.length * s.stopMin, trips: Math.max(1, Math.ceil(ordered.reduce((a, d) => a + (d.packages || 1), 0) / s.tripCapacity)) };
  }, [cache, stale, ordered, s, provisionalStart]);
  const fuel = totals.km * fuelPerKm(data);
  const refazerGps = (startC.type === 'auto' || startC.type === 'gps') && date === today() && !!cache && !stale;
  const isToday = date === today();
  const live = useMemo(() => liveEtas(ordered, model), [ordered, model]);
  const slots = useMemo(() => stopSlots(dayStops, ordered), [dayStops, ordered]);
  const stopsMin = slots.reduce((a, x) => a + x.stop.durMin, 0);
  const etaOf = (d: Delivery) => {
    if (!cache || stale || d.etaMin == null) return null;
    const i = ordered.findIndex(x => x.id === d.id);
    const extra = stopMinutesBefore(slots, i);
    if (isToday) { const m = live.get(d.id); return m == null ? null : { at: clock(m + extra), min: m + extra }; }
    return cache.startAt ? { at: clock(d.etaMin + extra, new Date(cache.startAt).getTime()), min: d.etaMin + extra } : null;
  };
  const startMs = isToday ? Date.now() : cache?.startAt ? new Date(cache.startAt).getTime() : null;
  const remainingMin = (isToday && cache && !stale && ordered.length ? (live.get(ordered[ordered.length - 1].id) || 0) + model.stopMin : totals.min) + stopsMin;
  const revenue = pending.reduce((a, d) => a + payFor(d, data), 0);

  const pins: Pin[] = useMemo(() => {
    const out: Pin[] = [];
    if (s.base) out.push({ id: 'base', lat: s.base.lat, lng: s.base.lng, label: 'B', cls: 'base', title: 'Base: ' + s.base.label });
    if (cache && !stale && cache.start && !navMode && startC.type !== 'entrega') out.push({ id: 'start', lat: cache.start.lat, lng: cache.start.lng, label: '▶', cls: 'start', title: 'Início: ' + (cache.start.label || '') });
    for (const d of outZone) out.push({ id: d.id, lat: d.lat!, lng: d.lng!, label: '·', cls: 'out', title: 'Fora da zona de hoje · ' + addrLine(d) });
    located.forEach(d => {
      const i = ordered.findIndex(x => x.id === d.id);
      if (d.status === 'pendente') {
        if (i < 0) return; // fora da zona: já desenhado a cinzento
        const no = stopNo.get(d.id) || i + 1;
        if (stopPin.get(no) !== d.id) return; // um pino por parada
        const cnt = stopCount.get(no) || 1;
        const pos = no === 1 ? 'first' : no === nStops ? 'last' : '';
        out.push({ id: d.id, lat: d.lat!, lng: d.lng!, label: String(no) + (cnt > 1 ? '·' + cnt : ''), cls: navMode && no === 1 ? 'next' : pos, title: `Parada ${no}${cnt > 1 ? ` (${cnt} pacotes)` : ''}${no === 1 ? ' · começa aqui' : no === nStops ? ' · termina aqui' : ''} · ${addrLine(d)}` });
      } else out.push({ id: d.id, lat: d.lat!, lng: d.lng!, label: d.status === 'entregue' ? '✓' : '!', cls: d.status === 'entregue' ? 'done' : 'fail', title: addrLine(d) });
    });
    // o primeiro e o último ficam por cima dos outros
    out.sort((a, b) => (a.cls === 'first' || a.cls === 'last' ? 1 : 0) - (b.cls === 'first' || b.cls === 'last' ? 1 : 0));
    return out;
  }, [located, ordered, s.base, navMode, zone, startC, cache, stale]);

  const lines = useMemo(() => {
    const zl = zone.mode === 'circulo' ? [{ coords: circleCoords(zone.center, zone.km), color: '#16a34a', dashed: true }] : [];
    return [...zl, ...routeLines()];
  }, [cache, stale, orderChanged, ordered, provisionalStart, zone]);
  function routeLines() {
    if (cache && !stale && !orderChanged) return cache.trips.map((t, i) => ({ coords: t.coords, color: TRIP_COLORS[i % TRIP_COLORS.length], dashed: cache.source !== 'osrm' }));
    if (!ordered.length) return [];
    const pts: [number, number][] = [];
    if (provisionalStart) pts.push([provisionalStart.lng, provisionalStart.lat]);
    ordered.forEach(d => pts.push([d.lng!, d.lat!]));
    return [{ coords: pts, color: '#9b8ac9', dashed: true }];
  }

  const modais = <>
      <ZoneSheet open={zoneSheet} onClose={() => setZoneSheet(false)} zone={zone} setZone={setZone} pending={pendingAll} onDrawCircle={() => { if (zone.mode !== 'circulo') setZone({ mode: 'circulo', center: pendingAll[0] ? { lat: pendingAll[0].lat!, lng: pendingAll[0].lng! } : TRES_LAGOAS_PT, km: 1.5 }); setMapMode('zona'); }} />
      <StartSheet open={startSheet} onClose={() => setStartSheet(false)} choice={startC} setChoice={setStartC} pending={pendingAll} hasBase={!!s.base} hasLast={!!lastRouteStop(all, insideCity)} onPickMap={() => setMapMode('inicio')} settings={s} />
      <StopSheet open={!!stopSheet} onClose={() => setStopSheet(null)} date={date} ordered={ordered} editing={stopSheet?.edit} />
      <Sheet open={!!ask} onClose={() => setAsk(null)} title={ask === 'refazer' ? 'Refazer a ordem?' : 'Já existe uma ordem para esta rota'}>
        <div className="col">
          <p className="small muted" style={{ margin: 0 }}>{isManual(date) ? 'Você mudou a ordem à mão. Refazer substitui essa ordem.' : 'As entregas mudaram depois do cálculo. Refazer pode mudar a ordem toda.'}{ordered.some(d => d.seq == null) ? ' As entregas novas estão no fim da lista.' : ''}</p>
          <button className="btn lime lg block" onClick={() => { const start = ask === 'iniciar'; setAsk(null); if (start) go('rotas/nav'); }}>Continuar com esta ordem</button>
          <button className="btn soft block" disabled={busy} onClick={async () => { const start = ask === 'iniciar'; setAsk(null); if (await optimize(refazerGps) && start) go('rotas/nav'); }}>Refazer a ordem</button>
        </div>
      </Sheet>
      <RowActions d={rowAct} onClose={() => setRowAct(null)} />
      <ReportSheet open={reportOpen} onClose={() => setReportOpen(false)} snap={() => ({ n: ordered.length, appKm: cache?.trips.reduce((a, t) => a + t.km, 0) || 0, appMin: cache?.driveMin || 0, extKm: cache?.google?.km, extMin: cache?.google?.min, via: cache?.google?.via, start: cache?.start ? { lat: +cache.start.lat.toFixed(5), lng: +cache.start.lng.toFixed(5) } : null, base: !!s.base, stops: snapshotStops(ordered) })} />
      <ClearRouteSheet open={clear} onClose={() => setClear(false)} date={date} deliveries={all} stops={dayStops} cacheKey={key} onCleared={() => { setCache(null); setStarted(date, false); }} />
      <ShareRouteSheet stops={slots} open={share} onClose={() => setShare(false)} date={date} ordered={ordered} cache={cache} etaOf={etaOf} startMs={startMs} totalMin={remainingMin} base={s.base} />
  </>;
  const iniciar = async () => { const a = startAction({ cached: !!cache, stale: !!stale, ordered: hasOrder(ordered) }); if (a === 'perguntar') return setAsk('iniciar'); if (a === 'calcular' && !await optimize()) return; go('rotas/nav'); };
  const otimizar = () => { if (isManual(date) && hasOrder(ordered)) setAsk('refazer'); else void optimize(refazerGps); };
  const passeio = useMemo(() => (nova && cache && !stale && !orderChanged && aberta !== 'cheia' ? cache.trips[0]?.coords || null : null), [nova, cache, stale, orderChanged, aberta]);
  const folga = useMemo(() => folgaDe(150, tapa), [tapa]);
  if (nova && route.sub === 'carregar') return <Carregar pendentes={all.filter(d => d.status === 'pendente')} />;
  if (navMode) return <NavMode stopNo={stopNo} data={data} ordered={ordered} pins={pins} lines={lines} date={date} model={model} slots={slots} />;

  if (nova) {
    const esc = sel ? ordered.find(d => d.id === sel) || null : null, feitas = all.filter(d => d.status !== 'pendente').length;
    const escolhe = (id: string | null, sobe = false) => { setSel(id); if (id) { folha.current?.topo(); if (aberta === 'cheia' || sobe) folha.current?.vai('meia'); } };
    const pronta = !!cache && !stale && !orderChanged;
    const linhas = ordered.map((d, i) => {
      const e = etaOf(d), n = stopNo.get(d.id) || i + 1, igual = i > 0 && n === stopNo.get(ordered[i - 1].id);
      return (
        <div key={d.id} style={{ display: 'contents' }}>
          {slots.filter(x => x.before === i).map(x => <StopRow key={x.stop.id} s={x.stop} onEdit={() => setStopSheet({ edit: x.stop })} />)}
          <Desliza sim={() => setSim(d)} nao={() => setNao(d)}>
            <div className={'pr' + (sel === d.id ? ' on' : '') + (i === 0 ? ' prox' : '')}>
              <button className="pr-toca" aria-pressed={sel === d.id} onClick={() => escolhe(sel === d.id ? null : d.id)}>
                <span className="pr-n" style={{ ...(d.trip && d.trip > 1 ? { background: TRIP_COLORS[(d.trip - 1) % 5] } : {}), ...(igual ? { opacity: .55 } : {}) }}>{n}</span>
                <span className="pr-t"><b><Morada d={d} /></b><span>{[d.district, d.customer, (d.packages || 1) > 1 ? `${d.packages} pacotes` : '', d.trip && totals.trips > 1 ? `viagem ${d.trip}` : ''].filter(Boolean).join(' · ')}</span></span>
                {d.geo && d.geo !== 'num' && d.geo !== 'manual' ? <span className="pr-av">confirmar</span> : e ? <b className="pr-h num">{e.at}</b> : null}
              </button>
              <button className="iconbtn ghost pr-m" aria-label={`Opções de ${addrLine(d)}`} onClick={() => setRowAct(d)}><Icon name="more" size={18} /></button>
            </div>
          </Desliza>
        </div>);
    });
    const estado = !cache ? 'Ainda sem ordem. Toque em Otimizar.' : stale ? (recentManualPin ? 'Pino alterado: confira e otimize quando estiver pronta.' : 'As entregas mudaram: otimize de novo.') : legacy ? 'Rota anterior preservada; tempos aproximados.' : orderChanged ? 'Você mudou a ordem; km e tempos aproximados.' : '';
    return (
      <div className={'rota-nova ' + aberta}>
        <h1 className="sr-only">Rota do dia</h1>
        {busy && <div className="rn-calc"><Etapas passos={['Conferindo os endereços', 'Testando os melhores caminhos', 'Marcando os horários']} n={fase} lento={15} lentoTxt="Muitas paradas para comparar. Já estou terminando." /></div>}
        <MapView className="cheio" pins={pins} lines={lines} folga={folga} sel={sel} foco={esc ? { lat: esc.lat!, lng: esc.lng!, k: esc.id } : null} animateAlong={mapMode ? null : passeio}
          fitKey={date + ':' + pins.length + ':' + (cache?.at || '') + (mapMode || '')} onPin={id => { if (mapMode || id === 'base' || id === 'start') return; if (ordered.some(d => d.id === id)) escolhe(id, true); else go('entregas/ver/' + id); }}
          pickMode={!!mapMode} onPick={mapMode ? (p => { if (mapMode === 'zona') setZone({ mode: 'circulo', center: p, km: zone.mode === 'circulo' ? zone.km : 1.5 }); else { setStartC({ type: 'mapa', point: p }); setMapMode(null); toast('Ponto de partida marcado', 'ok'); } }) : undefined} />
        <div className="rn-topo">
          <div className="rn-dias" role="group" aria-label="Dia da rota">
            {[today(), tomorrow()].map(d => <button key={d} aria-pressed={d === date} onClick={() => { setSel(null); setDate(d); }}>{dayLabel(d)}<i>{data.deliveries.filter(x => x.date === d && x.status === 'pendente').length}</i></button>)}
            <label aria-label="Escolher outro dia" className={date !== today() && date !== tomorrow() ? 'on' : ''}><Icon name="calendar" size={18} /><input type="date" value={date} onChange={e => { if (e.target.value) { setSel(null); setDate(e.target.value); } }} /></label>
          </div>
          <div className="rn-chips">
            {isToday && pending.length > 0 && <button onClick={() => abreAjudante()}><Icon name="mic" size={15} /> Falar</button>}
            <button onClick={() => setStartSheet(true)}><Icon name="play" size={15} /> {startC.type === 'auto' && isToday ? 'De onde estou' : startLabel(startC, pendingAll)}</button>
            <button onClick={() => setZoneSheet(true)}><Icon name="pin" size={15} /> {zoneLabel(zone)}</button>
            {!online && <span className="off"><Icon name="wifiOff" size={14} /> Sem internet</span>}
          </div>
          {mapMode && <div className="rn-marca"><b>{mapMode === 'zona' ? 'Toque no meio da zona' : 'Toque onde vai começar'}</b>
            {mapMode === 'zona' && zone.mode === 'circulo' && <input type="range" min={0.3} max={5} step={0.1} value={zone.km} onChange={e => setZone({ ...zone, km: +e.target.value })} aria-label="Raio da zona em km" />}
            <button className="btn lime sm" onClick={() => setMapMode(null)}>Pronto</button></div>}
        </div>
        <Folha ref={folha} vazia={!all.length} baixa={all.length ? 262 : 286} aoMudar={(a, px) => { setAberta(a); if (a !== 'cheia') setTapa(px); }}
          cabeca={all.length === 0 ? <div className="rn-res"><div><b className="rn-g">Sem entregas {dayLabel(date).toLowerCase()}</b><span>{nAmanha ? <button className="rn-link" onClick={() => setDate(tomorrow())}>Ver {nAmanha === 1 ? 'a entrega' : `as ${nAmanha} entregas`} de amanhã</button> : 'Escolha como adicionar e o app monta a rota.'}</span></div></div> : esc ? (
            <div className="rn-esc" key={esc.id}>
              <div className="rn-esc-l"><span className="pr-n g">{stopNo.get(esc.id)}</span><div className="grow"><b className="rn-m">{addrLine(esc)}</b><span>{[esc.district, esc.customer, etaOf(esc)?.at && 'chega ' + etaOf(esc)!.at].filter(Boolean).join(' · ')}</span></div><button className="iconbtn ghost" aria-label="Fechar esta parada" onClick={() => escolhe(null)}><Icon name="x" size={20} /></button></div>
              <div className="rn-esc-b"><button className="btn soft" onClick={() => setNao(esc)}><Icon name="x" size={18} /> Não deu</button><button className="btn lime grow" onClick={() => setSim(esc)}><Icon name="check" size={20} /> Entregue</button></div>
              <div className="rn-esc-c"><a href={'#entregas/ver/' + esc.id}><Icon name="box" size={16} /> Detalhes</a><a href={navLinks({ lat: esc.lat!, lng: esc.lng! }, undefined, esc).waze} target="_blank" rel="noreferrer"><Icon name="nav" size={16} /> Waze</a>{esc.phone && <a href={waLink(esc.phone) + '?text=' + encodeURIComponent(waMessage(esc))} target="_blank" rel="noreferrer"><WhatsIcon size={16} /> WhatsApp</a>}</div>
              <NoCarro d={esc} />{esc.notes && <p className="rn-nota">{esc.notes}</p>}
            </div>
          ) : (
            <>
              <div className="rn-res">
                <span className="rn-anel" style={{ ['--p' as any]: all.length ? feitas / all.length : 0 }}><b className="num">{feitas}</b><i>de {all.length}</i></span>
                <div className="grow"><b className="rn-g">{pending.length ? `${nStops} ${nStops === 1 ? 'parada' : 'paradas'}` : 'Tudo entregue!'}</b><span>{pending.length ? <>{num(totals.km)} km · {pronta && startMs ? `termina ≈ ${clock(remainingMin, startMs)}` : dur(remainingMin)}</> : 'Bom trabalho hoje.'}</span></div>
                {pending.length > 0 && <div className="rn-lucro"><b className="num">{brl(revenue - fuel - totals.km * s.maintPerKm)}</b><span>lucro previsto</span></div>}
              </div>
              {pending.length > 0 && <div className="rn-cta">
                <button className="btn lime rn-ir" disabled={busy} onClick={iniciar}><Icon name="play" size={20} /> {feitas ? 'Continuar rota' : 'Iniciar rota'}</button>
                <button className={'btn soft rn-ot' + (busy ? ' gira' : '')} disabled={busy} onClick={otimizar}><Icon name={refazerGps ? 'locate' : 'sparkle'} size={19} /> {busy ? 'Calculando' : pronta && refazerGps ? 'Refazer' : 'Otimizar'}</button>
              </div>}
              {estado && pending.length > 0 && <p className="rn-est" role="status">{estado}</p>}
            </>
          )}>
          {all.length === 0 ? <Entradas /> : <>
            {missing.length > 0 && <div className="rn-aviso"><Icon name="alert" size={18} /><div><b>{missing.length} sem ponto no mapa</b><div>{missing.slice(0, 6).map(d => <a key={d.id} href={'#entregas/editar/' + d.id}>{addrLine(d) || d.customer || 'sem endereço'}</a>)}</div></div></div>}
            {feitas === 0 && pronta && pending.some(d => !d.lugar) && <button className="rn-carga" onClick={() => go('rotas/carregar')}><Icon name="box" size={24} /><span><b>Carregar o carro</b>{pending.some(d => d.lugar) ? `Faltam ${pending.filter(d => !d.lugar).length} pacotes` : 'Na ordem certa, para achar rápido na porta'}</span><Icon name="right" size={18} /></button>}
            <div className="pr-lista">{linhas}{slots.filter(x => x.before >= ordered.length).map(x => <StopRow key={x.stop.id} s={x.stop} onEdit={() => setStopSheet({ edit: x.stop })} />)}</div>
            {ordered.length > 1 && <p className="rn-dica"><Icon name="check" size={15} /> Deslize para a direita: entregue. Para a esquerda: não deu.</p>}
            <div className="rn-mais">
              <button disabled={!pending.length} onClick={() => setAvisa(true)}><WhatsIcon size={20} /> Avisar</button>
              <button disabled={!pending.length} onClick={() => go('rotas/carregar')}><Icon name="box" size={20} /> Carregar</button>
              <button disabled={!ordered.length} onClick={() => setStopSheet({ edit: null })}><Icon name="fuel" size={20} /> Pôr parada</button>
              {cache && !stale && <button onClick={() => setShare(true)}><Icon name="share" size={20} /> Compartilhar</button>}
              {cache && ordered.length > 1 && <button onClick={() => setReportOpen(true)}><Icon name="alert" size={20} /> Rota errada</button>}
              <button onClick={() => go('perfil/rota')}><Icon name="sliders" size={20} /> Ajustes</button>
              {mapOk === false && <button onClick={() => go('perfil/mapa')}><Icon name="download" size={20} /> Mapa sem internet</button>}
              <button onClick={() => setClear(true)}><Icon name="trash" size={20} /> Apagar rota</button>
            </div>
            {outZone.length > 0 && <div className="rn-bloco"><b>{outZone.length} fora da zona de hoje</b><p>Não entram na rota nem no tempo.</p><div className="row wrap"><button className="btn soft sm" onClick={() => setZone({ mode: 'tudo' })}>Juntar todas</button><button className="btn soft sm" onClick={async () => { for (const d of outZone) await patch<Delivery>(d.id, { date: tomorrow(), seq: undefined, trip: undefined, legMin: undefined, etaMin: undefined, rescheduledFrom: d.date }); toast(`${outZone.length} entregas passaram para amanhã`, 'ok'); }}>Passar para amanhã</button></div></div>}
            {feitas > 0 && <details className="rn-feitas"><summary>{feitas} já {feitas === 1 ? 'resolvida' : 'resolvidas'}<Icon name="down" size={18} /></summary>{all.filter(d => d.status !== 'pendente').map(d => <a key={d.id} href={'#entregas/ver/' + d.id}><span className={'pr-n ' + (d.status === 'entregue' ? 'ok' : 'ruim')}><Icon name={d.status === 'entregue' ? 'check' : 'x'} size={16} /></span><span className="pr-t"><b><Morada d={d} /></b><span>{d.status === 'entregue' ? `Entregue por ${d.doneBy || '—'}` : d.failReason}</span></span></a>)}</details>}
            {pronta && <p className="rn-rod">Saída: {cache!.startSource === 'gps' ? 'onde você estava' : cache!.start?.label || 'livre'}{cache!.startFallback ? ' (GPS indisponível)' : ''} · {cache!.source === 'osrm' ? 'pelas ruas' : 'estimada'} · combustível {brl(fuel)}{totals.trips > 1 ? ` · ${totals.trips} viagens` : ''}</p>}
            <LearnCard runs={runs} model={model} settings={s} />
            <p className="rn-rod">Endereços e tempos: <a href="https://www.geoapify.com/" target="_blank" rel="noreferrer">Powered by Geoapify</a> · © OpenStreetMap</p>
          </>}
        </Folha>
        {modais}
        <Avisar open={avisa} onClose={() => setAvisa(false)} paradas={ordered.map(d => ({ d, min: isToday ? etaOf(d)?.min ?? live.get(d.id) ?? null : null }))} />
        <DeliverSheet d={sim} app={confirmApp(sim, data.suppliers)} pay={sim ? payFor(sim, data) : 0} open={!!sim} onClose={() => setSim(null)} onDone={() => setSel(null)} />
        <FailSheet d={nao} open={!!nao} onClose={() => setNao(null)} onDone={() => setSel(null)} />
      </div>
    );
  }

  return (
    <>
      <TopBar title="Rota inteligente" noBack right={<button className="iconbtn" aria-label="Ajustes da rota" onClick={() => go('perfil/rota')}><Icon name="sliders" /></button>} />
      <div className="page wide" style={{ maxWidth: 1400 }}>
        <div className="row wrap">
          {[today(), tomorrow()].map(d => <button key={d} className={'chip ' + (d === date ? 'lime' : 'gray')} style={{ padding: '10px 14px', border: 0 }} onClick={() => setDate(d)}>{dayLabel(d)} · {data.deliveries.filter(x => x.date === d && x.status === 'pendente').length}</button>)}
          <input type="date" className="chip gray" value={date} onChange={e => e.target.value && setDate(e.target.value)} aria-label="Escolher dia" style={{ padding: '8px 10px' }} />
          {!online && <span className="chip warn"><Icon name="wifiOff" size={12} /> Offline</span>}
        </div>
        <div className="two-col">
          <div className="col">
            {mapMode && (
              <div className="callout info" style={{ alignItems: 'center' }}>
                <Icon name="pin" />
                <div className="grow">
                  <b>{mapMode === 'zona' ? 'Toque no mapa no meio da zona' : 'Toque no mapa onde vai começar'}</b>
                  {mapMode === 'zona' && zone.mode === 'circulo' && (
                    <div className="row" style={{ gap: 8, marginTop: 6 }}>
                      <span className="small">Tamanho</span>
                      <input type="range" min={0.3} max={5} step={0.1} value={zone.km} onChange={e => setZone({ ...zone, km: +e.target.value })} style={{ flex: 1, accentColor: 'var(--brand)' }} aria-label="Raio da zona em km" />
                      <b className="num small">{zone.km.toLocaleString('pt-BR')} km · {pending.length}</b>
                    </div>
                  )}
                </div>
                <button className="btn lime sm" onClick={() => setMapMode(null)}>Pronto</button>
              </div>
            )}
            <div className="map-holder">
            <MapView className="tall" pins={pins} lines={lines} fitKey={date + ':' + pins.length + ':' + (cache?.at || '') + (mapMode || '')} onPin={id => !mapMode && id !== 'base' && id !== 'start' && go('entregas/ver/' + id)}
              pickMode={!!mapMode} onPick={mapMode ? (p => {
                if (mapMode === 'zona') setZone({ mode: 'circulo', center: p, km: zone.mode === 'circulo' ? zone.km : 1.5 });
                else { setStartC({ type: 'mapa', point: p }); setMapMode(null); toast('Ponto de partida marcado', 'ok'); }
              }) : undefined} />
              {all.length > 0 && !mapMode && <ScrollHint />}
            </div>
            <div className="route-opts">
              <button className="route-opt" onClick={() => setZoneSheet(true)}>
                <span className="badge-ic"><Icon name="pin" size={18} /></span>
                <span className="grow"><span className="eyebrow">Zona</span><b>{zoneLabel(zone)}{zone.mode !== 'tudo' ? ` · ${pending.length}` : ''}</b></span>
                <Icon name="right" size={16} />
              </button>
              <button className="route-opt" onClick={() => setStartSheet(true)}>
                <span className="badge-ic"><Icon name="play" size={18} /></span>
                <span className="grow"><span className="eyebrow">Começar em</span><b>{startC.type === 'auto' && isToday ? 'Automático (GPS atual)' : startLabel(startC, pendingAll)}</b></span>
                <Icon name="right" size={16} />
              </button>
            </div>
            {(!cache || stale) && pending.length > 0 && <p className="small muted" role="status">Origem escolhida: {startC.type === 'gps' ? 'GPS atual' : startC.type === 'auto' && isToday ? 'Automático (GPS atual)' : startLabel(startC, pendingAll)} — toque em <b>Otimizar rota</b> para calcular. {!provisionalStart && 'Estimativa parcial, sem o trecho de saída.'} {cache && 'A ordem salva não mudou.'}</p>}
            {recentManualPin && stale && <p className="small muted" role="status">Pino alterado. Confira e otimize a rota quando estiver pronta.</p>}
            {legacy && <p className="small muted" role="status">Rota anterior preservada. Confira os pontos; a linha não aparece e os tempos são aproximados. Refaça a rota para atualizar.</p>}
            {orderChanged && !legacy && <p className="small muted" role="status">A ordem mudou depois do cálculo. Vale a ordem da lista; a linha, os km e os tempos são aproximados.</p>}
            {cache && !stale && <p className="small muted" role="status">Origem calculada: {cache.startSource === 'gps' ? 'GPS da montagem' : cache.startSource === 'base' ? 'Base: ' + (cache.start?.label || 'cadastrada') : cache.start?.label || (s.base && cache.startSource !== 'free' ? 'Base (rota salva)' : 'Início livre / não informado')}{cache.startFallback ? ' · GPS indisponível' : ''}. Para mudar, escolha o início e recalcule.</p>}
            <p className="small muted" style={{ margin: 0 }}>B = base cadastrada · números = paradas · ▶ = origem da montagem (quando calculada), não localização ao vivo. Sua posição atual aparece na navegação com GPS disponível.</p>
            {cache && !stale && ordered.length > 0 && (
              <div className="row wrap small" style={{ gap: 10 }}>
                <span className="muted" style={{ width: '100%' }}>Os números são a <b>ordem das paradas</b>. “5·3” = parada 5 com 3 pacotes no mesmo endereço.</span>
                <span className="row" style={{ gap: 4 }}><span style={{ width: 12, height: 12, borderRadius: 6, background: '#16a34a' }} /> começa: {addrLine(ordered[0])}</span>
                <span className="row" style={{ gap: 4 }}><span style={{ width: 12, height: 12, borderRadius: 6, background: '#e11d48' }} /> termina: {addrLine(ordered[ordered.length - 1])}</span>
                {s.base && <span className="row" style={{ gap: 4 }}><span style={{ width: 12, height: 12, borderRadius: 6, background: '#1f0b4d', border: '2px solid var(--lime)' }} /> B = base cadastrada (não necessariamente início)</span>}
              </div>
            )}
            <div className="row between wrap" style={{ gap: 8 }}>
              <p className="small muted" style={{ margin: 0 }}>Endereços e tempos: <a href="https://www.geoapify.com/" target="_blank" rel="noreferrer">Powered by Geoapify</a> · © OpenStreetMap</p>
              {cache && ordered.length > 1 && <button className="btn ghost sm" onClick={() => setReportOpen(true)}><Icon name="alert" size={16} /> Reportar problema na rota</button>}
            </div>
            {mapOk === false && <button className="callout info" style={{ border: 0, textAlign: 'left', width: '100%' }} onClick={() => go('perfil/mapa')}><Icon name="download" /><p className="grow">Baixe o mapa de Três Lagoas para usar a rota sem internet.</p><Icon name="right" size={18} /></button>}
          </div>
          <div className="col" id="rota-lista">
            {all.length === 0 ? (
              <Empty title={`Sem entregas ${dayLabel(date).toLowerCase()}`} text="Adicione as entregas e o app desenha a rota mais curta." action={<div className="row wrap"><button className="btn lime sm" onClick={() => go('entregas/lista')}><Icon name="list" size={16} /> Ler lista da rota</button><button className="btn soft sm" onClick={() => go('entregas/nova')}><Icon name="plus" size={16} /> Adicionar entrega</button></div>} />
            ) : (
              <>
                <div className="card">
                  <div className="row between" style={{ marginBottom: 10 }}>
                    <div className="row"><Icon name="pin" size={18} style={{ color: 'var(--brand)' }} /><h3>{!cache || stale ? 'Rota por otimizar' : legacy ? 'Rota salva' : orderChanged ? 'Ordem alterada' : 'Rota otimizada'}</h3>{cache && !stale && !legacy && !orderChanged && <span className="chip lime">{cache.source === 'osrm' ? 'pelas ruas' : 'estimada'}</span>}</div>
                  </div>
                  <div className="grid g4 collapse">
                    <div className="stat"><b>{unitsOf(pending)}</b><span>{unitsOf(pending) !== pending.length ? 'Pacotes' : 'Entregas'}{cache && !stale && nStops !== unitsOf(pending) ? ` · ${nStops} paradas` : ''}</span></div>
                    <div className="stat"><b>{num(totals.km)} km</b><span>Distância</span></div>
                    <div className="stat"><b>{dur(remainingMin)}</b><span>Tempo estimado</span></div>
                    <div className="stat"><b>{brl(fuel)}</b><span>Combustível</span></div>
                  </div>
                  {cache && !stale && startMs && (
                    <div className="row wrap" style={{ gap: 8, marginTop: 10 }}>
                      <span className="chip purple"><Icon name="clock" size={12} /> {isToday ? 'Agora' : 'Saída'} {clock(0, startMs)} → fim ≈ {clock(remainingMin, startMs)}</span>
                      <span className="chip gray">≈ {num(model.stopMin, 1)} min por entrega na porta{model.learned ? ' (aprendido)' : ''}</span>
                      {cache.google && cache.driveMin != null && <span className="chip gray" title="Só o tempo de carro, sem paradas">carro: app {dur(cache.driveMin)} · {cache.google.via || 'Google'} {dur(cache.google.min)} ({num(cache.google.km)} km)</span>}
                      {model.learned && Math.abs(model.driveFactor - 1) > 0.03 && <span className="chip gray">trânsito {model.driveFactor > 1 ? '+' : ''}{Math.round((model.driveFactor - 1) * 100)}% face ao mapa</span>}
                    </div>
                  )}
                  <div className="divider" style={{ margin: '12px 0' }} />
                  <p className="small muted">Ganho previsto <b style={{ color: 'var(--ink)' }}>{brl(revenue)}</b> · lucro ≈ <b style={{ color: 'var(--good)' }}>{brl(revenue - fuel - totals.km * s.maintPerKm)}</b>{totals.trips > 1 ? ` · ${totals.trips} viagens (carro leva ${s.tripCapacity})` : ''}</p>
                  {stale && <p className="small" style={{ color: 'var(--warn)', marginTop: 6 }}>As entregas mudaram: otimize de novo.</p>}
                  {!s.base && <p className="small" style={{ color: 'var(--warn)', marginTop: 6 }}>Sem base definida: hoje a rota parte de onde estiver (GPS). <a href="#perfil/rota">Definir base</a></p>}
                  <div className="row" style={{ marginTop: 12 }}>
                    <button className="btn soft grow" disabled={busy || !pending.length} onClick={() => { if (isManual(date) && hasOrder(ordered)) setAsk('refazer'); else void optimize(refazerGps); }}><Icon name={refazerGps ? 'locate' : 'sparkle'} size={18} /> {busy ? 'Calculando…' : cache && !stale ? (refazerGps ? 'Refazer daqui' : 'Otimizar de novo') : 'Otimizar rota'}</button>
                    <button className="btn lime grow" disabled={busy || !pending.length} onClick={async () => { const a = startAction({ cached: !!cache, stale: !!stale, ordered: hasOrder(ordered) }); if (a === 'perguntar') return setAsk('iniciar'); if (a === 'calcular' && !await optimize()) return; go('rotas/nav'); }}>Iniciar rota <Icon name="play" size={16} /></button>
                  </div>
                  <div className="row wrap" style={{ marginTop: 8, gap: 6 }}>
                    <button className="btn ghost sm grow" disabled={!ordered.length} onClick={() => setStopSheet({ edit: null })}><Icon name="plus" size={16} /> Parada</button>
                    {cache && !stale && <button className="btn ghost sm grow" onClick={() => setShare(true)}><Icon name="share" size={16} /> Compartilhar</button>}
                    <button className="btn ghost sm grow" disabled={!all.length} onClick={() => setClear(true)}><Icon name="trash" size={16} /> Apagar rota</button>
                  </div>
                </div>
                {approx.length > 0 && (
                  <div className="callout info"><Icon name="pin" /><div className="grow"><p><b>{approx.length} com posição aproximada.</b> O mapa conhece a zona, mas não a casa. Confirme antes de sair:</p>
                    <div className="row wrap" style={{ marginTop: 6 }}>{approx.slice(0, 8).map(d => <a key={d.id} className="chip gray" href={'#entregas/editar/' + d.id}>{addrLine(d)}</a>)}</div></div></div>
                )}
                {missing.length > 0 && (
                  <div className="callout warn"><Icon name="alert" /><div className="grow"><p><b>{missing.length} sem ponto no mapa</b> {online ? '(a localizar…)' : '(sem internet)'}. Toque para marcar:</p>
                    <div className="row wrap" style={{ marginTop: 6 }}>{missing.slice(0, 6).map(d => <a key={d.id} className="chip gray" href={'#entregas/editar/' + d.id}>{addrLine(d) || d.customer || 'sem endereço'}</a>)}</div></div></div>
                )}
                <div className="card pad0">
                  <div className="list">
                    {ordered.map((d, i) => (
                      <div key={d.id} style={{ display: 'contents' }}>
                      {slots.filter(x => x.before === i).map(x => <StopRow key={x.stop.id} s={x.stop} onEdit={() => setStopSheet({ edit: x.stop })} />)}
                      <div className="li">
                        <span className="seqn" style={{ ...(d.trip && d.trip > 1 ? { background: TRIP_COLORS[(d.trip - 1) % 5] } : {}), ...(i > 0 && stopNo.get(d.id) === stopNo.get(ordered[i - 1].id) ? { opacity: .55 } : {}) }} title={`Parada ${stopNo.get(d.id)}`}>{stopNo.get(d.id) || i + 1}</span>
                        <a className="col grow" style={{ gap: 0, textDecoration: 'none', color: 'inherit', minWidth: 0 }} href={'#entregas/ver/' + d.id}>
                          <span className="t route-addr">{addrLine(d)}</span>
                          <span className="s">{[d.district, d.customer, d.trip && totals.trips > 1 ? `viagem ${d.trip}` : ''].filter(Boolean).join(' · ')}</span>
                        </a>
                        {(() => { const e = etaOf(d); return e ? <span className="col" style={{ alignItems: 'flex-end', gap: 0, flex: 'none' }}><b className="num small">{e.at}</b><span className="s" style={{ fontSize: '.72rem' }}>{d.legMin != null ? `${Math.max(1, Math.round(d.legMin * model.driveFactor))} min carro` : ''}</span></span> : null; })()}
                        <div className="row" style={{ gap: 2, flex: 'none' }}>
                          <span className="updown"><button className="iconbtn ghost" style={{ width: 34, height: 28 }} aria-label="Subir" disabled={i === 0} onClick={() => swap(ordered, i, i - 1)}><Icon name="up" size={18} /></button>
                          <button className="iconbtn ghost" style={{ width: 34, height: 28 }} aria-label="Descer" disabled={i === ordered.length - 1} onClick={() => swap(ordered, i, i + 1)}><Icon name="down" size={18} /></button></span>
                          <button className="iconbtn ghost" style={{ width: 34, height: 34 }} aria-label="Mais opções desta entrega" onClick={() => setRowAct(d)}><Icon name="more" size={18} /></button>
                        </div>
                      </div>
                      </div>
                    ))}
                    {slots.filter(x => x.before >= ordered.length).map(x => <StopRow key={x.stop.id} s={x.stop} onEdit={() => setStopSheet({ edit: x.stop })} />)}
                    {all.filter(d => d.status !== 'pendente').map(d => (
                      <a key={d.id} className="li" href={'#entregas/ver/' + d.id} style={{ opacity: .65 }}>
                        <span className={'seqn ' + (d.status === 'entregue' ? 'done' : 'fail')}>{d.status === 'entregue' ? <Icon name="check" size={16} /> : '!'}</span>
                        <span className="col grow" style={{ gap: 0 }}><span className="t">{addrLine(d)}</span><span className="s">{d.status === 'entregue' ? `Entregue por ${d.doneBy || '—'}` : d.failReason}</span></span>
                      </a>
                    ))}
                  </div>
                </div>
                {outZone.length > 0 && (
                  <div className="card col">
                    <div className="row between"><b>Fora da zona de hoje · {outZone.length}</b><button className="btn ghost sm" onClick={() => setZone({ mode: 'tudo' })}>Juntar todas</button></div>
                    <p className="small muted">Não entram na rota nem no tempo. Ficam pendentes para quando quiser.</p>
                    <button className="btn soft sm" onClick={async () => { for (const d of outZone) await patch<Delivery>(d.id, { date: tomorrow(), seq: undefined, trip: undefined, legMin: undefined, etaMin: undefined, rescheduledFrom: d.date }); toast(`${outZone.length} entregas passaram para amanhã`, 'ok'); }}><Icon name="calendar" size={16} /> Passar estas {outZone.length} para amanhã</button>
                  </div>
                )}
                <LearnCard runs={runs} model={model} settings={s} />
              </>
            )}
          </div>
        </div>
      </div>
      {modais}
    </>
  );
}

function StopRow({ s, onEdit }: { s: RouteStop; onEdit: () => void }) {
  const t = STOP_TYPES[s.type];
  return (
    <div className="li" style={{ background: 'var(--lime-50)' }}>
      <span className="seqn" style={{ background: 'var(--lime)', color: 'var(--lime-ink)', fontSize: 16 }}>{t.emoji}</span>
      <button className="grow" style={{ display: 'flex', flexDirection: 'column', minWidth: 0, background: 'none', border: 0, padding: 0, textAlign: 'left', font: 'inherit', color: 'inherit', cursor: 'pointer' }} onClick={onEdit}>
        <span className="t">{t.label} · {s.durMin} min</span><span className="s">{s.note || 'Toque para mudar ou tirar'}</span>
      </button>
      <button className="btn soft sm" onClick={() => finishStop(s)}>Feito</button>
    </div>
  );
}

function LearnCard({ runs, model, settings }: { runs: ReturnType<typeof routeRuns>; model: ReturnType<typeof routeModel>; settings: Data['settings'] }) {
  return (
    <div className="card col">
      <div className="row"><span className="badge-ic"><Icon name="chart" size={18} /></span><div className="grow"><h3>O app está aprendendo</h3>
        <p className="small muted">{model.learned
          ? `Com ${model.samples} entregas medidas: ${num(model.stopMin, 1)} min na porta e ${Math.abs(model.driveFactor - 1) < .005 ? 'o carro no mesmo ritmo do mapa' : `o carro ${Math.round(Math.abs(model.driveFactor - 1) * 100)}% mais ${model.driveFactor > 1 ? 'lento' : 'rápido'} que o mapa`}. As próximas rotas já usam isto.`
          : `Ainda medindo (${model.samples}/8 entregas). Basta marcar “Entregue” na hora em cada porta, seguindo a rota otimizada.`}</p></div></div>
      {model.learned && <button className="btn ghost sm" style={{ whiteSpace: 'normal' }} onClick={async () => { await saveSettings(settings, { learnSince: new Date().toISOString() }); toast('Aprendizagem recomeçada: volta a usar os valores de partida.', 'ok'); }}>Tempos estranhos? Recomeçar</button>}
      {runs.length > 0 && (
        <div className="list" style={{ margin: '0 -16px' }}>
          {runs.slice(0, 5).map(r => (
            <div key={r.date + r.who} className="li">
              <span className="grow" style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}><span className="t">{dayLabel(r.date)} · {r.who || '—'}</span><span className="s">{r.n} entregas · previsto {dur(r.predictedMin)} · real {dur(r.actualMin)}</span></span>
              <span className={'chip ' + (Math.abs(r.errPct) <= 0.1 ? 'good' : Math.abs(r.errPct) <= 0.25 ? 'warn' : 'bad')}>{r.errPct >= 0 ? '+' : ''}{Math.round(r.errPct * 100)}%</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

async function swap(list: Delivery[], a: number, b: number) {
  setManual(list[a].date, true); liveWhy('ela mudou a ordem à mão');
  for (const { id, ...p } of swapPatches(list, a, b)) await patch<Delivery>(id, p);
}

const rumoDe = (f: Fix | null) => (f && f.heading != null && !Number.isNaN(f.heading) && (f.speed || 0) > 2 ? f.heading : null);
function NavMode({ stopNo, data, ordered, pins, lines, date, model, slots }: { stopNo: Map<string, number>; data: Data; ordered: Delivery[]; pins: Pin[]; lines: any[]; date: string; model: ReturnType<typeof routeModel>; slots: ReturnType<typeof stopSlots> }) {
  const live = useMemo(() => liveEtas(ordered, model), [ordered, model]);
  const etaAt = (d: Delivery) => { const i = ordered.findIndex(x => x.id === d.id); const m = live.get(d.id); return m == null ? null : clock(m + stopMinutesBefore(slots, i)); };
  const nextStop = slots.find(x => x.before === 0)?.stop || null;
  const summarized = useRef(false);
  const [me, setMe] = useState<LatLng | null>(null); const [fixT, setFixT] = useState(0);
  const [heading, setHeading] = useState(0);
  const [deliver, setDeliver] = useState<Delivery | null>(null);
  const [fail, setFail] = useState<Delivery | null>(null);
  const [inApp, setInApp] = useState(false);
  const [sim, setSim] = useState(false);
  const [voice, setVoiceS] = useState(true);
  const [nav, setNav] = useState<NavRoute | null>(null);
  const [simAlong, setSimAlong] = useState(0);
  const [busy, setBusy] = useState(false);
  const spoken = useRef<Set<string>>(new Set());
  const lastReroute = useRef(0);
  const next = ordered[0];
  const navEpoch = useRef(0), targetRef = useRef<string | null>(null);
  // GPS: só entram leituras de confiança; com sinal fraco a navegação continua, com a última posição boa e um aviso
  const track = useRef<Track>(newTrack()); const [sig, setSig] = useState<Signal>('sem'); const [sigAge, setSigAge] = useState(0); const [gpsErr, setGpsErr] = useState('');
  const ondeRef = useRef<Onde | null>(null), nearRef = useRef<Near | null>(null), offRef = useRef<Off | null>(null), rerouting = useRef(false); const [arrivedId, setArrivedId] = useState('');
  targetRef.current = next?.id || null;
  useEffect(() => () => { navEpoch.current++; speechSynthesis?.cancel?.(); }, []);
  const all = data.deliveries.filter(d => d.date === date);
  const done = all.filter(d => d.status !== 'pendente').length;

  useEffect(() => {
    if (!navigator.geolocation) return;
    const tell = () => { const n = Date.now(); setSig(signal(track.current, n)); setSigAge(track.current.pos ? n - track.current.pos.t : 0); setGpsErr(track.current.err); };
    const id = navigator.geolocation.watchPosition(p => {
      const c = p.coords, f: Fix = { lat: c.latitude, lng: c.longitude, acc: c.accuracy, t: p.timestamp, speed: c.speed, heading: c.heading };
      const r = feed(track.current, f, Date.now(), insideCity); track.current = r.track; tell(); if (r.why !== 'ok') return;
      setMe({ lat: f.lat, lng: f.lng }); setFixT(f.t);
      if (c.heading != null && !Number.isNaN(c.heading) && (c.speed || 0) > 1) setHeading(c.heading);
    }, e => { track.current = failed(track.current, e.code === 1 ? 'negado' : 'erro', Date.now()); tell(); }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 });
    const beat = setInterval(tell, 2000);
    let lock: any = null;
    (navigator as any).wakeLock?.request('screen').then((l: any) => { lock = l; }).catch(() => {});
    return () => { clearInterval(beat); navigator.geolocation.clearWatch(id); lock?.release?.(); speechSynthesis?.cancel?.(); };
  }, []);

  // chegou à porta: guarda a hora (separa o tempo de carro do tempo na porta, para aprender)
  const vague = next?.geo === 'cep' || next?.geo === 'rua'; // ponto aproximado: estar lá não é estar à porta
  useEffect(() => {
    const f = track.current.pos; if (!f || !next || next.lat == null) return;
    const n = arrive(nearRef.current, next.id, metres(f, { lat: next.lat, lng: next.lng! }), f); nearRef.current = n; setArrivedId(n.ok ? next.id : '');
    if (n.ok && !vague && !next.arrivedAt) void patch<Delivery>(next.id, { arrivedAt: new Date(f.t).toISOString() });
  }, [fixT, next?.id]);

  // paragem a seguir (abastecer, comer…): avisa por voz uma vez
  const stopSaid = useRef('');
  useEffect(() => {
    if (nextStop && stopSaid.current !== nextStop.id && (inApp || done > 0)) { stopSaid.current = nextStop.id; speak(`Agora é hora de ${nextStop.type === 'abastecer' ? 'abastecer' : nextStop.type === 'comer' ? 'comer' : 'uma parada'}: ${nextStop.durMin} minutos.`); }
  }, [nextStop?.id, done]);

  // origem: GPS → entrega anterior → base
  const origin = (): LatLng | null => {
    if (me && !sim) return me;
    const prev = all.filter(d => d.status === 'entregue' && d.lat != null).sort((a, b) => (b.doneAt || '').localeCompare(a.doneAt || ''))[0];
    if (prev) return { lat: prev.lat!, lng: prev.lng! };
    return data.settings.base || me;
  };

  const startInApp = async (simulate = false, auto = false) => {
    if (!next || next.lat == null) { stopInApp(); return; }
    const job = ++navEpoch.current, target = next.id, still = () => job === navEpoch.current && targetRef.current === target;
    setInApp(false); setNav(null); setSim(false); speechSynthesis?.cancel?.(); offRef.current = null; setArrivedId('');
    setBusy(true);
    const last = track.current.pos, fresh = last && last.acc <= SURE_ACC && Date.now() - last.t < 8000 ? last : null;
    const fix = simulate ? null : fresh || await fixNow(9000, 10000);
    let o: LatLng | null = simulate ? (data.settings.base || origin()) : usableGps(fix, insideCity) ? { lat: fix!.lat, lng: fix!.lng } : null;
    // acabou de entregar e o GPS falhou (dentro de casa, por exemplo): sai da porta onde estava; o caminho acerta-se quando o sinal voltar
    if (!o && auto) { const d = all.filter(x => x.status !== 'pendente' && x.lat != null && x.doneAt && x.geo !== 'cep' && x.geo !== 'rua').sort((a, b) => b.doneAt!.localeCompare(a.doneAt!))[0]; if (d && Date.now() - +new Date(d.doneAt!) < 5 * 60e3) o = { lat: d.lat!, lng: d.lng! }; else if (last && Date.now() - last.t < 3 * 60e3) o = { lat: last.lat, lng: last.lng }; }
    if (!still()) { if (job === navEpoch.current) setBusy(false); return; }
    if (!o) { stopInApp(); toast(simulate ? 'Sem origem para simular.' : 'GPS atual indisponível ou impreciso. Vá para um lugar aberto e tente de novo. A ordem da rota não mudou.', simulate ? 'info' : 'err'); return; }
    if (!simulate && !me) setMe(o);
    const r = await navRoute(o, { lat: next.lat, lng: next.lng! }, simulate ? [] : lines.map(l => l.coords)); ondeRef.current = null;
    if (!still()) { if (job === navEpoch.current) setBusy(false); return; }
    setBusy(false);
    spoken.current = new Set(); setNav(r); setInApp(true); setSim(simulate); setSimAlong(0);
    const end = ordered[ordered.length - 1];
    const intro = !summarized.current && end ? `Faltam ${ordered.length} entregas, fim previsto às ${etaAt(end) || ''}. ` : '';
    summarized.current = true;
    speak(intro + r.steps[0]?.text + (r.steps[1] ? `. Depois, ${r.steps[1].text.toLowerCase()}` : ''));
  };
  /** Saiu do caminho: calcula outro sem fechar a navegação. Se não der (sem internet), fica o que já tinha. */
  const reroute = async (from: LatLng) => {
    if (rerouting.current || !next || next.lat == null) return; rerouting.current = true; const job = navEpoch.current, target = next.id;
    try { const r = await navRoute(from, { lat: next.lat, lng: next.lng! }); if (job !== navEpoch.current || targetRef.current !== target || !r.online) return; spoken.current = new Set(); offRef.current = null; ondeRef.current = null; setNav(r); speak('Novo caminho. ' + (r.steps[1]?.text || r.steps[0]?.text || '')); }
    finally { rerouting.current = false; }
  };
  const stopInApp = () => { navEpoch.current++; setBusy(false); setInApp(false); setNav(null); setSim(false); speechSynthesis?.cancel?.(); };

  // simulação: anda pela rota a ~45 km/h (acelerado ×4)
  useEffect(() => {
    if (!inApp || !sim || !nav) return;
    let raf = 0; let last = performance.now();
    const total = nav.cum[nav.cum.length - 1];
    const tick = (now: number) => {
      const dt = (now - last) / 1000; last = now;
      setSimAlong(a => Math.min(total, a + dt * 12.5 * 4));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [inApp, sim, nav]);

  // posição do carro + próxima manobra
  let car: { lat: number; lng: number; bearing: number } | null = null;
  let onLine = false, along = 0, remain = 0, stepIdx = 0, toStep = 0;
  if (inApp && nav) {
    if (sim) { const pa = pointAt(nav, simAlong); car = { ...pa.p, bearing: pa.bearing }; along = simAlong; }
    else if (me) { const pr = project(nav, { ...me, t: fixT, rumo: rumoDe(track.current.pos) }, ondeRef.current); along = pr.along; onLine = (nav.online || !!nav.salva) && pr.off < 25; const pa = pointAt(nav, along + 5); car = { ...me, bearing: heading || pa.bearing }; }
    const total = nav.cum[nav.cum.length - 1];
    remain = Math.max(0, total - along);
    const alongs = nav.steps.map(st => stepAlong(nav, st));
    stepIdx = alongs.findIndex((a, i) => i > 0 && a > along + 8);
    if (stepIdx < 0) stepIdx = nav.steps.length - 1;
    toStep = Math.max(0, alongs[stepIdx] - along);
  }
  const v3 = useVisual3d();
  const step = nav?.steps[stepIdx]; const here = sim ? !!nav && remain < 35 : !!next && arrivedId === next.id;
  const weak = !sim && sig !== 'bom';

  // voz, chegada e recalcular rota
  useEffect(() => {
    if (!inApp || !nav || !step || (!sim && !me)) return;
    const key = stepIdx + ':' + step.text;
    if (toStep < 220 && toStep > 60 && !spoken.current.has(key + 'far')) { spoken.current.add(key + 'far'); speak(`Em ${fmtDist(toStep)}, ${step.text.toLowerCase()}`); }
    if (toStep <= 45 && !spoken.current.has(key + 'near')) { spoken.current.add(key + 'near'); speak(step.text); }
    if (here && !spoken.current.has('arrive')) { spoken.current.add('arrive'); speak(vague ? `Você está na região. Procure o número ${next?.number || 'na etiqueta'}.` : 'Você chegou à entrega. Toque em entregue quando terminar.'); }
    const f = track.current.pos;
    if (!sim && f && !here) {
      const pj = project(nav, { ...f, rumo: rumoDe(f) }, ondeRef.current); ondeRef.current = { along: pj.along, t: f.t }; offRef.current = offRoute(offRef.current, pj.off, f);
      if (offRef.current.go && navigator.onLine && Date.now() - lastReroute.current > 15000) { lastReroute.current = Date.now(); toast('Você saiu do caminho. Procurando outro…', 'info'); void reroute(f); }
    }
  }, [simAlong, fixT, inApp, arrivedId]);

  // quando a entrega muda (marcada), recalcula para a próxima
  useEffect(() => { if (inApp && next) void startInApp(sim, true); else if (inApp && !next) stopInApp(); }, [next?.id]);

  const distNext = me && sig !== 'sem' && next ? haversine(me, { lat: next.lat!, lng: next.lng! }) : null;
  const links = next ? navLinks({ lat: next.lat!, lng: next.lng! }, undefined, next) : null;
  const some = v3 && inApp && remain < 40 ? next?.id : ''; const pinsNav = useMemo(() => (some ? pins.filter(p => p.id !== some) : pins), [pins, some]);
  const trecho = Math.round(along / 12) * 12;
  const navLines = useMemo(() => { if (!inApp || !nav) return lines; if (!v3 || trecho < 8) return [{ coords: nav.coords, color: v3 ? '#6b21d6' : '#1d9bf0' }]; const k = nav.cum.findIndex(c => c > trecho), i = k < 0 ? nav.coords.length - 1 : k, q = pointAt(nav, trecho).p, c: [number, number] = [q.lng, q.lat]; return [{ coords: [...nav.coords.slice(0, i), c], color: '#8fcf06' }, { coords: [c, ...nav.coords.slice(i)], color: '#6b21d6' }]; }, [inApp, nav, v3, trecho, lines]);
  const info3d: Info3D | null = v3 && inApp && nav ? { trilho: nav, along: sim ? simAlong : onLine ? along : undefined, margem: track.current.pos?.acc, chegou: here, destino: next ? { lat: next.lat!, lng: next.lng! } : null, curva: step && step.type !== 'arrive' && step.modifier !== 'straight' ? { lng: step.loc[0], lat: step.loc[1], rumo: pointAt(nav, along + toStep + 14).bearing, m: toStep } : null } : null;
  const arrowFor = (s?: Step) => !s ? 'nav' : s.type === 'arrive' ? 'flag' : /left/.test(s.modifier) ? 'left' : /right/.test(s.modifier) ? 'right' : s.modifier === 'uturn' ? 'undo' : 'up';

  const [avisa, setAvisa] = useState(false);
  const nova = useNovo(), folha = useRef<FolhaRef>(null), [tapa, setTapa] = useState(300);
  useEffect(() => { if (nova && inApp) folha.current?.vai('baixa'); }, [nova, inApp]);
  const folga = useMemo(() => folgaDe(130, tapa), [tapa]);
  if (nova) {
    const waze = usaWaze(), pacotesAqui = next ? ordered.filter(d => stopNo.get(d.id) === stopNo.get(next.id)).reduce((n, d) => n + (d.packages || 1), 0) : 0;
    const falta = (remain / 1000 / data.settings.speedKmh) * 60 * model.driveFactor + 1;
    return (
      <div className={'rota-nova nav' + (inApp ? ' andando' : '')}>
        <h1 className="sr-only">Navegação</h1>
        <MapView className="cheio" pins={pinsNav} lines={navLines} follow={inApp ? null : me} car={car} carDim={weak} info3d={info3d} followCar={inApp} folga={folga} fitKey={'nav:' + (next?.id || 'fim') + ':' + inApp} onPin={id => id !== 'base' && id !== 'start' && go('entregas/ver/' + id)} />
        <div className="rn-topo">
          <div className="nv-linha"><button className="iconbtn" aria-label="Voltar à rota" onClick={() => { stopInApp(); go('rotas'); }}><Icon name="left" size={22} /></button>
            <div className="nv-prog" role="img" aria-label={`${done} de ${all.length} feitas`}><i style={{ width: `${all.length ? done / all.length * 100 : 0}%` }} /><span>{done} de {all.length}</span></div>
            <button className="iconbtn" aria-label="Falar com o B2-Bot" onClick={() => abreAjudante()}><Icon name="mic" size={21} /></button>
            {inApp && <button className="iconbtn" aria-label={voice ? 'Desligar voz' : 'Ligar voz'} onClick={() => { setVoice(!voice); setVoiceS(!voice); }}><Icon name={voice ? 'volume' : 'mute'} size={20} /></button>}</div>
          {inApp && step && <div className={'nv-curva' + (here ? ' chegou' : '')} role="status" aria-live="polite" key={stepIdx + (here ? 'c' : '')}><span><Icon name={here ? 'flag' : arrowFor(step)} size={34} stroke={2.8} /></span><div><b>{here ? (vague ? 'Você está na região' : 'Chegou!') : (weak ? '≈ ' : '') + fmtDist(toStep)}</b><i>{here ? addrLine(next!) : step.type === 'arrive' ? `Destino: ${addrLine(next!)}` : step.text}</i></div></div>}
          {inApp && weak && <div className="nv-fraco" role="status"><Icon name="locate" size={17} /><span>{gpsErr === 'negado' ? 'Localização desligada. Ative nas configurações do celular.' : sig === 'sem' ? `Sem GPS${sigAge > 60000 ? ` há ${Math.round(sigAge / 60000)} min` : ''}. Siga pelo endereço; volto a guiar quando o sinal voltar.` : 'GPS fraco. O carro está na última posição boa.'}</span></div>}
        </div>
        <Folha ref={folha} baixa={next ? (inApp ? 214 : 272) + (next.lugar && (here || !inApp) ? 44 : 0) : 300} aoMudar={(a, px) => { if (a !== 'cheia') setTapa(px); }} cabeca={next ? (
          <div className="rn-esc" key={next.id}>
            <div className="rn-esc-l"><span className="pr-n g">{stopNo.get(next.id) || 1}</span><div className="grow"><b className="rn-m">{addrLine(next)}</b><span>{inApp && nav ? <><b className="num nv-km">{fmtDist(remain)}</b> · {dur(falta)} · chega ≈ {clock(falta)}{sim ? ' · simulação' : ''}{nav.salva ? ' · rota salva (sem internet)' : !nav.online ? ' · sem internet' : ''}</> : [next.district, next.customer, etaAt(next) && `chega ≈ ${etaAt(next)}`].filter(Boolean).join(' · ')}</span></div>{inApp ? <button className="btn soft sm" onClick={stopInApp}>Sair</button> : next.number && <div className="rn-casa"><small>{pacotesAqui > 1 ? `${pacotesAqui} pacotes` : 'número'}</small><b className="num">{next.number}</b></div>}</div>
            {(here || !inApp) && <><NoCarro d={next} /><NaPorta d={next} /></>}
            {!inApp && waze && <div className="rn-cta"><a className="btn purple rn-ir" href={links!.waze} target="_blank" rel="noreferrer" onClick={() => contaIda(true)}><Icon name="nav" size={20} /> Abrir no Waze</a><button className="btn soft rn-ot" disabled={busy} onClick={() => { contaIda(false); void startInApp(false); }}>{busy ? 'Calculando…' : 'Ir pelo app'}</button></div>}
            {!inApp && !waze && <div className="rn-cta"><button className="btn purple rn-ir" disabled={busy} onClick={() => startInApp(false)}><Icon name="nav" size={20} /> {busy ? 'Calculando…' : 'Me leva até lá'}</button><button className="btn soft rn-ot" disabled={busy} onClick={() => startInApp(true)}><Icon name="play" size={18} /> Simular</button></div>}
            <div className="rn-esc-b"><button className="btn soft" onClick={() => setFail(next)}><Icon name="x" size={18} /> Não deu</button><button className={'btn lime grow' + (here ? ' brilha' : '')} onClick={() => setDeliver(next)}><Icon name="check" size={20} /> Entregue</button></div>
          </div>
        ) : <div className="nv-fim"><img src={mascot()} alt="" /><div><b className="rn-g">Rota concluída!</b><span>{done} {done === 1 ? 'entrega feita' : 'entregas feitas'}.</span></div></div>}>
          {next ? <>
            {next.notes && <p className="rn-nota" style={{ margin: '0 16px 10px' }}>{next.notes}</p>}
            <div className="rn-esc-c" style={{ margin: '0 16px 6px' }}>{(inApp || !waze) && <a href={links!.waze} target="_blank" rel="noreferrer" onClick={() => contaIda(true)}><Icon name="nav" size={16} /> Waze</a>}<a href={links!.google} target="_blank" rel="noreferrer"><Icon name="pin" size={16} /> Maps</a>{next.phone && <a href={telLink(next.phone)}><Icon name="phone" size={16} /> Ligar</a>}<button aria-label="Avisar clientes no WhatsApp" onClick={() => setAvisa(true)}><WhatsIcon size={18} /> Avisar</button></div>
            {(() => { const ap = confirmApp(next, data.suppliers); return ap ? <a className="btn soft" style={{ margin: '0 16px 8px' }} href={ap.url}><Icon name="check" size={16} /> Abrir app {ap.name}</a> : null; })()}
            {nextStop && <><StopRow s={nextStop} onEdit={() => go('rotas')} />{nextStop.type !== 'livre' && <a className="btn soft sm" style={{ margin: '8px 16px' }} href={`https://www.google.com/maps/search/${encodeURIComponent(nextStop.type === 'abastecer' ? 'posto de combustível' : 'restaurante')}/@${(me || origin() || { lat: -20.7849, lng: -51.7007 }).lat},${(me || origin() || { lat: -20.7849, lng: -51.7007 }).lng},15z`} target="_blank" rel="noreferrer"><Icon name="search" size={16} /> {nextStop.type === 'abastecer' ? 'Postos perto' : 'Onde comer perto'}</a>}</>}
            <div className="pr-lista">{ordered.slice(1).map((d, i) => <a key={d.id} className="pr pr-toca" style={{ textDecoration: 'none' }} href={'#entregas/ver/' + d.id}><span className="pr-n">{stopNo.get(d.id) || i + 2}</span><span className="pr-t"><b><Morada d={d} /></b><span>{[d.district, d.customer].filter(Boolean).join(' · ')}</span></span>{etaAt(d) && <b className="pr-h num">{etaAt(d)}</b>}</a>)}</div>
          </> : <div className="rn-vazio">{data.settings.base && <a className="btn lime" href={navLinks(data.settings.base).waze} target="_blank" rel="noreferrer"><Icon name="home" size={18} /> Voltar à base</a>}<button className="btn lime" onClick={() => go('inicio/fechar')}><Icon name="flag" size={18} /> Fechar o dia</button></div>}
        </Folha>
        <Avisar open={avisa} onClose={() => setAvisa(false)} paradas={ordered.map((d, i) => { const m = live.get(d.id); return { d, min: m == null ? null : m + stopMinutesBefore(slots, i) }; })} />
        <DeliverSheet d={deliver} app={confirmApp(deliver, data.suppliers)} pay={deliver ? payFor(deliver, data) : 0} open={!!deliver} onClose={() => setDeliver(null)} />
        <FailSheet d={fail} open={!!fail} onClose={() => setFail(null)} />
      </div>
    );
  }

  return (
    <>
      <TopBar title={`Rota · ${done}/${all.length}`} backTo="rotas" right={<span className="chip lime">{ordered.length} faltam</span>} />
      <div className="page wide" style={{ maxWidth: 1400 }}>
        <Bar pct={all.length ? done / all.length : 0} />
        <div className="two-col">
          <MapView className={inApp ? 'navfull' : 'navmap'} pins={pinsNav} lines={navLines} follow={inApp ? null : me} car={car} carDim={weak} info3d={info3d} followCar={inApp}
            fitKey={'nav:' + (next?.id || 'fim') + ':' + inApp} onPin={id => id !== 'base' && id !== 'start' && go('entregas/ver/' + id)}>
            {inApp && step && (
              <div className="navbar" role="status" aria-live="polite">
                <span className="arrow"><Icon name={arrowFor(step)} size={28} stroke={2.6} /></span>
                <div style={{ minWidth: 0 }}><b>{here ? (vague ? 'Você está na região' : 'Chegou!') : (weak ? '≈ ' : '') + fmtDist(toStep)}</b><span>{here ? addrLine(next!) : step.type === 'arrive' ? `Destino: ${addrLine(next!)}` : step.text}</span></div>
              </div>
            )}
            {inApp && weak && <div className="navweak" role="status"><Icon name="locate" size={16} /><span>{gpsErr === 'negado' ? 'Localização desligada. Ative nas configurações do celular.' : sig === 'sem' ? `Sem GPS${sigAge > 60000 ? ` há ${Math.round(sigAge / 60000)} min` : ''}. Siga pelo endereço; volto a guiar quando o sinal voltar.` : 'GPS fraco. O carro está na última posição boa.'}</span></div>}
            {inApp && nav && (
              <div className="navbottom">
                <div className="grow" style={{ minWidth: 0 }}>
                  <b className="num">{fmtDist(remain)}</b> <span className="small muted">· {dur((remain / 1000 / data.settings.speedKmh) * 60 * model.driveFactor + 1)} · chega ≈ {clock((remain / 1000 / data.settings.speedKmh) * 60 * model.driveFactor + 1)}{sim ? ' · simulação' : ''}{nav.salva ? ' · rota salva (sem internet)' : !nav.online ? ' · sem internet' : ''}</span>
                </div>
                <button className="iconbtn" aria-label={voice ? 'Desligar voz' : 'Ligar voz'} onClick={() => { setVoice(!voice); setVoiceS(!voice); }}><Icon name={voice ? 'bell' : 'x'} size={18} /></button>
                <button className="btn line sm" onClick={stopInApp}>Sair</button>
              </div>
            )}
          </MapView>
          <div className="col">
            <p className="small muted" role="status" style={{ margin: 0 }}>B = base · números = paradas · {sim ? 'veículo simulado (não é GPS real)' : me ? (weak ? 'GPS fraco: mostrando a última posição boa' : inApp && car ? 'veículo = sua posição atual (GPS)' : 'ponto azul = sua posição atual (GPS)') : 'À espera do GPS'}</p>
            {nextStop && (
              <div className="card col" style={{ borderColor: 'var(--lime-600)', background: 'var(--lime-50)' }}>
                <div className="row"><span style={{ fontSize: 30 }}>{STOP_TYPES[nextStop.type].emoji}</span>
                  <div className="grow"><h3>Agora: {STOP_TYPES[nextStop.type].label}</h3><p className="small muted">{nextStop.durMin} min{nextStop.note ? ` · ${nextStop.note}` : ''} · os horários seguintes já contam com isto</p></div></div>
                <div className="row wrap">
                  {nextStop.type !== 'livre' && <a className="btn soft sm grow" href={`https://www.google.com/maps/search/${encodeURIComponent(nextStop.type === 'abastecer' ? 'posto de combustível' : 'restaurante')}/@${(me || origin() || { lat: -20.7849, lng: -51.7007 }).lat},${(me || origin() || { lat: -20.7849, lng: -51.7007 }).lng},15z`} target="_blank" rel="noreferrer"><Icon name="search" size={16} /> {nextStop.type === 'abastecer' ? 'Postos perto' : 'Onde comer perto'}</a>}
                  <button className="btn lime sm grow" onClick={() => finishStop(nextStop)}><Icon name="check" size={16} /> Feito</button>
                </div>
              </div>
            )}
            {next ? (
              <div className="nowcard">
                <div className="row between"><span className="eyebrow" style={{ color: '#cbb8ff' }}>Próxima · nº {all.length - ordered.length + 1}{etaAt(next) ? ` · chega ≈ ${etaAt(next)}` : ''}</span>{distNext != null && <span className="chip lime">{num(distNext * data.settings.detour)} km</span>}</div>
                <div className="addr">{addrLine(next)}</div>
                <p style={{ color: '#d9ccff' }}>{[next.district, next.customer, next.product].filter(Boolean).join(' · ')}</p>
                {next.notes && <p className="small" style={{ background: 'rgba(255,255,255,.1)', padding: 8, borderRadius: 10 }}>📝 {next.notes}</p>}
                {!inApp && (
                  <div className="row">
                    <button className="btn lime grow" disabled={busy} onClick={() => startInApp(false)}><Icon name="nav" size={18} /> {busy ? 'Calculando…' : 'Navegar no app'}</button>
                    <button className="btn line sm" disabled={busy} onClick={() => startInApp(true)} title="Ver o percurso animado"><Icon name="play" size={16} /> Simular</button>
                  </div>
                )}
                <div className="actions4">
                  <a className="actbtn" href={links!.waze} target="_blank" rel="noreferrer"><Icon name="nav" size={20} /> Waze</a>
                  <a className="actbtn" href={links!.google} target="_blank" rel="noreferrer"><Icon name="pin" size={20} /> Maps</a>
                  {next.phone ? <a className="actbtn" href={telLink(next.phone)}><Icon name="phone" size={20} /> Ligar</a> : <span className="actbtn" style={{ opacity: .4 }}><Icon name="phone" size={20} /> Ligar</span>}
                  {next.phone ? <a className="actbtn wa" href={`${waLink(next.phone)}?text=${encodeURIComponent(waMessage(next))}`} target="_blank" rel="noreferrer"><WhatsIcon size={20} /> WhatsApp</a> : <span className="actbtn" style={{ opacity: .4 }}><WhatsIcon size={20} /> WhatsApp</span>}
                </div>
                {(() => { const ap = confirmApp(next, data.suppliers); return ap ? <a className="btn line sm" href={ap.url}><Icon name="check" size={16} /> Abrir app {ap.name}</a> : null; })()}
                <div className="row">
                  <button className="btn line grow" onClick={() => setFail(next)}><Icon name="x" size={18} /> Não entregue</button>
                  <button className="btn lime grow lg" onClick={() => setDeliver(next)}><Icon name="check" /> Entregue</button>
                </div>
              </div>
            ) : (
              <div className="nowcard" style={{ alignItems: 'center', textAlign: 'center' }}>
                <img src={mascot()} alt="" style={{ width: 120, height: 150, objectFit: 'cover', objectPosition: 'top', borderRadius: 20 }} />
                <div className="addr">Rota concluída! 🎉</div>
                <p style={{ color: '#d9ccff' }}>{done} entregas feitas. {data.settings.base && data.settings.endAtBase ? 'Hora de voltar à base.' : ''}</p>
                {data.settings.base && <a className="btn lime" href={navLinks(data.settings.base).waze} target="_blank" rel="noreferrer"><Icon name="home" size={18} /> Voltar à base (Waze)</a>}
                <button className="btn line" onClick={() => go('inicio/fechar')}>Terminar o dia no Início</button>
              </div>
            )}
            {ordered.length > 1 && (
              <div className="card pad0">
                <div className="list">
                  {ordered.slice(1, 8).map((d, i) => (
                    <a key={d.id} className="li" href={'#entregas/ver/' + d.id}>
                      <span className="seqn">{all.length - ordered.length + i + 2}</span>
                      <span className="col grow" style={{ gap: 0, minWidth: 0 }}><span className="t">{addrLine(d)}</span><span className="s">{[d.district, d.customer].filter(Boolean).join(' · ')}</span></span>
                      {etaAt(d) && <b className="num small" style={{ flex: 'none' }}>{etaAt(d)}</b>}
                    </a>
                  ))}
                  {ordered.length > 8 && <div className="li muted small">+ {ordered.length - 8} entregas</div>}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
      <DeliverSheet d={deliver} app={confirmApp(deliver, data.suppliers)} pay={deliver ? payFor(deliver, data) : 0} open={!!deliver} onClose={() => setDeliver(null)} />
      <FailSheet d={fail} open={!!fail} onClose={() => setFail(null)} />
    </>
  );
}

const PROBLEMS = [
  ['vai-e-volta', 'Vai e volta / ordem estranha'],
  ['caminho-longo', 'Caminho mais longo que o normal'],
  ['pino-errado', 'Pino no lugar errado'],
  ['tempo-errado', 'Tempo muito diferente do real'],
  ['outro', 'Outro'],
] as const;

function ReportSheet({ open, onClose, snap }: { open: boolean; onClose: () => void; snap: () => Parameters<typeof manualReport>[0] }) {
  const [probs, setProbs] = useState<string[]>([]);
  const [txt, setTxt] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setProbs([]); setTxt(''); } }, [open]);
  const send = async () => {
    setBusy(true);
    const ok = await manualReport(snap(), probs, txt);
    setBusy(false); onClose();
    toast(ok ? 'Obrigado! O problema foi enviado para melhorarmos as rotas.' : 'Ainda não foi enviado. Ficou salvo neste aparelho e tento de novo quando a internet voltar ou ao abrir o app.', ok ? 'ok' : 'info');
  };
  return (
    <Sheet open={open} onClose={onClose} title="Reportar problema na rota">
      <div className="col" style={{ gap: 10 }}>
        <p className="small muted" style={{ margin: 0 }}>O que aconteceu? Envia a ordem das paradas e os pontos no mapa para analisarmos e corrigirmos numa próxima versão.</p>
        {PROBLEMS.map(([k, t]) => (
          <label key={k} className="row" style={{ gap: 10, cursor: 'pointer' }}>
            <input type="checkbox" checked={probs.includes(k)} onChange={e => setProbs(e.target.checked ? [...probs, k] : probs.filter(x => x !== k))} style={{ width: 20, height: 20, accentColor: 'var(--brand)' }} />
            <span>{t}</span>
          </label>
        ))}
        <textarea id="report-txt" className="input" rows={3} placeholder="Ex.: da parada 7 foi para o outro lado da cidade e voltou para a 9" value={txt} onChange={e => setTxt(e.target.value)} />
        <p className="tiny muted" style={{ margin: 0 }}>Vão os endereços (rua, número, bairro) e as coordenadas. Não vão nomes de clientes, telefones nem fotos.</p>
        <a className="small" href="#perfil/ajuda" onClick={onClose}>Outro problema ou sugestão sobre o app?</a>
        <button className="btn lime lg block" disabled={busy || (!probs.length && txt.trim().length < 3)} onClick={send}>{busy ? 'Enviando…' : 'Enviar relatório'}</button>
      </div>
    </Sheet>
  );
}

// setinha que avisa que há mais conteúdo por baixo do mapa (some quando a pessoa desce)
function ScrollHint() {
  const [show, setShow] = useState(true);
  useEffect(() => {
    const f = () => { if (window.scrollY > 80) setShow(false); };
    addEventListener('scroll', f, { passive: true }); return () => removeEventListener('scroll', f);
  }, []);
  if (!show) return null;
  return (
    <button className="scroll-hint" onClick={() => { document.getElementById('rota-lista')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); setShow(false); }} aria-label="Descer para a lista da rota">
      <span>Ver a rota</span><Icon name="down" size={18} />
    </button>
  );
}



















