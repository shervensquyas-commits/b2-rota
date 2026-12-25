// Filtro do GPS da navegação. Puro (sem tela nem sensor): recebe leituras e diz em quais confiar.
export interface Fix { lat: number; lng: number; acc: number; t: number; speed?: number | null; heading?: number | null }
export interface Track { pos: Fix | null; seen: number; bad: number; err: string; jump: Fix | null; jumps: number }
export type Why = 'ok' | 'invalido' | 'velho' | 'impreciso' | 'fora' | 'tremor' | 'salto';
export type Signal = 'bom' | 'fraco' | 'sem';
export const NAV_ACC = 120;  // acima disto pode ser outro quarteirão: não mexe no carro
export const SURE_ACC = 50;  // para dizer "chegou" ou mudar o caminho é preciso mais certeza
const MAX_V = 45;            // m/s (160 km/h): mais do que isto entre duas leituras é erro do aparelho
export const newTrack = (): Track => ({ pos: null, seen: 0, bad: 0, err: '', jump: null, jumps: 0 });

export function metres(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const k = Math.PI / 180, x = (b.lng - a.lng) * k * Math.cos((a.lat + b.lat) / 2 * k), y = (b.lat - a.lat) * k; return Math.hypot(x, y) * 6371000;
}
export function feed(tr: Track, f: Fix, now: number, inside: (p: { lat: number; lng: number }) => boolean): { track: Track; why: Why } {
  const no = (why: Why, extra: Partial<Track> = {}) => ({ track: { ...tr, seen: now, bad: tr.bad + 1, ...extra }, why });
  if (![f.lat, f.lng, f.acc, f.t].every(Number.isFinite) || Math.abs(f.lat) > 90 || Math.abs(f.lng) > 180 || f.acc < 0) return no('invalido');
  if (now - f.t > 10000 || f.t - now > 1000) return no('velho');
  if (f.acc > NAV_ACC) return no('impreciso');
  if (!inside(f)) return no('fora');
  const yes = () => ({ track: { pos: f, seen: now, bad: 0, err: '', jump: null, jumps: 0 }, why: 'ok' as Why });
  const p = tr.pos; if (!p) return yes();
  if (f.t < p.t) return no('velho');
  const dt = Math.max(0.5, (f.t - p.t) / 1000), d = metres(p, f);
  // leitura bem pior logo a seguir a uma boa: é o sinal a tremer, não o carro a andar
  if (f.acc > 40 && f.acc > p.acc * 2 && dt < 8 && d < f.acc) return no('tremor');
  if ((d - f.acc - p.acc) / dt > MAX_V) {
    // salto impossível: só acredita se três leituras seguidas concordarem no lugar novo
    const same = tr.jump && metres(tr.jump, f) < 150; const jumps = same ? tr.jumps + 1 : 1;
    if (jumps < 3) return no('salto', { jump: f, jumps });
  }
  return yes();
}
export const failed = (tr: Track, err: string, now: number): Track => ({ ...tr, err, bad: tr.bad + 1, seen: now });

/** Parado, o celular deixa de mandar leituras: isso não é sinal perdido. */
export function signal(tr: Track, now: number): Signal {
  if (!tr.pos) return 'sem'; const age = now - tr.pos.t, still = (tr.pos.speed ?? 0) < 1.5;
  if (tr.err || tr.bad >= 2) return age > 60000 ? 'sem' : age > 6000 ? 'fraco' : 'bom';
  return age <= 12000 || (still && age <= 90000) ? 'bom' : age <= 90000 ? 'fraco' : 'sem';
}

/** Chegada: duas leituras boas perto do ponto (a andar, 40 m; quase parada, 60 m). */
export interface Near { id: string; n: number; t: number; ok: boolean }
export function arrive(prev: Near | null, id: string, dist: number, f: Fix): Near {
  const p = prev?.id === id ? prev : { id, n: 0, t: 0, ok: false }; if (p.ok) return dist > 150 && f.acc <= SURE_ACC ? { id, n: 0, t: 0, ok: false } : p;
  if (f.acc > SURE_ACC) return p; if (dist > ((f.speed ?? 0) > 1.5 ? 40 : 60)) return { id, n: 0, t: 0, ok: false };
  const n = p.n + 1, t = p.t || f.t; return { id, n, t, ok: (n >= 2 && f.t - t >= 1500) || (dist < 25 && f.acc <= 15 && (f.speed ?? 9) < 1.5) };
}
/** Saiu do caminho: três leituras boas seguidas fora da linha, a andar. */
export interface Off { n: number; t: number; go: boolean }
export function offRoute(prev: Off | null, off: number, f: Fix): Off {
  const zero = { n: 0, t: 0, go: false }; if (f.acc > SURE_ACC) return prev ? { ...prev, go: false } : zero;
  if (off <= Math.max(60, f.acc * 1.5 + 30)) return zero; if (f.speed != null && f.speed < 1) return prev ? { ...prev, go: false } : zero;
  const n = (prev?.n || 0) + 1, t = prev?.t || f.t; return { n, t, go: n >= 3 && f.t - t >= 3000 };
}
