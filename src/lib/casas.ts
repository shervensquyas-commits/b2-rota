import { db, mine, type Delivery, type LatLng } from './db';
import { Casas, distM, medianPt, nameSim, tokens, type Cand } from './casasCore';

// Guarda no telemóvel o cadastro de casas da cidade (IBGE) e escolhe a posição certa de cada morada.
const KEY = 'casas1';
let inst: Casas | null = null; let loading: Promise<Casas | null> | null = null; let failedAt = 0;
export function loadCasas(): Promise<Casas | null> {
  if (inst) return Promise.resolve(inst);
  if (loading) return loading;
  if (Date.now() - failedAt < 60e3) return Promise.resolve(null);
  loading = (async () => {
    try {
      let ix = (await db.meta.get(KEY))?.value;
      if (!ix && navigator.onLine) {
        const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 25000);
        const r = await fetch('/api/casas', { signal: ctl.signal }); clearTimeout(t);
        if (r.ok) { const j = await r.json(); if (Array.isArray(j?.ruas) && j.ruas.length > 100) { ix = j; await db.meta.put({ key: KEY, value: j }); } }
      }
      if (ix) inst = new Casas(ix); else failedAt = Date.now();
    } catch { failedAt = Date.now(); }
    loading = null; return inst;
  })();
  return loading;
}

type Addr = { street: string; number: string; district?: string; cep?: string };
export type Pick = LatLng & { precision: 'num' | 'interp' };
const asPick = (c: Cand): Pick => ({ lat: c.lat, lng: c.lng, precision: c.gap <= 12 ? 'num' : 'interp' });

/** Junta o cadastro com o ponto de outro serviço (se houver) e decide. null = o cadastro não sabe melhor. */
export function decide(c: Casas, a: Addr, ext: LatLng | null, cands = c.find(a)): { pick: Pick | null; badExt: boolean } {
  const top = cands[0];
  const ok = ext ? c.check(a, ext) : null;
  if (!top) return { pick: null, badExt: ok === false };
  if (ext) {
    const m = cands.find(x => distM(x, ext) < 160);
    if (m && (m.exact || top.score <= m.score * 3)) return { pick: null, badExt: false }; // os dois concordam
    if (!m && ok !== false && !(top.exact && top.votes >= 3)) return { pick: null, badExt: false };
  }
  if (top.score < 0.6 || (!top.exact && top.votes < 1)) return { pick: null, badExt: ok === false };
  return { pick: asPick(top), badExt: ok === false };
}
/** O cadastro resolve sozinho, sem dúvida? (não precisa de internet) */
export function sure(cands: Cand[]): Pick | null {
  const [a, b] = cands;
  return a && a.gap <= 12 && a.votes >= 2 && (!b || b.score < a.score * 0.35) ? asPick(a) : null;
}

/** Confere os pontos de um dia inteiro: tira os errados e, quando a mesma rua e número existem
 *  em dois sítios da cidade, fica com o que está ao pé das outras entregas. Devolve id → ponto novo. */
export function reviewDay(c: Casas, list: Delivery[]): Map<string, Pick> {
  const out = new Map<string, Pick>();
  const work = list.filter(d => d.street && d.geo !== 'manual').map(d => {
    const a = { street: d.street, number: d.number, district: d.district, cep: d.cep };
    const at = d.lat != null && d.lng != null ? { lat: d.lat, lng: d.lng } : null;
    const cands = c.find(a); const r = decide(c, a, at && d.geo === 'num' ? at : null, cands);
    // ponto que não é "número exato": se o cadastro não o contradiz e está perto, fica como está
    const pos: LatLng | null = r.pick ?? at;
    return { d, at, cands, pos, pick: r.pick };
  });
  const anchors: { id: string; p: LatLng }[] = [];
  for (const w of work) { const [x, y] = w.cands; if (w.pos && (!x || !y || y.score < x.score * 0.35)) anchors.push({ id: w.d.id, p: w.pos }); }
  for (const d of list) if (d.geo === 'manual' && d.lat != null) anchors.push({ id: d.id, p: { lat: d.lat, lng: d.lng! } });
  const near = (p: LatLng, id: string) => { const v = anchors.filter(a => a.id !== id).map(a => distM(a.p, p)).sort((x, y) => x - y).slice(0, 3); return v.length === 3 ? (v[0] + v[1] + v[2]) / 3 : NaN; };
  for (const w of work) {
    let pick = w.pick, pos = w.pos;
    const [x, y] = w.cands;
    if (pos && x && y && y.score >= x.score * 0.35) {
      const here = near(pos, w.d.id);
      const alt = w.cands.filter(k => k.score >= x.score * 0.35 && distM(k, pos!) > 260).map(k => ({ k, n: near(k, w.d.id) })).sort((a, b) => a.n - b.n)[0];
      if (alt && here > 900 && alt.n < here * 0.45) { pick = asPick(alt.k); pos = pick; }
    }
    if (pick && (!w.at || distM(pick, w.at) > 120)) out.set(w.d.id, pick);
  }
  return out;
}

