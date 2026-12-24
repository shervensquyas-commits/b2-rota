import { useMemo, useState } from 'react';
import { Icon } from './Icon';
import { Sheet, Toggle } from './ui';
import { saveSettings } from '../lib/store';
import { addrLine } from './DeliveryParts';
import type { Delivery, LatLng, Settings } from '../lib/db';
import { haversine } from '../lib/geo';

// Zona do dia: fazer só uma parte das entregas (o resto fica para depois)
export type Zone =
  | { mode: 'tudo' }
  | { mode: 'circulo'; center: LatLng; km: number }
  | { mode: 'bairros'; names: string[] }
  | { mode: 'escolher'; ids: string[] };
// Por onde começar
export type StartChoice =
  | { type: 'auto' } | { type: 'gps' } | { type: 'base' } | { type: 'last' }
  | { type: 'entrega'; id: string } | { type: 'mapa'; point: LatLng };

const load = <T,>(k: string, def: T): T => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : def; } catch { return def; } };
const store = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* */ } };
export const loadZone = (date: string) => load<Zone>('b2-zone:' + date, { mode: 'tudo' });
export const saveZone = (date: string, z: Zone) => store('b2-zone:' + date, z);
export const loadStart = (date: string) => load<StartChoice>('b2-start:' + date, { type: 'auto' });
export const saveStart = (date: string, c: StartChoice) => store('b2-start:' + date, c);

export function inZone(z: Zone, d: Delivery) {
  if (z.mode === 'tudo') return true;
  if (z.mode === 'circulo') return d.lat != null && haversine(z.center, { lat: d.lat, lng: d.lng! }) <= z.km;
  if (z.mode === 'bairros') return z.names.includes((d.district || 'Sem bairro').trim());
  return z.ids.includes(d.id);
}
export function zoneLabel(z: Zone) {
  return z.mode === 'tudo' ? 'Toda a cidade' : z.mode === 'circulo' ? `Raio de ${z.km.toLocaleString('pt-BR')} km` : z.mode === 'bairros' ? (z.names.length === 1 ? z.names[0] : `${z.names.length} bairros`) : `${z.ids.length} escolhidas`;
}
export function startLabel(c: StartChoice, all: Delivery[]) {
  if (c.type === 'auto') return 'Automático';
  if (c.type === 'gps') return 'Onde estou';
  if (c.type === 'base') return 'Base';
  if (c.type === 'last') return 'Última parada';
  if (c.type === 'mapa') return 'Ponto no mapa';
  const d = all.find(x => x.id === c.id); return d ? addrLine(d) : 'Entrega';
}
/** Polígono de um círculo (para desenhar no mapa). */
export function circleCoords(c: LatLng, km: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i <= 64; i++) { const a = (i / 64) * 2 * Math.PI; out.push([c.lng + (km / (111.32 * Math.cos(c.lat * Math.PI / 180))) * Math.cos(a), c.lat + (km / 110.54) * Math.sin(a)]); }
  return out;
}

export function ZoneSheet({ open, onClose, zone, setZone, pending, onDrawCircle }: { open: boolean; onClose: () => void; zone: Zone; setZone: (z: Zone) => void; pending: Delivery[]; onDrawCircle: () => void }) {
  const [tab, setTab] = useState<Zone['mode']>(zone.mode);
  const [sel, setSel] = useState<Set<string>>(new Set(zone.mode === 'escolher' ? zone.ids : pending.map(d => d.id)));
  const [bairros, setBairros] = useState<Set<string>>(new Set(zone.mode === 'bairros' ? zone.names : []));
  const districts = useMemo(() => { const m = new Map<string, number>(); for (const d of pending) { const k = (d.district || 'Sem bairro').trim(); m.set(k, (m.get(k) || 0) + 1); } return [...m.entries()].sort((a, b) => b[1] - a[1]); }, [pending]);
  return (
    <Sheet open={open} onClose={onClose} title="Que zona fazer hoje?">
      <div className="col">
        <div className="seg">
          {(['tudo', 'circulo', 'bairros', 'escolher'] as const).map(k => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{{ tudo: 'Tudo', circulo: 'Área', bairros: 'Bairros', escolher: 'Escolher' }[k]}</button>)}
        </div>
        {tab === 'tudo' && <><p className="small muted">Todas as {pending.length} entregas entram na rota.</p><button className="btn lime lg block" onClick={() => { setZone({ mode: 'tudo' }); onClose(); }}>Usar todas</button></>}
        {tab === 'circulo' && <><p className="small muted">Toque no mapa no meio da zona que quer fazer e ajuste o tamanho. Só entram as entregas dentro do círculo.</p><button className="btn lime lg block" onClick={() => { onClose(); onDrawCircle(); }}><Icon name="pin" size={18} /> Marcar a área no mapa</button></>}
        {tab === 'bairros' && <>
          <div className="row wrap">{districts.map(([n, c]) => <button key={n} className={'chip ' + (bairros.has(n) ? 'lime' : 'gray')} style={{ padding: '8px 12px', border: 0 }} onClick={() => { const b = new Set(bairros); b.has(n) ? b.delete(n) : b.add(n); setBairros(b); }}>{n} · {c}</button>)}</div>
          <button className="btn lime lg block" disabled={!bairros.size} onClick={() => { setZone({ mode: 'bairros', names: [...bairros] }); onClose(); }}>Fazer {pending.filter(d => bairros.has((d.district || 'Sem bairro').trim())).length} entregas</button>
        </>}
        {tab === 'escolher' && <>
          <div className="row between"><span className="small muted">{sel.size} de {pending.length} marcadas</span><button className="btn ghost sm" onClick={() => setSel(sel.size === pending.length ? new Set() : new Set(pending.map(d => d.id)))}>{sel.size === pending.length ? 'Desmarcar todas' : 'Marcar todas'}</button></div>
          <div className="list" style={{ maxHeight: 320, overflow: 'auto', margin: '0 -16px' }}>
            {[...pending].sort((a, b) => addrLine(a).localeCompare(addrLine(b))).map(d => (
              <label key={d.id} className="li"><input type="checkbox" checked={sel.has(d.id)} onChange={() => { const n = new Set(sel); n.has(d.id) ? n.delete(d.id) : n.add(d.id); setSel(n); }} style={{ width: 20, height: 20, accentColor: 'var(--brand)' }} />
                <span className="grow" style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}><span className="t">{addrLine(d)}</span><span className="s">{[d.district, d.customer].filter(Boolean).join(' · ')}</span></span></label>
            ))}
          </div>
          <button className="btn lime lg block" disabled={!sel.size} onClick={() => { setZone({ mode: 'escolher', ids: [...sel] }); onClose(); }}>Fazer {sel.size} entregas</button>
        </>}
      </div>
    </Sheet>
  );
}

