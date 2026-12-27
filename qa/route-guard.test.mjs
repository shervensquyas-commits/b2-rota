// Regras puras + precisão dos pinos. Dados sintéticos.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SRC, lib, setup } from './route-load.mjs';

const DAY = '2026-12-24', session = { userId: 'u1', teamId: 't1' };
let answer = null; const asked = [], patched = [];
setup({
  db: { firme: f => f(), getSession: () => session, patchDeliveryGeoIfCurrent: async (d, p) => { patched.push([d.id, p]); return true; } },
  geo: { geocodeParts: async d => { asked.push(d.id); return answer; } },
  casas: { loadCasas: async () => null, reviewDay: () => new Map() },
  format: { today: () => DAY, addDays: () => '2026-12-23' },
});
const G = await lib('routeGuard'), S = await lib('geoSafety'), F = await lib('geoFix');
const row = (id, o = {}) => ({ id, status: 'pendente', ...o });

test('rota em curso: navegação aberta, chegada ou entrega tratada', () => {
  assert.equal(G.routeActive(false, [row('a', { seq: 0 }), row('b', { seq: 1 })]), false);
  assert.equal(G.routeActive(true, [row('a', { seq: 0 })]), true);
  assert.equal(G.routeActive(false, [row('a', { seq: 0, status: 'entregue' }), row('b', { seq: 1 })]), true);
  assert.equal(G.routeActive(false, [row('a', { seq: 0, arrivedAt: 'x' }), row('b', { seq: 1 })]), true);
  assert.equal(G.routeActive(false, [row('a', { status: 'entregue' }), row('b')]), false, 'sem ordem ainda não há rota');
});

test('recálculo automático só antes de começar, fora da navegação e sem ordem manual', () => {
  for (const nav of [false, true]) for (const manual of [false, true]) for (const active of [false, true])
    assert.equal(G.mayAutoOptimize({ nav, manual, active }), !nav && !manual && !active);
});

test('iniciar: ordem existente desatualizada pergunta; só calcula sem ordem', () => {
  assert.equal(G.startAction({ cached: true, stale: false, ordered: true }), 'continuar');
  assert.equal(G.startAction({ cached: true, stale: true, ordered: true }), 'perguntar');
  assert.equal(G.startAction({ cached: false, stale: false, ordered: true }), 'perguntar', 'ordem vinda de outro telemóvel');
  assert.equal(G.startAction({ cached: false, stale: false, ordered: false }), 'calcular');
  assert.equal(G.startAction({ cached: true, stale: true, ordered: false }), 'calcular');
});

test('lembrete depois da entrega: nunca a navegar nem depois de trocar de conta', () => {
  const ok = { nav: false, sameSession: true, enabled: true, manual: false, cached: true, pending: 2 };
  assert.equal(G.maySuggestRedo(ok), true);
  for (const bad of [{ nav: true }, { sameSession: false }, { enabled: false }, { manual: true }, { cached: false }, { pending: 1 }])
    assert.equal(G.maySuggestRedo({ ...ok, ...bad }), false, JSON.stringify(bad));
});

test('traçado guardado só vale para a ordem com que foi calculado', () => {
  const trips = [{ ids: ['a', 'b'] }, { ids: ['c'] }];
  assert.equal(G.sameRouteOrder(trips, ['a', 'b', 'c']), true);
  assert.equal(G.sameRouteOrder(trips, ['b', 'c']), true, 'a já foi entregue');
  assert.equal(G.sameRouteOrder(trips, ['c', 'b', 'a']), false);
  assert.equal(G.sameRouteOrder(trips, ['a', 'b', 'c', 'nova']), false);
  assert.equal(G.sameRouteOrder(undefined, ['a']), false);
});

test('pino manual: chegar à porta ou trocar a ordem não conta como pino alterado', () => {
  const at = '2026-12-24T10:00:00.000Z', later = '2026-12-24T11:00:00.000Z';
  const d = { id: 'a', lat: -20.78, lng: -51.7, geo: 'manual', updated_at: later };
  const sig = S.pinRouteSignature([d], null, { mode: 'tudo' }, { type: 'auto' });
  assert.equal(S.manualPinNewerThanCache([d], at, sig), false);
  assert.equal(S.manualPinNewerThanCache([{ ...d, lng: -51.71 }], at, sig), true, 'só a longitude mudou');
  assert.equal(S.manualPinNewerThanCache([d], at, 'assinatura-antiga'), true, 'cache antiga continua conservadora');
});

test('revalidateGeo nunca piora a precisão', async () => {
  const run = async (geo, next) => {
    asked.length = patched.length = 0; answer = next && { lat: -20.79, lng: -51.72, precision: next };
    await F.revalidateGeo([{ id: 'a', status: 'pendente', date: DAY, street: 'Rua Teste', lat: -20.78, lng: -51.7, geo }]);
    return patched.length;
  };
  navigator.onLine = true; // sem isto a função sai antes da busca e o teste não provaria nada
  try {
    assert.equal(await run('rua', 'cep'), 0, 'rua não vira zona de CEP'); assert.deepEqual(asked, ['a'], 'a busca correu mesmo');
    assert.equal(await run(undefined, 'cep'), 0, 'precisão desconhecida não vira zona de CEP'); assert.deepEqual(asked, ['a']);
    assert.equal(await run('rua', null), 0);
    assert.equal(await run('rua', 'num'), 1); assert.equal(patched[0][1].geo, 'num');
    assert.equal(await run('cep', 'rua'), 1);
    assert.equal(await run('manual', 'num'), 0); assert.deepEqual(asked, [], 'pino manual nem é consultado');
  } finally { navigator.onLine = false; }
});

test('LiveRoute (verificação do texto do ficheiro): sem cálculo, GPS pontual ou gravação', async () => {
  const src = await readFile(new URL('components/LiveRoute.tsx', SRC), 'utf8');
  for (const banned of ['runOptimize', 'fixNow', 'patch(', 'patch<', 'meta.put', 'seq:']) assert.equal(src.includes(banned), false, banned);
});