/** CEP da rua nos Correios (ViaCEP), quando a entrega vem sem CEP ou o CEP é geral. */
async function cepOf(a: Addr): Promise<string | null> {
  const own = String(a.cep || '').replace(/\D/g, ''); if (own.length === 8 && !/000$/.test(own)) return own;
  const q = a.street.replace(/^(rua|r|avenida|av|travessa|tv|viela|alameda|al)\.?\s+/i, '').trim(); if (q.length < 4) return null;
  const key = 'cepq:' + q.toLowerCase(); let list = (await db.meta.get(key))?.value as any[] | undefined;
  if (!list) {
    if (!navigator.onLine) return null;
    try {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 9000);
      const r = await fetch(`https://viacep.com.br/ws/MS/${encodeURIComponent('Três Lagoas')}/${encodeURIComponent(q)}/json/`, { signal: ctl.signal }); clearTimeout(t);
      const j = await r.json(); list = Array.isArray(j) ? j : []; await db.meta.put({ key, value: list });
    } catch { return null; }
  }
  const n = +String(a.number || '').replace(/\D/g, ''); const tk = tokens(a.street), dt = tokens(a.district || '');
  const fits = (c: string) => { // "de 2301/2302 ao fim", "até 2299/2300", "de 101 a 499 - lado ímpar"
    const v = (c || '').match(/\d+/g)?.map(Number) || []; if (!n || !v.length) return true;
    if (/^at/i.test(c)) return n <= Math.max(...v); if (/ao fim/i.test(c)) return n >= Math.min(...v);
    return n >= Math.min(...v) && n <= Math.max(...v);
  };
  const ok = list.filter(x => nameSim(tk, tokens(x.logradouro || '')) >= 0.8 && fits(x.complemento));
  const byD = ok.filter(x => dt.length && nameSim(dt, tokens(x.bairro || '')) >= 0.6);
  const pick = byD[0] || (ok.length === 1 ? ok[0] : null);
  return pick ? String(pick.cep).replace(/\D/g, '') : null;
}

/** Morada que nenhum mapa conhece: põe na zona certa (marcada como aproximada). */
export async function approxArea(c: Casas | null, a: Addr): Promise<LatLng | null> {
  const l = c?.loose(a); if (l) return l;
  const z = c?.cepArea((await cepOf(a)) || undefined, a.number); if (z) return { lat: z.lat, lng: z.lng };
  const key = tokens(a.district || '').join(' '); if (key.length < 4 || key === 'centro' || /^tres lagoas/.test(key)) return null;
  const recs = (await db.recs.where('kind').equals('delivery').toArray().catch(() => [])) as unknown as Delivery[];
  const same = recs.filter(d => mine(d) && d.lat != null && d.geo && d.geo !== 'rua' && tokens(d.district || '').join(' ') === key).map(d => ({ lat: d.lat!, lng: d.lng!, sure: d.geo !== 'cep' }));
  const exact = same.filter(x => x.sure);
  return exact.length >= 2 ? medianPt(exact, 700) : same.length ? medianPt(same, 700) : null;
}
