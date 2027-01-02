import { useEffect, useState, useSyncExternalStore } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ownsRec } from './queueCore';
import { db, firme, fixedId, getSession, onSession, save, type AnyRec, type Bill, type Checklist, type Profile, type Damage, type Delivery, type Expense, type Plan, type Recebido, type RouteStop, type Settings, type Shift, type Supplier, type Vehicle } from './db';
import { defaultSettings, type Ctx } from './calc';

export interface Data extends Ctx {
  ready: boolean;
  recebidos: Recebido[];
  checklists: Checklist[];
  plans: Plan[];
  routeStops: RouteStop[];
  profiles: Profile[];
  vehicles: Vehicle[];
}

const EMPTY: Data = {
  ready: false, settings: defaultSettings('local') as Settings, vehicle: null, vehicles: [], suppliers: [], deliveries: [],
  shifts: [], expenses: [], bills: [], recebidos: [], damages: [], checklists: [], plans: [], routeStops: [], profiles: [],
};

export function useData(): Data {
  const session = useSession();
  const rows = useLiveQuery(() => firme(() => db.recs.toArray()), [session?.teamId]);
  if (!rows) return EMPTY;
  const by: Record<string, AnyRec[]> = {};
  for (const r of rows) {
    if (r.deleted) continue;
    // só a equipe da sessão (sem conta: só este perfil); o resto fica guardado sem aparecer
    if (!session || !ownsRec(r, session)) continue;
    (by[r.kind] ||= []).push(r);
  }
  const settings = (by.settings?.[0] as Settings) || (defaultSettings(session?.teamId || 'local') as Settings);
  const vehicles = (by.vehicle || []) as Vehicle[];
  const active = vehicles.find(v => (v as any).active) || vehicles[0] || null;
  return {
    ready: true,
    settings: { ...defaultSettings(session?.teamId || 'local'), ...settings, goals: { ...defaultSettings('x').goals, ...(settings.goals || {}) } } as Settings,
    vehicle: active,
    vehicles,
    suppliers: ((by.supplier || []) as Supplier[]).sort((a, b) => a.name.localeCompare(b.name)),
    deliveries: (by.delivery || []) as Delivery[],
    shifts: (by.shift || []) as Shift[],
    expenses: ((by.expense || []) as Expense[]).sort((a, b) => b.date.localeCompare(a.date)),
    bills: ((by.bill || []) as Bill[]).sort((a, b) => a.due.localeCompare(b.due)),
    recebidos: ((by.recebido || []) as Recebido[]).sort((a, b) => a.date.localeCompare(b.date)),
    damages: (by.damage || []) as Damage[],
    checklists: ((by.checklist || []) as Checklist[]).sort((a, b) => b.date.localeCompare(a.date)),
    plans: (by.plan || []) as Plan[],
    routeStops: (by.routestop || []) as RouteStop[],
    profiles: setPhotos((by.profile || []) as Profile[]),
  };
}

export async function saveSettings(s: Settings, changes: Partial<Settings>, auto = false) {
  await save<Settings>({ ...s, ...changes, id: await fixedId('settings') } as any, auto);
}

export function useSession() {
  return useSyncExternalStore(onSession, getSession, getSession);
}

// ---- rota por hash: #ecra/sub/id ------------------------------------
function readHash() { return decodeURIComponent(location.hash.replace(/^#/, '')) || 'inicio'; }
export function useRoute() {
  const [h, setH] = useState(readHash);
  useEffect(() => {
    const f = () => { setH(readHash()); window.scrollTo({ top: 0 }); };
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);
  const parts = h.split('/');
  return { path: h, screen: parts[0], sub: parts[1], id: parts[2] };
}
export function go(path: string) { if (readHash() !== path) location.hash = path; }
export function back(fallback = 'inicio') { if (history.length > 1) history.back(); else go(fallback); }

// ---- preferências de interface (só neste aparelho) ------------------
export type Theme = 'auto' | 'claro' | 'escuro';
export function getTheme(): Theme { try { return (localStorage.getItem('b2-theme') as Theme) || 'auto'; } catch { return 'auto'; } }
export function applyTheme(t: Theme = getTheme()) {
  const root = document.documentElement;
  if (t === 'auto') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', t === 'escuro' ? 'dark' : 'light');
  try { localStorage.setItem('b2-theme', t); } catch { /* */ }
  const dark = t === 'escuro' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#0d0820' : '#4c1d95');
}

export function useOnline() {
  const [on, set] = useState(navigator.onLine);
  useEffect(() => {
    const a = () => set(true), b = () => set(false);
    window.addEventListener('online', a); window.addEventListener('offline', b);
    return () => { window.removeEventListener('online', a); window.removeEventListener('offline', b); };
  }, []);
  return on;
}

// toast simples
type Toast = { id: number; text: string; tone?: 'ok' | 'err' | 'info'; action?: { label: string; run: () => void } };
let toasts: Toast[] = [];
const tsubs = new Set<() => void>();
export function toast(text: string, tone: Toast['tone'] = 'ok', action?: Toast['action']) {
  const id = Date.now() + Math.random();
  toasts = [...toasts, { id, text, tone, action }]; if (tone === 'err') window.dispatchEvent(new CustomEvent('b2-aviso', { detail: text }));
  tsubs.forEach(f => f());
  setTimeout(() => { toasts = toasts.filter(t => t.id !== id); tsubs.forEach(f => f()); }, action ? 6000 : 3200);
}
export function useToasts() {
  return useSyncExternalStore(fn => { tsubs.add(fn); return () => { tsubs.delete(fn); }; }, () => toasts, () => toasts);
}

// fotos de perfil (sincronizadas entre as duas)
const photos = new Map<string, string>();
function setPhotos(list: Profile[]) { photos.clear(); for (const p of list) if (p.photo) photos.set(p.name.toLowerCase(), p.photo); return list; }
export function photoFor(name: string) { return photos.get(name.toLowerCase()); }
