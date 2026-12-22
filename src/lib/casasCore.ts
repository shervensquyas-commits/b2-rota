// Localizador de casas com o cadastro do IBGE (CNEFE 2022). Sem dependências do navegador: dá para testar à parte.
// Ideia: numa rua o número é, em regra, a distância em metros. Por isso as casas vizinhas (em número)
// têm de estar perto umas das outras. Cada posição candidata recebe "votos" das casas vizinhas:
// um ponto errado, isolado do resto da rua, não tem votos e é rejeitado.
export interface Pt { lat: number; lng: number }
export type RuaRaw = [string, string, string, number[]];
export interface CasasIndex { v: number; ruas: RuaRaw[] }
interface House { n: number; lat: number; lng: number; cep: string; loc: string }
interface Street { name: string; tk: string[]; houses: House[] }
export interface Cand extends Pt { score: number; votes: number; exact: boolean; gap: number }

const fold = (t: string) => (t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const TYPES = new Set(['rua', 'avenida', 'av', 'r', 'travessa', 'tv', 'viela', 'alameda', 'al', 'praca', 'rodovia', 'estrada', 'beco', 'passagem']);
const DROP = new Set(['de', 'da', 'do', 'dos', 'das', 'e', 'doutor', 'dr', 'doutora', 'dra', 'coronel', 'cel', 'professor', 'prof', 'professora', 'profa', 'engenheiro', 'eng', 'presidente', 'pres', 'general', 'gal', 'marechal', 'capitao', 'cap', 'tenente', 'ten', 'senador', 'sen', 'deputado', 'dep', 'vereador', 'ver', 'advogado', 'adv', 'farmaceutico', 'farm', 'dentista', 'padre', 'pe', 'dom', 'jornalista', 'sargento', 'sgt', 'comendador', 'major', 'maj', 'projetada', 'proj']);
const NUMW: Record<string, string> = { um: '1', dois: '2', tres: '3', quatro: '4', cinco: '5', seis: '6', sete: '7', oito: '8', nove: '9', dez: '10', quinze: '15' };
/** Palavras que identificam a rua (sem tipo, títulos nem complementos). */
export function tokens(raw: string): string[] {
  const base = fold(raw).split(/\s[-–]\s|\s\/\s|\(/)[0].replace(/[^a-z0-9 ]/g, ' ');
  const w = base.split(/\s+/).filter(Boolean);
  if (w.length > 1 && TYPES.has(w[0])) w.shift();
  const keep = w.filter(x => !DROP.has(x)).map(x => NUMW[x] ?? x.replace(/^0+(?=\d)/, '')).filter(x => x.length > 1 || w.length <= 2 || /\d/.test(x));
  const out = keep.length ? keep : w;
  return w.some(x => x === 'projetada') ? ['projetada', ...out.filter(x => x !== 'projetada')] : out;
}
const sound = (w: string) => w.replace(/ph/g, 'f').replace(/th/g, 't').replace(/y/g, 'i').replace(/[zç]/g, 's').replace(/w/g, 'v').replace(/(.)\1/g, '$1').replace(/h/g, '');
function lev1(a: string, b: string) { // distância ≤ 1
  if (a === b) return true; if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++;
  let j = 0; while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  return Math.max(a.length, b.length) - i - j <= 1;
}
const same = (a: string, b: string) => { if (a === b) return true; const x = sound(a), y = sound(b); return x === y || (x.length >= 5 && y.length >= 5 && lev1(x, y)); };
/** Semelhança 0..1 (F1) entre nomes de rua já em palavras. */
export function nameSim(a: string[], b: string[]) {
  if (!a.length || !b.length) return 0;
  const used = new Set<number>(); let hit = 0;
  for (const w of a) { const k = b.findIndex((x, i) => !used.has(i) && same(w, x)); if (k >= 0) { used.add(k); hit++; } }
  return (2 * hit) / (a.length + b.length);
}
export const distM = (a: Pt, b: Pt) => Math.hypot((a.lat - b.lat) * 110540, (a.lng - b.lng) * 104080); // latitude de Três Lagoas

export class Casas {
  streets: Street[] = [];
  byCep = new Map<string, House[]>();
  constructor(ix: CasasIndex) {
    const m = new Map<string, Street>();
    for (const [name, loc, cep, a] of ix.ruas) {
      const tk = tokens(name); const k = tk.join(' ');
      const s = m.get(k) || m.set(k, { name, tk, houses: [] }).get(k)!;
      for (let i = 0; i < a.length; i += 3) {
        const h = { n: a[i], lat: -20.66 - a[i + 1] / 1e5, lng: -51.58 - a[i + 2] / 1e5, cep, loc: fold(loc) };
        s.houses.push(h); (this.byCep.get(cep) || this.byCep.set(cep, []).get(cep)!).push(h);
      }
    }
    this.streets = [...m.values()];
  }
  /** Casas de uma rua (junta grafias muito parecidas do mesmo nome). */
  housesOf(street: string): { houses: House[]; sim: number } {
    const t = tokens(street); let best = 0; const sc: [Street, number][] = [];
    for (const s of this.streets) { const v = nameSim(t, s.tk); if (v >= 0.66) { sc.push([s, v]); if (v > best) best = v; } }
    if (best < 0.66) return { houses: [], sim: 0 };
    return { houses: sc.filter(x => x[1] >= best - 0.01).flatMap(x => x[0].houses), sim: best };
  }
  /** Posições possíveis de uma morada, da mais provável para a menos. */
  find(p: { street: string; number: string; district?: string; cep?: string }): Cand[] {
    const n = +String(p.number || '').replace(/\D/g, ''); if (!n) return [];
    const { houses, sim } = this.housesOf(p.street); if (!houses.length) return [];
    const near = houses.filter(h => Math.abs(h.n - n) <= 220);
    const cep = String(p.cep || '').replace(/\D/g, ''); const loc = tokens((p.district || '').replace(/^(jardim|jd|vila|parque|residencial)\s/i, ''));
    const out: Cand[] = [];
    for (const c of near) {
      const gap = Math.abs(c.n - n);
      let votes = 0;
      for (const q of near) if (q !== c) { const dn = Math.abs(q.n - c.n); if (distM(q, c) <= dn * 1.35 + 70) votes += 1 / (1 + Math.abs(q.n - n) / 40); }
      let score = (0.35 + votes) / (1 + gap / 25);
      if (cep.length === 8 && !/000$/.test(cep) && c.cep === cep) score *= 2.2;
      if (loc.length && nameSim(loc, tokens(c.loc.replace(/^(jardim|vila|parque|residencial)\s/, ''))) >= 0.66) score *= 1.8;
      if (c.loc === 'rural') score *= 0.3;
      out.push({ lat: c.lat, lng: c.lng, score: score * sim, votes, exact: gap === 0, gap });
    }
    out.sort((a, b) => b.score - a.score);
    // junta candidatos do mesmo sítio e afina a posição entre as casas vizinhas
    const res: Cand[] = [];
    for (const c of out) if (!res.some(r => distM(r, c) < 260)) res.push(c);
    return res.slice(0, 4).map(c => (c.gap <= 8 ? c : { ...c, ...this.between(near, c, n) }));
  }
  private between(near: House[], c: Pt & { gap: number }, n: number): Pt {
    const loc = near.filter(h => distM(h, c) <= Math.abs(h.n - n) * 1.35 + c.gap * 1.35 + 70);
    const lo = loc.filter(h => h.n < n).sort((a, b) => b.n - a.n)[0], hi = loc.filter(h => h.n > n).sort((a, b) => a.n - b.n)[0];
    if (lo && hi && distM(lo, hi) <= (hi.n - lo.n) * 1.5 + 60) { const t = (n - lo.n) / (hi.n - lo.n); return { lat: lo.lat + (hi.lat - lo.lat) * t, lng: lo.lng + (hi.lng - lo.lng) * t }; }
    return { lat: c.lat, lng: c.lng };
  }
  /** Um ponto de outro serviço faz sentido para esta morada? null = não dá para saber. */
  check(p: { street: string; number: string }, at: Pt): boolean | null {
    const n = +String(p.number || '').replace(/\D/g, ''); if (!n) return null;
    const { houses, sim } = this.housesOf(p.street); if (sim < 0.85) return null;
    const near = houses.filter(h => Math.abs(h.n - n) <= 250); if (near.length < 3) return null;
    return near.filter(h => distM(h, at) <= Math.abs(h.n - n) * 1.35 + 180).length >= Math.min(3, near.length * 0.2);
  }
  /** Rua conhecida mas sem casas perto deste número: usa a casa de número mais próximo (aproximado). */
  loose(p: { street: string; number: string }): Pt | null {
    const n = +String(p.number || '').replace(/\D/g, ''); const { houses, sim } = this.housesOf(p.street);
    if (sim < 0.85 || !houses.length) return null;
    if (!n) return medianPt(houses, 500);
    const h = [...houses].sort((a, b) => Math.abs(a.n - n) - Math.abs(b.n - n))[0];
    return Math.abs(h.n - n) <= 700 ? { lat: h.lat, lng: h.lng } : null;
  }
  /** Zona pelo CEP. Mesmo CEP com outro nome = rua que mudou de nome (usa o número). CEP que ainda não
   *  existia no Censo: os CEPs seguidos ficam lado a lado, por isso usa os vizinhos. */
  cepArea(cep?: string, number?: string): (Pt & { near: boolean }) | null {
    const c = String(cep || '').replace(/\D/g, ''); if (c.length !== 8 || /000$/.test(c)) return null;
    const n = +String(number || '').replace(/\D/g, '');
    const own = this.byCep.get(c);
    if (own?.length) {
      const h = n ? [...own].sort((a, b) => Math.abs(a.n - n) - Math.abs(b.n - n))[0] : null;
      if (h && Math.abs(h.n - n) <= 120) return { lat: h.lat, lng: h.lng, near: false };
      const m = medianPt(own, 600); if (m) return { ...m, near: false };
    }
    const pts: Pt[] = []; const base = +c;
    for (let d = 1; d <= 9 && pts.length < 5; d++) for (const k of [base - d, base + d]) {
      const hs = this.byCep.get(String(k)); if (!hs || hs.length < 5) continue;
      const m = medianPt(hs, 700); if (m) pts.push(m);
    }
    const m = pts.length >= 2 ? centerPt(pts, 650) : null;
    return m ? { ...m, near: true } : null;
  }
}
export function medianPt(a: Pt[], maxSpread: number): Pt | null {
  if (!a.length) return null;
  const md = (v: number[]) => v.sort((x, y) => x - y)[v.length >> 1];
  const m = { lat: md(a.map(x => x.lat)), lng: md(a.map(x => x.lng)) };
  const d = a.map(x => distM(x, m)).sort((x, y) => x - y);
  return d[Math.floor(d.length * 0.75)] <= maxSpread ? m : null;
}
/** Ponto com mais vizinhos à volta (ignora os que caem noutro lado da cidade). */
export function centerPt(a: Pt[], r: number): Pt | null {
  let best: Pt[] = []; for (const x of a) { const g = a.filter(y => distM(x, y) <= r); if (g.length > best.length) best = g; }
  return best.length >= 2 && best.length >= a.length * 0.5 ? { lat: best.reduce((t, x) => t + x.lat, 0) / best.length, lng: best.reduce((t, x) => t + x.lng, 0) / best.length } : null;
}
