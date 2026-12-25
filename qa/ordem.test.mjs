// Otimizador e GPS com tempos e trajetos reais das ruas de Três Lagoas (OSRM, 25/12/2026, 100 casas do IBGE).
// `otimo` foi calculado por um programa à parte (LKH, via elkai): aqui só se mede a distância até ele.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { lib, setup } from './route-load.mjs';
import MemDexie from './route-memdexie.mjs';
setup({ dexie: { default: MemDexie }, casas: { loadCasas: async () => null, reviewDay: () => new Map(), approxArea: async () => null, decide: () => ({ pick: null }), sure: () => null } });
const T = JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL('./dados/ruas-tl.json.gz', import.meta.url))));
const { solveOrder, osrmMatrix } = await lib('geo'), N = await lib('nav');
const c = (a, b) => T.d[a][b] / 600 + T.k[a][b] * .00015;

test('a ordem fica a menos de 1% da melhor possível (na média) e nunca passa de 4%', () => {
  let soma = 0, exatas = 0;
  for (const r of T.rotas) {
    const o = solveOrder(r.ids.map(a => r.ids.map(b => c(a, b))), r.closed, 250); assert.equal(o[0], 0); assert.equal(new Set(o).size, r.ids.length);
    let s = 0; for (let i = 0; i < o.length - 1; i++) s += c(r.ids[o[i]], r.ids[o[i + 1]]); if (r.closed) s += c(r.ids[o.at(-1)], 0);
    const perda = s / r.otimo - 1; soma += perda; if (perda < .0005) exatas++; assert.ok(perda < .04, `${r.ids.length} paradas: ${(perda * 100).toFixed(2)}%`); if (r.ids.length <= 13) assert.ok(perda < .0005, 'rota curta tem de ser exata');
  }
  assert.ok(soma / T.rotas.length < .01); assert.ok(exatas / T.rotas.length > .6);
});
test('o mesmo pedido dá sempre a mesma ordem', () => {
  const r = T.rotas.find(x => x.ids.length === 13), m = r.ids.map(a => r.ids.map(b => c(a, b))); assert.deepEqual(solveOrder(m, true), solveOrder(m, true));
});
test('mais de 100 paradas: junta vários pedidos e cada par fica com o tempo certo', async () => {
  const pts = Array.from({ length: 160 }, (_, i) => ({ lat: T.P[i % 100][0], lng: T.P[i % 100][1] })), idx = new Map(T.P.map(([a, b], i) => [`${b.toFixed(6)},${a.toFixed(6)}`, i])); let n = 0;
  const F = globalThis.fetch, on = Object.getOwnPropertyDescriptor(globalThis, 'navigator'); Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });
  globalThis.fetch = async u => { n++; if (n === 1) throw new Error('primeiro servidor caiu'); const q = String(u).match(/driving\/([^?]+)/)[1].split(';').map(x => idx.get(x)); assert.ok(q.length <= 100); return new Response(JSON.stringify({ code: 'Ok', durations: q.map(a => q.map(b => T.d[a][b] / 10)), distances: q.map(a => q.map(b => T.k[a][b])) })); };
  try { const M = await osrmMatrix(pts); assert.equal(M.source, 'osrm'); assert.equal(n, 7); for (let i = 0; i < 160; i += 7) for (let j = 0; j < 160; j += 3) assert.ok(Math.abs(M.min[i][j] - T.d[i % 100][j % 100] / 600) < 1e-6 || i === j); }
  finally { globalThis.fetch = F; if (on) Object.defineProperty(globalThis, 'navigator', on); }
});
test('sem internet a navegação segue a rota salva, com curvas, em vez de linha reta', () => {
  const v = T.viagem; for (let i = 0; i < v.s.length - 1; i++) { const r = N.trechoSalvo(v.c, { lng: v.s[i][0], lat: v.s[i][1] }, { lng: v.s[i + 1][0], lat: v.s[i + 1][1] }); assert.ok(r && r.coords.length >= 2, 'trecho ' + i); assert.equal(r.steps.at(-1).type, 'arrive'); }
  assert.equal(N.trechoSalvo(v.c, { lat: -20.70, lng: -51.60 }, { lng: v.s[1][0], lat: v.s[1][1] }), null);
});
test('rota que passa duas vezes na mesma rua: a posição não pula para o outro trecho', () => {
  const g = (m, n = 0) => [-51.7 + m / 104080, -20.78 + n / 110540], coords = [g(0), g(400), g(400, 60), g(400), g(0)], cum = [0, 400, 460, 520, 920], r = { coords, cum };
  let o = null, t = 0; for (let s = 0; s < 920; s += 10) { t += 1000; const q = N.pointAt(r, s), p = N.project(r, { ...q.p, t, rumo: q.bearing }, o); o = { along: p.along, t }; assert.ok(Math.abs(p.along - s) < 30, `em ${s} deu ${p.along}`); }
});
