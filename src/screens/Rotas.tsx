import { useEffect, useMemo, useState } from 'react';
import { Icon, WhatsIcon } from '../components/Icon';
import { MapView, type Pin } from '../components/MapView';
import { Empty, TopBar, Bar } from '../components/ui';
import { DeliverSheet, FailSheet, addrLine, waMessage } from '../components/DeliveryParts';
import { type Data, type useRoute as UR, go, toast, useOnline } from '../lib/store';
import { db, getSession, patch, type Delivery, type LatLng } from '../lib/db';
import { brl, dur, num, today, tomorrow, dayLabel, telLink, waLink } from '../lib/format';
import { fuelPerKm, payFor } from '../lib/calc';
import { haversine, navLinks, osrmRoute, planRoutes } from '../lib/geo';
import { offlineStatus } from '../lib/mapOffline';

interface Cached { at: string; source: 'osrm' | 'estimativa'; trips: { ids: string[]; coords: [number, number][]; km: number; min: number }[]; sig: string }
const TRIP_COLORS = ['#6b21d6', '#0ea5e9', '#e11d48', '#f59e0b', '#16a34a'];

export default function Rotas({ data, route }: { data: Data; route: ReturnType<typeof UR> }) {
  const [date, setDate] = useState(today());
  const online = useOnline();
  const s = data.settings;
  const all = data.deliveries.filter(d => d.date === date);
  const located = all.filter(d => d.lat != null && d.lng != null);
  const missing = all.filter(d => d.lat == null && d.status === 'pendente');
  const pending = located.filter(d => d.status === 'pendente');
  const ordered = [...pending].sort((a, b) => (a.trip ?? 99) - (b.trip ?? 99) || (a.seq ?? 999) - (b.seq ?? 999));
  const sig = located.map(d => d.id + d.lat!.toFixed(5)).sort().join('|') + (s.base ? s.base.lat.toFixed(5) : '');
  const key = `route:${getSession()?.teamId}:${date}`;
  const [cache, setCache] = useState<Cached | null>(null);
  const [busy, setBusy] = useState(false);
  const [mapOk, setMapOk] = useState<boolean | null>(null);
  const navMode = route.sub === 'nav';

  useEffect(() => { db.meta.get(key).then(r => setCache(r?.value ?? null)); }, [key]);
  useEffect(() => { offlineStatus().then(st => setMapOk(!!st)); }, []);

  const optimize = async () => {
    if (!pending.length) return;
    setBusy(true);
    try {
      const plan = await planRoutes(pending.map(d => ({ id: d.id, lat: d.lat!, lng: d.lng!, packages: d.packages || 1 })), {
        base: s.base, returnToBase: s.endAtBase, capacity: s.tripCapacity, detour: s.detour, speedKmh: s.speedKmh, stopMin: s.stopMin,
      });
      let seq = 0;
      const trips: Cached['trips'] = [];
      for (let ti = 0; ti < plan.trips.length; ti++) {
        const t = plan.trips[ti];
        for (const id of t.stops) await patch<Delivery>(id, { seq: seq++, trip: ti + 1 });
        const pts: LatLng[] = [plan.start, ...t.stops.map(id => { const d = pending.find(x => x.id === id)!; return { lat: d.lat!, lng: d.lng! }; })];
        const closed = s.endAtBase || ti < plan.trips.length - 1;
        if (closed && s.base) pts.push(s.base);
        const geo = await osrmRoute(pts);
        trips.push({ ids: t.stops, coords: geo?.coords || pts.map(p => [p.lng, p.lat]), km: geo?.km ?? t.km, min: (geo?.min ?? t.driveMin) + t.stopMin });
      }
      const c: Cached = { at: new Date().toISOString(), source: plan.source, trips, sig };
      await db.meta.put({ key, value: c });
      setCache(c);
      toast(plan.source === 'osrm' ? 'Rota otimizada pelas ruas ✨' : 'Rota otimizada (estimativa, sem internet)', plan.source === 'osrm' ? 'ok' : 'info');
    } catch (e) {
      toast('Não consegui otimizar agora. Tente de novo.', 'err');
    } finally { setBusy(false); }
  };

  const stale = cache && cache.sig !== sig;
  const totals = useMemo(() => {
    if (cache && !stale) return { km: cache.trips.reduce((a, t) => a + t.km, 0), min: cache.trips.reduce((a, t) => a + t.min, 0), trips: cache.trips.length };
    // estimativa rápida em linha reta
    let km = 0; let prev: LatLng | null = s.base;
    for (const d of ordered) { const p = { lat: d.lat!, lng: d.lng! }; if (prev) km += haversine(prev, p) * s.detour; prev = p; }
    if (s.endAtBase && s.base && prev) km += haversine(prev, s.base) * s.detour;
    return { km, min: (km / s.speedKmh) * 60 + ordered.length * s.stopMin, trips: Math.max(1, Math.ceil(ordered.reduce((a, d) => a + (d.packages || 1), 0) / s.tripCapacity)) };
  }, [cache, stale, ordered, s]);
  const fuel = totals.km * fuelPerKm(data);
  const revenue = pending.reduce((a, d) => a + payFor(d, data), 0);

  const pins: Pin[] = useMemo(() => {
    const out: Pin[] = [];
    if (s.base) out.push({ id: 'base', lat: s.base.lat, lng: s.base.lng, label: 'B', cls: 'base', title: 'Base: ' + s.base.label });
    located.forEach(d => {
      const i = ordered.findIndex(x => x.id === d.id);
      out.push({ id: d.id, lat: d.lat!, lng: d.lng!, label: d.status === 'entregue' ? '✓' : d.status === 'falhou' ? '!' : String(i + 1), cls: d.status === 'entregue' ? 'done' : d.status === 'falhou' ? 'fail' : navMode && i === 0 ? 'next' : '', title: addrLine(d) });
    });
    return out;
  }, [located, ordered, s.base, navMode]);

  const lines = useMemo(() => {
    if (cache && !stale) return cache.trips.map((t, i) => ({ coords: t.coords, color: TRIP_COLORS[i % TRIP_COLORS.length], dashed: cache.source !== 'osrm' }));
    if (!ordered.length) return [];
    const pts: [number, number][] = [];
    if (s.base) pts.push([s.base.lng, s.base.lat]);
    ordered.forEach(d => pts.push([d.lng!, d.lat!]));
    return [{ coords: pts, color: '#9b8ac9', dashed: true }];
  }, [cache, stale, ordered, s.base]);

  if (navMode) return <NavMode data={data} ordered={ordered} pins={pins} lines={lines} date={date} />;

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
            <MapView className="tall" pins={pins} lines={lines} fitKey={date + ':' + pins.length + ':' + (cache?.at || '')} onPin={id => id !== 'base' && go('entregas/ver/' + id)} />
            {mapOk === false && <button className="callout info" style={{ border: 0, textAlign: 'left', width: '100%' }} onClick={() => go('perfil/mapa')}><Icon name="download" /><p className="grow">Baixe o mapa de Três Lagoas para usar a rota sem internet.</p><Icon name="right" size={18} /></button>}
          </div>
          <div className="col">
            {all.length === 0 ? (
              <Empty title={`Sem entregas ${dayLabel(date).toLowerCase()}`} text="Adicione as entregas e o app desenha a rota mais curta." action={<button className="btn lime sm" onClick={() => go('entregas/nova')}><Icon name="plus" size={16} /> Adicionar entrega</button>} />
            ) : (
              <>
                <div className="card">
                  <div className="row between" style={{ marginBottom: 10 }}>
                    <div className="row"><Icon name="pin" size={18} style={{ color: 'var(--brand)' }} /><h3>{cache && !stale ? 'Rota otimizada' : 'Rota por otimizar'}</h3>{cache && !stale && <span className="chip lime">{cache.source === 'osrm' ? 'pelas ruas' : 'estimada'}</span>}</div>
                  </div>
                  <div className="grid g4 collapse">
                    <div className="stat"><b>{pending.length}</b><span>Entregas</span></div>
                    <div className="stat"><b>{num(totals.km)} km</b><span>Distância</span></div>
                    <div className="stat"><b>{dur(totals.min)}</b><span>Tempo estimado</span></div>
                    <div className="stat"><b>{brl(fuel)}</b><span>Combustível</span></div>
                  </div>
                  <div className="divider" style={{ margin: '12px 0' }} />
                  <p className="small muted">Ganho previsto <b style={{ color: 'var(--ink)' }}>{brl(revenue)}</b> · lucro ≈ <b style={{ color: 'var(--good)' }}>{brl(revenue - fuel - totals.km * s.maintPerKm)}</b>{totals.trips > 1 ? ` · ${totals.trips} viagens (carro leva ${s.tripCapacity})` : ''}</p>
                  {stale && <p className="small" style={{ color: 'var(--warn)', marginTop: 6 }}>As entregas mudaram: otimize de novo.</p>}
                  {!s.base && <p className="small" style={{ color: 'var(--warn)', marginTop: 6 }}>Sem ponto de partida definido: a rota começa pela entrega mais afastada. <a href="#perfil/rota">Definir base</a></p>}
                  <div className="row" style={{ marginTop: 12 }}>
                    <button className="btn soft grow" disabled={busy || !pending.length} onClick={optimize}><Icon name="sparkle" size={18} /> {busy ? 'A calcular…' : cache && !stale ? 'Otimizar de novo' : 'Otimizar rota'}</button>
                    <button className="btn lime grow" disabled={!pending.length} onClick={async () => { if (!cache || stale) await optimize(); go('rotas/nav'); }}>Iniciar rota <Icon name="play" size={16} /></button>
                  </div>
                </div>
                {missing.length > 0 && (
                  <div className="callout warn"><Icon name="alert" /><div className="grow"><p><b>{missing.length} sem ponto no mapa</b> {online ? '(a localizar…)' : '(sem internet)'}. Toque para marcar:</p>
                    <div className="row wrap" style={{ marginTop: 6 }}>{missing.slice(0, 6).map(d => <a key={d.id} className="chip gray" href={'#entregas/editar/' + d.id}>{addrLine(d) || d.customer || 'sem morada'}</a>)}</div></div></div>
                )}
                <div className="card pad0">
                  <div className="list">
                    {ordered.map((d, i) => (
                      <div key={d.id} className="li">
                        <span className="seqn" style={d.trip && d.trip > 1 ? { background: TRIP_COLORS[(d.trip - 1) % 5] } : undefined}>{i + 1}</span>
                        <a className="col grow" style={{ gap: 0, textDecoration: 'none', color: 'inherit', minWidth: 0 }} href={'#entregas/ver/' + d.id}>
                          <span className="t">{addrLine(d)}</span>
                          <span className="s">{[d.district, d.customer, d.trip && totals.trips > 1 ? `viagem ${d.trip}` : ''].filter(Boolean).join(' · ')}</span>
                        </a>
                        <div className="row" style={{ gap: 4 }}>
                          <button className="iconbtn ghost" style={{ width: 34, height: 34 }} aria-label="Subir" disabled={i === 0} onClick={() => swap(ordered, i, i - 1)}><Icon name="up" size={18} /></button>
                          <button className="iconbtn ghost" style={{ width: 34, height: 34 }} aria-label="Descer" disabled={i === ordered.length - 1} onClick={() => swap(ordered, i, i + 1)}><Icon name="down" size={18} /></button>
                        </div>
                      </div>
                    ))}
                    {all.filter(d => d.status !== 'pendente').map(d => (
                      <a key={d.id} className="li" href={'#entregas/ver/' + d.id} style={{ opacity: .65 }}>
                        <span className={'seqn ' + (d.status === 'entregue' ? 'done' : 'fail')}>{d.status === 'entregue' ? <Icon name="check" size={16} /> : '!'}</span>
                        <span className="col grow" style={{ gap: 0 }}><span className="t">{addrLine(d)}</span><span className="s">{d.status === 'entregue' ? `Entregue por ${d.doneBy || '—'}` : d.failReason}</span></span>
                      </a>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

async function swap(list: Delivery[], a: number, b: number) {
  const A = list[a], B = list[b];
  await patch<Delivery>(A.id, { seq: B.seq ?? b, trip: B.trip });
  await patch<Delivery>(B.id, { seq: A.seq ?? a, trip: A.trip });
}

function NavMode({ data, ordered, pins, lines, date }: { data: Data; ordered: Delivery[]; pins: Pin[]; lines: any[]; date: string }) {
  const [me, setMe] = useState<LatLng | null>(null);
  const [deliver, setDeliver] = useState<Delivery | null>(null);
  const [fail, setFail] = useState<Delivery | null>(null);
  const next = ordered[0];
  const all = data.deliveries.filter(d => d.date === date);
  const done = all.filter(d => d.status !== 'pendente').length;

  useEffect(() => {
    if (!navigator.geolocation) return;
    const id = navigator.geolocation.watchPosition(p => setMe({ lat: p.coords.latitude, lng: p.coords.longitude }), () => {}, { enableHighAccuracy: true, maximumAge: 5000 });
    // mantém o ecrã ligado durante a rota
    let lock: any = null;
    (navigator as any).wakeLock?.request('screen').then((l: any) => { lock = l; }).catch(() => {});
    return () => { navigator.geolocation.clearWatch(id); lock?.release?.(); };
  }, []);

  const distNext = me && next ? haversine(me, { lat: next.lat!, lng: next.lng! }) : null;
  const nav = next ? navLinks({ lat: next.lat!, lng: next.lng! }) : null;

  return (
    <>
      <TopBar title={`Rota · ${done}/${all.length}`} backTo="rotas" right={<span className="chip lime">{ordered.length} faltam</span>} />
      <div className="page wide" style={{ maxWidth: 1400 }}>
        <Bar pct={all.length ? done / all.length : 0} />
        <div className="two-col">
          <MapView className="navmap" pins={pins} lines={lines} follow={me} fitKey={'nav:' + (next?.id || 'fim')} onPin={id => id !== 'base' && go('entregas/ver/' + id)} />
          <div className="col">
            {next ? (
              <div className="nowcard">
                <div className="row between"><span className="eyebrow" style={{ color: '#cbb8ff' }}>Próxima · nº {all.length - ordered.length + 1}</span>{distNext != null && <span className="chip lime">{num(distNext * data.settings.detour)} km</span>}</div>
                <div className="addr">{addrLine(next)}</div>
                <p style={{ color: '#d9ccff' }}>{[next.district, next.customer, next.product].filter(Boolean).join(' · ')}</p>
                {next.notes && <p className="small" style={{ background: 'rgba(255,255,255,.1)', padding: 8, borderRadius: 10 }}>📝 {next.notes}</p>}
                <div className="actions4">
                  <a className="actbtn" href={nav!.waze} target="_blank" rel="noreferrer"><Icon name="nav" size={20} /> Waze</a>
                  <a className="actbtn" href={nav!.google} target="_blank" rel="noreferrer"><Icon name="pin" size={20} /> Maps</a>
                  {next.phone ? <a className="actbtn" href={telLink(next.phone)}><Icon name="phone" size={20} /> Ligar</a> : <span className="actbtn" style={{ opacity: .4 }}><Icon name="phone" size={20} /> Ligar</span>}
                  {next.phone ? <a className="actbtn wa" href={`${waLink(next.phone)}?text=${encodeURIComponent(waMessage(next))}`} target="_blank" rel="noreferrer"><WhatsIcon size={20} /> WhatsApp</a> : <span className="actbtn" style={{ opacity: .4 }}><WhatsIcon size={20} /> WhatsApp</span>}
                </div>
                <div className="row">
                  <button className="btn line grow" onClick={() => setFail(next)}><Icon name="x" size={18} /> Não entregue</button>
                  <button className="btn lime grow lg" onClick={() => setDeliver(next)}><Icon name="check" /> Entregue</button>
                </div>
              </div>
            ) : (
              <div className="nowcard" style={{ alignItems: 'center', textAlign: 'center' }}>
                <img src="/media/mascote.webp" alt="" style={{ width: 120, height: 150, objectFit: 'cover', objectPosition: 'top', borderRadius: 20 }} />
                <div className="addr">Rota concluída! 🎉</div>
                <p style={{ color: '#d9ccff' }}>{done} entregas feitas. {data.settings.base && data.settings.endAtBase ? 'Hora de voltar à base.' : ''}</p>
                {data.settings.base && <a className="btn lime" href={navLinks(data.settings.base).waze} target="_blank" rel="noreferrer"><Icon name="home" size={18} /> Voltar à base (Waze)</a>}
                <button className="btn line" onClick={() => go('inicio')}>Terminar o dia no Início</button>
              </div>
            )}
            {ordered.length > 1 && (
              <div className="card pad0">
                <div className="list">
                  {ordered.slice(1, 8).map((d, i) => (
                    <a key={d.id} className="li" href={'#entregas/ver/' + d.id}>
                      <span className="seqn">{all.length - ordered.length + i + 2}</span>
                      <span className="col grow" style={{ gap: 0 }}><span className="t">{addrLine(d)}</span><span className="s">{[d.district, d.customer].filter(Boolean).join(' · ')}</span></span>
                    </a>
                  ))}
                  {ordered.length > 8 && <div className="li muted small">+ {ordered.length - 8} entregas</div>}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
      <DeliverSheet d={deliver} open={!!deliver} onClose={() => setDeliver(null)} />
      <FailSheet d={fail} open={!!fail} onClose={() => setFail(null)} />
    </>
  );
}
