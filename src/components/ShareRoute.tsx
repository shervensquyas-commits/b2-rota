import { useEffect, useState } from 'react';
import { Icon, WhatsIcon } from './Icon';
import { Sheet } from './ui';
import { addrLine } from './DeliveryParts';
import { toast } from '../lib/store';
import { getSession, type Delivery, type Place } from '../lib/db';
import { dayLabel, dur, num } from '../lib/format';
import { clock } from '../lib/learn';
import { STOP_TYPES } from './RouteEdit';
import type { RouteStop } from '../lib/db';

// ---- formato do link partilhado ------------------------------------------
// Tudo vai dentro do próprio link (#ver-rota/…), comprimido: quem recebe vê o mapa
// e os horários sem precisar de conta nem de acesso aos dados delas.
export interface SharedRoute {
  v: 1; d: string; w: string; at: string; km: number; min: number; src: string;
  b: [number, number] | null;
  p: [number, number, string, number | null, number][]; // lat, lng, morada · cliente, eta (min desde a saída), viagem
  s?: [number, string, number, string][]; // paragens: antes da entrega nº (índice), tipo, minutos, nota
}

const b64u = (u8: Uint8Array) => { let s = ''; u8.forEach(c => (s += String.fromCharCode(c))); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64u = (t: string) => { const s = atob(t.replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(s, c => c.charCodeAt(0)); };

export async function encodeRoute(r: SharedRoute): Promise<string> {
  const raw = new TextEncoder().encode(JSON.stringify(r));
  if ('CompressionStream' in window) {
    const cs = new Blob([raw]).stream().pipeThrough(new (window as any).CompressionStream('deflate-raw'));
    return 'z' + b64u(new Uint8Array(await new Response(cs).arrayBuffer()));
  }
  return 'j' + b64u(raw);
}
export async function decodeRoute(t: string): Promise<SharedRoute | null> {
  try {
    const bytes = unb64u(t.slice(1));
    let raw = bytes;
    if (t[0] === 'z') {
      const ds = new Blob([bytes]).stream().pipeThrough(new (window as any).DecompressionStream('deflate-raw'));
      raw = new Uint8Array(await new Response(ds).arrayBuffer());
    }
    const r = JSON.parse(new TextDecoder().decode(raw));
    return r && r.v === 1 && Array.isArray(r.p) ? r : null;
  } catch { return null; }
}

interface Props {
  open: boolean; onClose: () => void; date: string; ordered: Delivery[];
  cache: { source: string; trips: { km: number; min: number }[] } | null;
  etaOf: (d: Delivery) => { at: string; min: number } | null;
  startMs: number | null; totalMin: number; base: Place | null;
  stops?: { stop: RouteStop; before: number }[];
}

export function ShareRouteSheet({ open, onClose, date, ordered, cache, etaOf, startMs, totalMin, base, stops = [] }: Props) {
  const [link, setLink] = useState('');
  const [text, setText] = useState('');
  useEffect(() => {
    if (!open || !cache) return;
    const who = getSession()?.name || '';
    const km = cache.trips.reduce((a, t) => a + t.km, 0);
    const start = startMs ?? Date.now();
    const r: SharedRoute = {
      v: 1, d: date, w: who, at: new Date(start).toISOString(), km: +km.toFixed(1), min: Math.round(totalMin), src: cache.source,
      b: base ? [+base.lat.toFixed(5), +base.lng.toFixed(5)] : null,
      p: ordered.map(d => {
        const e = etaOf(d);
        const lbl = [addrLine(d), d.customer].filter(Boolean).join(' · ').slice(0, 70);
        return [+d.lat!.toFixed(5), +d.lng!.toFixed(5), lbl, e ? Math.round((e.min) * 10) / 10 : null, d.trip || 1];
      }),
      s: stops.map(x => [x.before, x.stop.type, x.stop.durMin, (x.stop.note || '').slice(0, 40)]),
    };
    void encodeRoute(r).then(code => {
      const url = `${location.origin}/#ver-rota/${code}`;
      setLink(url);
      const trips = new Set(ordered.map(d => d.trip || 1)).size;
      const lines = [
        `🚚 *B2 Rota* · ${dayLabel(date)} (${date.split('-').reverse().join('/')})${who ? ` · ${who}` : ''}`,
        `${ordered.length} entregas · ${num(km)} km · ≈ ${dur(totalMin)}${trips > 1 ? ` · ${trips} viagens` : ''}`,
        `Saída ${clock(0, start)} → fim ≈ ${clock(totalMin, start)}`,
        '',
        ...ordered.flatMap((d, i) => {
          const e = etaOf(d);
          const before = stops.filter(x => x.before === i).map(x => `   ${STOP_TYPES[x.stop.type].emoji} ${STOP_TYPES[x.stop.type].label} (${x.stop.durMin} min)${x.stop.note ? ' · ' + x.stop.note : ''}`);
          return [...before, `${i + 1}. ${e ? e.at + ' ' : ''}${addrLine(d)}${d.customer ? ` — ${d.customer}` : ''}`];
        }),
        ...stops.filter(x => x.before >= ordered.length).map(x => `   ${STOP_TYPES[x.stop.type].emoji} ${STOP_TYPES[x.stop.type].label} (${x.stop.durMin} min)`),
        '',
        `🗺️ Ver no mapa: ${url}`,
      ];
      setText(lines.join('\n'));
    });
  }, [open]);

  const shareNative = async () => {
    try { await (navigator as any).share({ title: 'Rota B2', text }); } catch { /* cancelou */ }
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); toast('Rota copiada', 'ok'); } catch { toast('Não deu para copiar', 'err'); }
  };
  const canShare = typeof navigator !== 'undefined' && !!(navigator as any).share;

  return (
    <Sheet open={open} onClose={onClose} title="Compartilhar rota">
      <div className="col">
        <p className="small muted">Envia a ordem das entregas, a hora prevista de cada uma, o total e um link para ver a rota no mapa (abre sem conta).</p>
        <pre className="small" style={{ whiteSpace: 'pre-wrap', maxHeight: 220, overflow: 'auto', background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 12, padding: 12, margin: 0, fontFamily: 'inherit' }}>{text || 'Preparando…'}</pre>
        <div className="row wrap">
          <a className="btn lime grow" href={text ? `https://wa.me/?text=${encodeURIComponent(text)}` : undefined} target="_blank" rel="noreferrer"><WhatsIcon size={18} /> WhatsApp</a>
          {canShare && <button className="btn soft grow" disabled={!text} onClick={shareNative}><Icon name="share" size={18} /> Compartilhar</button>}
          <button className="btn soft grow" disabled={!text} onClick={copy}><Icon name="copy" size={18} /> Copiar</button>
        </div>
        {link && <a className="small" href={link} target="_blank" rel="noreferrer">Abrir o mapa compartilhado</a>}
      </div>
    </Sheet>
  );
}
