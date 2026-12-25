import { useEffect, useMemo, useState } from 'react';
import { MapView, type Pin } from '../components/MapView';
import { Icon } from '../components/Icon';
import { decodeRoute, type SharedRoute } from '../components/ShareRoute';
import { clock } from '../lib/learn';
import { dur, num } from '../lib/format';
import { osrmRoute } from '../lib/geo';
import { STOP_TYPES } from '../components/RouteEdit';

const TRIP_COLORS = ['#6b21d6', '#0ea5e9', '#e11d48', '#f59e0b', '#16a34a'];

/** Página só de leitura para quem recebe uma rota partilhada (não precisa de conta). */
export default function VerRota({ code }: { code: string }) {
  const [r, setR] = useState<SharedRoute | null | undefined>(undefined);
  const [road, setRoad] = useState<[number, number][][] | null>(null);
  useEffect(() => { void decodeRoute(code).then(setR); }, [code]);

  const start = r ? new Date(r.at).getTime() : 0;
  const pins: Pin[] = useMemo(() => !r ? [] : [
    ...(r.b ? [{ id: 'base', lat: r.b[0], lng: r.b[1], label: 'B', cls: 'base', title: 'Partida' }] : []),
    ...r.p.map((p, i) => ({ id: String(i), lat: p[0], lng: p[1], label: String(i + 1), title: p[2] })),
  ], [r]);

  const trips = useMemo(() => {
    if (!r) return [] as [number, number][][];
    const by = new Map<number, [number, number][]>();
    for (const p of r.p) { const t = p[4] || 1; if (!by.has(t)) by.set(t, r.b ? [[r.b[1], r.b[0]]] : []); by.get(t)!.push([p[1], p[0]]); }
    return [...by.values()];
  }, [r]);

  // desenha pelas ruas quando há internet; senão, linhas retas
  useEffect(() => {
    if (!trips.length || !navigator.onLine) return;
    (async () => {
      const out: [number, number][][] = [];
      for (const t of trips) { const g = await osrmRoute(t.map(([lng, lat]) => ({ lat, lng }))); out.push(g?.coords || t); }
      setRoad(out);
    })();
  }, [trips]);

  if (r === undefined) return <div className="page"><p className="muted">Abrindo a rota…</p></div>;
  if (r === null) return <div className="page"><div className="callout bad"><Icon name="alert" /><p>Este link de rota está incompleto ou estragado. Peça para enviarem de novo.</p></div></div>;

  const lines = (road || trips).map((c, i) => ({ coords: c, color: TRIP_COLORS[i % TRIP_COLORS.length], dashed: !road }));
  const end = r.p.length ? (r.p[r.p.length - 1][3] ?? r.min) : r.min;

  return (
    <div style={{ minHeight: '100%', background: 'var(--bg)' }}>
      <header className="topbar" style={{ position: 'sticky', top: 0 }}>
        <div className="row grow" style={{ gap: 10 }}>
          <img src="/media/mascote.webp" alt="" width={36} height={36} style={{ borderRadius: 10, objectFit: 'cover' }} />
          <div className="col" style={{ gap: 0 }}><b>Rota compartilhada</b><span className="small muted">{r.d.split('-').reverse().join('/')}{r.w ? ` · ${r.w}` : ''}</span></div>
        </div>
        <a className="btn soft sm" href="/">Abrir o app</a>
      </header>
      <div className="page wide" style={{ maxWidth: 1400 }}>
        <div className="grid g4 collapse">
          <div className="stat"><b>{r.p.length}</b><span>Entregas</span></div>
          <div className="stat"><b>{num(r.km)} km</b><span>Distância</span></div>
          <div className="stat"><b>{dur(r.min)}</b><span>Tempo previsto</span></div>
          <div className="stat"><b>{clock(0, start)} → {clock(end, start)}</b><span>Saída → última</span></div>
        </div>
        <div className="two-col">
          <MapView className="tall" pins={pins} lines={lines} fitKey={code.slice(0, 16) + (road ? 'r' : '')} />
          <div className="card pad0">
            <div className="list">
              {r.p.map((p, i) => (
                <div key={i} style={{ display: 'contents' }}>
                {(r.s || []).filter(x => x[0] === i).map((x, k) => { const t = STOP_TYPES[x[1] as keyof typeof STOP_TYPES] || STOP_TYPES.livre; return (
                  <div key={'s' + k} className="li" style={{ background: 'var(--lime-50)' }}><span className="seqn" style={{ background: 'var(--lime)', color: 'var(--lime-ink)' }}>{t.emoji}</span><span className="grow" style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}><span className="t">{t.label} · {x[2]} min</span>{x[3] && <span className="s">{x[3]}</span>}</span></div>); })}
                <div className="li">
                  <span className="seqn" style={p[4] > 1 ? { background: TRIP_COLORS[(p[4] - 1) % 5] } : undefined}>{i + 1}</span>
                  <span className="grow" style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}><span className="t">{p[2].split(' · ')[0]}</span><span className="s">{p[2].split(' · ').slice(1).join(' · ')}{p[4] > 1 ? ` · viagem ${p[4]}` : ''}</span></span>
                  {p[3] != null && <b className="num small">{clock(p[3], start)}</b>}
                </div>
                </div>
              ))}
              {(r.s || []).filter(x => x[0] >= r.p.length).map((x, k) => { const t = STOP_TYPES[x[1] as keyof typeof STOP_TYPES] || STOP_TYPES.livre; return <div key={'e' + k} className="li" style={{ background: 'var(--lime-50)' }}><span className="seqn" style={{ background: 'var(--lime)', color: 'var(--lime-ink)' }}>{t.emoji}</span><span className="t grow">{t.label} · {x[2]} min</span></div>; })}
            </div>
          </div>
        </div>
        <p className="small muted">Previsão {r.src === 'osrm' ? 'pelas ruas' : 'estimada'}, feita pelo B2 Rota. Os horários contam com o tempo na porta de cada entrega.</p>
      </div>
    </div>
  );
}
