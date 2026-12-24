// Complemento ao freeze 1900: precisão do GPS e marca de ordem manual por conta. Só dados fictícios, sem rede.
// node --experimental-transform-types --test qa/route-gps-1900.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { lib, setup } from './route-load.mjs';
import MemDexie from './route-memdexie.mjs';

const DAY = '2026-12-24', WEST = { lat: -20.79, lng: -51.714, label: 'GPS atual' };
setup({ dexie: { default: MemDexie }, casas: { loadCasas: async () => null, reviewDay: () => new Map(), approxArea: async () => null, decide: () => ({ pick: null }), sure: () => null }, report: { autoTelemetry: () => {} }, store: { toast: () => {} }, react: { useEffect: () => {}, useState: v => [v, () => {}] } });
const nav = globalThis.navigator;
const { setSession } = await lib('db'), { isManual, setManual } = await lib('optimize'), { resolveRouteStart, usableGps } = await lib('routeStart'), { fixNow } = await lib('device');

test('ordem manual: a marca não passa de uma conta para outra; a antiga continua a proteger', async () => {
  const A = { mode: 'cloud', userId: 'a', teamId: 'EQUIPE_A', name: 'QA A' }, B = { mode: 'cloud', userId: 'b', teamId: 'EQUIPE_B', name: 'QA B' };
  await setSession(A); setManual(DAY, true); assert.ok(isManual(DAY)); await setSession(B); assert.ok(!isManual(DAY)); setManual(DAY, false);
  await setSession(A); assert.ok(isManual(DAY), 'limpar em B não limpa A'); setManual(DAY, false); assert.ok(!isManual(DAY));
  localStorage.setItem('b2-manual:' + DAY, '1'); assert.ok(isManual(DAY)); setManual(DAY, false); assert.ok(!isManual(DAY));
});
test('5. origem: GPS até 120 m; pior que isso é recusado e nada muda', async () => {
  const args = { choice: { type: 'auto' }, today: true, base: null, all: [], pending: [], inside: () => true, address: () => '' }, at = acc => ({ ...args, gps: async () => ({ ...WEST, acc }) });
  assert.equal((await resolveRouteStart(at(120))).source, 'gps'); for (const acc of [121, 300, 499, NaN]) await assert.rejects(resolveRouteStart(at(acc)), /impreciso/);
  assert.equal(usableGps({ ...WEST, acc: 400 }, () => true, 500), true, 'marcador da navegação mantém a tolerância que tinha');
});
test('5. fixNow espera por leitura melhor, devolve a mais precisa e desliga o GPS', async () => {
  let cleared = 0; const fix = (acc, age = 0) => ({ timestamp: Date.now() - age, coords: { latitude: -20.79, longitude: -51.7, accuracy: acc } });
  const gps = (first, later) => { nav.geolocation = { getCurrentPosition: ok => ok(first), watchPosition: ok => { later.forEach((p, i) => setTimeout(() => ok(p), 5 + i * 5)); return 7; }, clearWatch: id => { assert.equal(id, 7); cleared++; } }; };
  gps(fix(800), [fix(90), fix(20), fix(5)]); assert.equal((await fixNow(500)).acc, 20); assert.equal(cleared, 1);
  gps(fix(800), [fix(90), fix(150)]); assert.equal((await fixNow(-1400)).acc, 90, 'fim do tempo: a melhor que houve'); assert.equal(cleared, 2);
  gps(fix(800), [fix(3, 60000)]); assert.equal((await fixNow(-1450)).acc, 800, 'leitura velha não conta');
  gps(fix(17), []); assert.equal((await fixNow(100)).acc, 17); gps(fix(17, 60000), []); assert.equal(await fixNow(100, 10000), null); delete nav.geolocation;
});