export function StartSheet({ open, onClose, choice, setChoice, pending, hasBase, hasLast, onPickMap, settings }: { settings: Settings; open: boolean; onClose: () => void; choice: StartChoice; setChoice: (c: StartChoice) => void; pending: Delivery[]; hasBase: boolean; hasLast: boolean; onPickMap: () => void }) {
  const [pickOne, setPickOne] = useState(false);
  const opt = (c: StartChoice, t: string, sub: string, ic: string, disabled = false) => (
    <button className={'pick' + (choice.type === c.type ? ' on' : '')} disabled={disabled} style={disabled ? { opacity: .5 } : undefined} onClick={() => { setChoice(c); onClose(); }}>
      <span className="badge-ic"><Icon name={ic as any} size={18} /></span><span className="grow" style={{ textAlign: 'left' }}><b>{t}</b><br /><span className="small muted">{sub}</span></span><span className="dot" />
    </button>
  );
  return (
    <Sheet open={open} onClose={onClose} title="Por onde começar?">
      <div className="col" style={{ gap: 8 }}>
        {opt({ type: 'auto' }, 'Automático', 'Hoje: GPS atual. Sem GPS, escolha outro início. Outro dia: da base', 'sparkle')}
        {opt({ type: 'gps' }, 'Onde estou agora', 'Usa o GPS do telemóvel', 'locate')}
        {opt({ type: 'base' }, 'Base', hasBase ? 'O ponto de partida definido em Perfil' : 'Ainda não definiu a base (Perfil → Rota)', 'home', !hasBase)}
        {opt({ type: 'last' }, 'Última parada registrada', hasLast ? 'Começa da última entrega tratada hoje, não da posição atual' : 'Sem última parada com posição válida', 'flag', !hasLast)}
        <button className={'pick' + (choice.type === 'entrega' ? ' on' : '')} onClick={() => setPickOne(!pickOne)}>
          <span className="badge-ic"><Icon name="box" size={18} /></span><span className="grow" style={{ textAlign: 'left' }}><b>Começar por uma entrega</b><br /><span className="small muted">Escolha qual é a primeira</span></span><span className="dot" />
        </button>
        {pickOne && <div className="list" style={{ maxHeight: 260, overflow: 'auto' }}>{[...pending].sort((a, b) => addrLine(a).localeCompare(addrLine(b))).map(d => <button key={d.id} className="li" onClick={() => { setChoice({ type: 'entrega', id: d.id }); onClose(); }}><span className="grow" style={{ display: 'flex', flexDirection: 'column', minWidth: 0, textAlign: 'left' }}><span className="t">{addrLine(d)}</span><span className="s">{[d.district, d.customer].filter(Boolean).join(' · ')}</span></span></button>)}</div>}
        <button className={'pick' + (choice.type === 'mapa' ? ' on' : '')} onClick={() => { onClose(); onPickMap(); }}>
          <span className="badge-ic"><Icon name="pin" size={18} /></span><span className="grow" style={{ textAlign: 'left' }}><b>Tocar no mapa</b><br /><span className="small muted">Marca o ponto exato de saída</span></span><span className="dot" />
        </button>
        <h3 style={{ marginTop: 8 }}>Durante a rota</h3>
        <div className="row between" style={{ gap: 12 }}><span>Lembrar que posso refazer a ordem<br /><span className="small muted">Com a rota começada, a ordem só muda se você pedir</span></span><Toggle checked={settings.autoReorder !== false} onChange={v => void saveSettings(settings, { autoReorder: v })} label="Lembrar que posso refazer a ordem" /></div>
        <div className="row between" style={{ gap: 12 }}><span>Avisar quando estiver perto da entrega</span><Toggle checked={settings.nearAlert !== false} onChange={v => void saveSettings(settings, { nearAlert: v })} label="Avisar quando estiver perto da entrega" /></div>
      </div>
    </Sheet>
  );
}
