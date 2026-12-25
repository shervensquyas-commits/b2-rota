import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';
import { addrLine } from './DeliveryParts';
import { db, sessionRev, type Delivery } from '../lib/db';
import { haversine, insideCity } from '../lib/geo';
import { geoPerm } from '../lib/device';
import { isManual, routeKey } from '../lib/optimize';
import { setOnRoute } from '../lib/version';
import { maySuggestRedo } from '../lib/routeGuard';
import { inZone, loadZone } from './ZoneStart';
import { botSay } from '../lib/botSay';
import { Bot } from './Bot';
import { alertNear } from '../lib/notify';
import { go, type Data } from '../lib/store';
import { today } from '../lib/format';

const okPt = (d: Delivery) => d.lat != null && d.lng != null && insideCity({ lat: d.lat, lng: d.lng });
const byOrder = (a: Delivery, b: Delivery) => (a.trip ?? 99) - (b.trip ?? 99) || (a.seq ?? 999) - (b.seq ?? 999);
const NEXT_M = 180, OTHER_M = 70, APPROX_M = 350;

/** Acompanha a rota em qualquer tela: avisa ao chegar perto. Nunca muda a ordem das entregas. */
export function LiveRoute({ data, nav }: { data: Data; nav: boolean }) {
  const ref = useRef(data); ref.current = data;
  const day = today();
  const left = data.deliveries.filter(d => d.date === day && d.status === 'pendente' && okPt(d));
  const routed = left.some(d => d.seq != null);

  const navRef = useRef(nav); navRef.current = nav;
  const remaining = left.length > 0, finished = !remaining && data.deliveries.some(d => d.date === day);
  useEffect(() => { if (nav && remaining) setOnRoute(true); else if (finished) setOnRoute(false); }, [nav, remaining, finished]);
  useEffect(() => { const f = () => { if (routed) setOnRoute(true); }; addEventListener('b2-done', f); return () => removeEventListener('b2-done', f); }, [routed]);

  // ---- 1. terminou uma entrega: a ordem em curso não muda; lembra (uma vez por dia) que dá para refazer ----
  useEffect(() => {
    let t = 0, told = '';
    const run = async (rev: number) => {
      const date = today(); if (told === date) return;
      const cached = !!(await db.meta.get(routeKey(date)).catch(() => undefined))?.value;
      const d = ref.current, zone = loadZone(date);
      const pending = d.deliveries.filter(x => x.date === date && x.status === 'pendente' && okPt(x) && inZone(zone, x)).length;
      if (!maySuggestRedo({ nav: navRef.current, sameSession: sessionRev() === rev, enabled: d.settings.autoReorder !== false, manual: isManual(date), cached, pending })) return;
      told = date;
      botSay({ key: 'rota', act: 'aponta', title: 'A ordem da rota não mudou', text: 'Se quiser recalcular o que falta, abra a rota e toque em refazer.', action: { label: 'Ver rota', run: () => go('rotas') } });
    };
    const on = (e: Event) => {
      if ((e as CustomEvent).detail.date !== today()) return;
      const rev = sessionRev(); clearTimeout(t); t = window.setTimeout(() => void run(rev), 1800);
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
      const acc = p.coords.accuracy ?? 999; if (acc > 100 || Date.now() - p.timestamp > 15000) return; // sinal ruim: melhor calar do que avisar no lugar errado
      const me = { lat: p.coords.latitude, lng: p.coords.longitude };
      const list = ref.current.deliveries.filter(d => d.date === today() && d.status === 'pendente' && okPt(d)).sort(byOrder);
      const m = (d: Delivery) => haversine(me, { lat: d.lat!, lng: d.lng! }) * 1000;
      setNear(n => { if (!n) return n; const d = list.find(x => x.id === n.id); if (!d) return null; const k = m(d); return k > 600 ? null : { ...n, m: k }; });
      const next = list[0]; if (!next) return;
      const limit = next.geo === 'cep' || next.geo === 'rua' ? APPROX_M : NEXT_M;
      const hit = m(next) <= limit ? next : acc > 40 ? undefined : list.slice(1).find(d => !said.current.has(d.id) && d.geo !== 'cep' && d.geo !== 'rua' && m(d) <= OTHER_M);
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

