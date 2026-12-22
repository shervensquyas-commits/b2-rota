import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';
import { addrLine } from './DeliveryParts';
import { db, type Delivery, type LatLng } from '../lib/db';
import { haversine, insideCity } from '../lib/geo';
import { fixNow, geoPerm } from '../lib/device';
import { routeModel } from '../lib/learn';
import { isManual, routeKey, routeSig, runOptimize, type Cached } from '../lib/optimize';
import { inZone, loadStart, loadZone } from './ZoneStart';
import { botSay } from '../lib/botSay';
import { Bot } from './Bot';
import { alertNear } from '../lib/notify';
import { go, type Data } from '../lib/store';
import { today } from '../lib/format';

const okPt = (d: Delivery) => d.lat != null && d.lng != null && insideCity({ lat: d.lat, lng: d.lng });
const byOrder = (a: Delivery, b: Delivery) => (a.trip ?? 99) - (b.trip ?? 99) || (a.seq ?? 999) - (b.seq ?? 999);
const NEXT_M = 180, OTHER_M = 70, APPROX_M = 350;

/** Acompanha a rota em qualquer tela: avisa ao chegar perto e reorganiza ao terminar uma entrega. */
export function LiveRoute({ data, nav }: { data: Data; nav: boolean }) {
  const ref = useRef(data); ref.current = data;
  const day = today();
  const left = data.deliveries.filter(d => d.date === day && d.status === 'pendente' && okPt(d));
  const routed = left.some(d => d.seq != null);

  // ---- 1. terminou uma entrega: refaz a partir de onde está ----
  useEffect(() => {
    let t = 0, busy = false; let last: LatLng | null = null;
    const run = async () => {
      if (busy) { t = window.setTimeout(run, 2000); return; }
      const d = ref.current, s = d.settings, date = today();
      if (s.autoReorder === false || isManual(date) || !navigator.onLine) return;
      const cache = (await db.meta.get(routeKey(date)))?.value as Cached | undefined; if (!cache) return; // ainda não montou a rota
      const all = d.deliveries.filter(x => x.date === date), base = all.filter(okPt), zone = loadZone(date);
      const pending = base.filter(x => x.status === 'pendente' && inZone(zone, x)).sort(byOrder);
      if (pending.length < 2) return;
      busy = true;
      try {
        const g = (await geoPerm()) !== 'denied' ? await fixNow(7000, 15000) : null;
        const from = g && g.acc < 300 && insideCity(g) ? { lat: g.lat, lng: g.lng, label: 'Onde você está' } : last ? { ...last, label: 'Última entrega' } : null;
        if (!from) return;
        const start = loadStart(date);
        const r = await runOptimize({ all, pending, base, date, s, model: routeModel(d.deliveries, s), sp: from, sigOf: l => routeSig(l, s, zone, start), onlyIfBetter: true, plans: d.plans });
        if (!r) return;
        const first = pending.find(x => x.id === r.plan.trips[0]?.stops[0]);
        botSay({ key: 'rota', act: 'aponta', title: 'Refiz a rota a partir daqui', text: first ? `A próxima é ${addrLine(first)}.` : 'A ordem do que falta mudou.' });
      } catch { /* fica a ordem que já tinha */ } finally { busy = false; }
    };
    const on = (e: Event) => {
      const { id, date, pos } = (e as CustomEvent).detail; if (date !== today()) return;
      const x = ref.current.deliveries.find(k => k.id === id);
      last = pos || (x?.lat != null ? { lat: x.lat, lng: x.lng! } : null);
      clearTimeout(t); t = window.setTimeout(run, 1800); // várias seguidas = um só cálculo
    };
    addEventListener('b2-done', on); return () => { removeEventListener('b2-done', on); clearTimeout(t); };
  }, []);

  // ---- 2. está perto de uma entrega: avisa uma vez por entrega ----
  const said = useRef<Set<string>>(new Set());
  const [near, setNear] = useState<{ id: string; m: number; next: boolean; n: number } | null>(null);
  const [ok, setOk] = useState(false);
  const on = routed && data.settings.nearAlert !== false;
  useEffect(() => {
    if (!on) return; let live = true;
    const f = () => void geoPerm().then(p => { if (live) setOk(p === 'granted'); }); f();
    const i = setInterval(f, 15000); return () => { live = false; clearInterval(i); };
  }, [on]);
  useEffect(() => {
    if (!on || !ok || !navigator.geolocation) return;
    const id = navigator.geolocation.watchPosition(p => {
      if ((p.coords.accuracy || 999) > 120) return;
      const me = { lat: p.coords.latitude, lng: p.coords.longitude };
      const list = ref.current.deliveries.filter(d => d.date === today() && d.status === 'pendente' && okPt(d)).sort(byOrder);
      const m = (d: Delivery) => haversine(me, { lat: d.lat!, lng: d.lng! }) * 1000;
      setNear(n => { if (!n) return n; const d = list.find(x => x.id === n.id); if (!d) return null; const k = m(d); return k > 600 ? null : { ...n, m: k }; });
      const next = list[0]; if (!next) return;
      const limit = next.geo === 'cep' || next.geo === 'rua' ? APPROX_M : NEXT_M;
      const hit = m(next) <= limit ? next : list.slice(1).find(d => !said.current.has(d.id) && d.geo !== 'cep' && d.geo !== 'rua' && m(d) <= OTHER_M);
      if (!hit || said.current.has(hit.id)) return;
      const same = list.filter(d => haversine({ lat: d.lat!, lng: d.lng! }, { lat: hit.lat!, lng: hit.lng! }) < 0.015);
      same.forEach(d => said.current.add(d.id));
      const pk = same.reduce((a, d) => a + (d.packages || 1), 0);
      setNear({ id: hit.id, m: m(hit), next: hit === next, n: pk });
      void alertNear(hit === next ? 'Chegando na entrega' : 'Tem outra entrega aqui perto', `${addrLine(hit)}${pk > 1 ? ` · ${pk} pacotes` : ''}`, 'perto:' + hit.id);
    }, () => {}, { enableHighAccuracy: true, maximumAge: 5000 });
    return () => navigator.geolocation.clearWatch(id);
  }, [on, ok]);

  const d = near && data.deliveries.find(x => x.id === near.id && x.status === 'pendente');
  useEffect(() => { if (!near) return; const t = setTimeout(() => setNear(null), 60000); return () => clearTimeout(t); }, [near?.id]);
  if (!near || !d) return null;
  const vague = d.geo === 'cep' || d.geo === 'rua';
  return (
    <div className="near-card" role="alert">
      <span className="near-bot"><Bot head live /></span>
      <div className="txt"><span className="s">{near.next ? 'Chegando' : 'Também aqui perto'} · {Math.max(10, Math.round(near.m / 10) * 10)} m{near.n > 1 ? ` · ${near.n} pacotes` : ''}</span><b>{addrLine(d)}</b>{vague && <span className="s">Posição aproximada: procure a casa nesta região.</span>}</div>
      {!nav && <button className="go" onClick={() => { setNear(null); go('entregas/ver/' + d.id); }}>Abrir</button>}
      <button className="x" aria-label="Fechar aviso" onClick={() => setNear(null)}><Icon name="x" size={18} /></button>
    </div>
  );
}
