// runOptimize, planRoutes, db.ts e queueCore reais, offline (distâncias estimadas) e com até 7 paradas: resultado determinístico.
// Só o Dexie é imitado (route-memdexie.mjs, em memória): o comportamento em IndexedDB fica para o teste no navegador.
import test from 'node:test';
import assert from 'node:assert/strict';
import { lib, setup } from './route-load.mjs';
import MemDexie, { data, hooks, inTransaction } from './route-memdexie.mjs';

const DAY = '2026-12-24', OLD = '2026-12-24T09:00:00.000Z', NEWER = '2026-12-24T09:30:00.000Z';
const A = { mode: 'cloud', userId: 'u1', teamId: 't1', name: 'QA A' }, B = { ...A, userId: 'u2', name: 'QA B' };
let casas = null, fixes = new Map(), synced = 0, telemetry = 0, events = 0;
setup({
  dexie: { default: MemDexie },
  casas: { loadCasas: async () => casas, reviewDay: () => fixes, approxArea: async () => null, decide: () => ({ pick: null }), sure: () => null },
  report: { autoTelemetry: () => { telemetry++; } }, store: { toast: () => {} }, format: { today: () => DAY, addDays: () => DAY },
});
const D = await lib('db'), O = await lib('optimize'), S = await lib('geoSafety'), { addrKey } = await lib('geo');
D.setAfterWrite(() => { synced++; }); window.addEventListener('b2-route', () => { events++; });
const recs = { get: id => data.recs.get(id), values: () => data.recs.values() };

const d = (id, lng, o = {}) => ({ id, kind: 'delivery', team_id: 't1', created_by: 'u1', updated_at: OLD, date: DAY, status: 'pendente', street: 'Rua ' + id, number: '1', complement: '', district: 'Centro', city: 'Três Lagoas', cep: '', lat: -20.78, lng, geo: 'num', packages: 1, notes: 'nota ' + id, ...o });
const s = { base: null, endAtBase: false, tripCapacity: 80, detour: 1.3, speedKmh: 28 };
const start = { lat: -20.78, lng: -51.699 };
async function reset(list, session = A) {
  hooks.put = null; casas = null; fixes = new Map(); localStorage.clear();
  for (const t of ['recs', 'outbox', 'meta', 'blobs']) data[t] = new Map();
  await D.setSession(session); for (const x of list) data.recs.set(x.id, structuredClone(x));
  synced = telemetry = events = 0;
}
const snap = () => structuredClone({ recs: [...data.recs], outbox: [...data.outbox], cache: data.meta.get(O.routeKey(DAY)) });
const run = (list, extra = {}) => { const pending = list.filter(x => x.status === 'pendente'); return O.runOptimize({ all: list, pending, base: list, date: DAY, s, model: { stopMin: 4, driveFactor: 1, samples: 0 }, sp: start, sigOf: l => S.pinRouteSignature(l, null, 'z', 's'), startSource: 'gps', ...extra }); };
const order = () => [...recs.values()].filter(x => x.status === 'pendente').sort((a, b) => a.trip - b.trip || a.seq - b.seq).map(x => x.id);
const groups = (list, near) => S.groupStops(list, addrKey, near).map(g => g.map(x => x.id));

test('mesma rua e número em bairros, cidades ou CEPs diferentes são paradas diferentes', () => {
  const same = { street: 'Rua X', number: '10' };
  assert.deepEqual(groups([d('a', -51.70, same), d('b', -51.73, { ...same, district: 'Jardim' })]), [['a'], ['b']]);
  assert.deepEqual(groups([d('a', -51.70, same), d('b', -51.73, { ...same, city: 'Outra' })]), [['a'], ['b']]);
  assert.deepEqual(groups([d('a', -51.70, { ...same, cep: '79600001' }), d('b', -51.73, { ...same, cep: '79600-002' })]), [['a'], ['b']]);
  assert.deepEqual(groups([d('a', -51.70, same), d('b', -51.73, { ...same, number: '10A' })]), [['a'], ['b']]);
});

test('mesma morada continua uma parada; contexto em falta só junta se estiver perto', () => {
  const same = { street: 'Av. X', number: '10' };
  assert.deepEqual(groups([d('a', -51.70, same), d('b', -51.70, { ...same, street: 'Avenida X' })]), [['a', 'b']]);
  assert.deepEqual(groups([d('a', -51.70, same), d('b', -51.7005, { ...same, district: '' })]), [['a', 'b']]);
  assert.deepEqual(groups([d('a', -51.70, same), d('b', -51.73, { ...same, district: '' })]), [['a'], ['b']]);
});

test('pino manual dá o ponto só à mesma morada', () => {
  const same = { street: 'Rua X', number: '10' };
  assert.deepEqual(groups([d('r', -51.73, { ...same, geo: 'rua' }), d('m', -51.70, { ...same, geo: 'manual' })]), [['m', 'r']]);
  assert.deepEqual(groups([d('v', -51.70), d('m', -51.70005, { geo: 'manual' })]), [['v', 'm']], 'vizinha a 5 m não empresta o pino');
});

test('repro QA: mesmo ponto não junta bairro e CEP diferentes', () => {
  const x = { street: 'Rua X', number: '10', city: 'QA', lat: 1, lng: 1, geo: 'rua' };
  const list = [{ ...x, id: 'a', district: 'Centro', cep: '12345678' }, { ...x, id: 'b', district: 'Jardim', cep: '12345679' }];
  assert.deepEqual(S.groupStops(list, () => 'rua x,10').map(g => g.map(d => d.id)), [['a'], ['b']]);
});

test('distância não vence conflito conhecido de bairro, cidade ou CEP', () => {
  const same = { street: 'Rua X', number: '10', cep: '79600001' };
  for (const lng of [-51.70, -51.70005]) for (const geo of ['rua', 'num', 'manual']) for (const other of [{ district: 'Jardim' }, { city: 'Outra' }, { cep: '79600002' }])
    for (const near of [undefined, 0]) assert.deepEqual(groups([d('a', -51.70, { ...same, geo }), d('b', lng, { ...same, geo, ...other })], near), [['a'], ['b']], JSON.stringify({ lng, geo, other, near }));
});

test('contexto em falta não faz ponte entre dois bairros, em qualquer ordem', () => {
  const same = { street: 'Rua X', number: '10' };
  const c = d('c', -51.70, same), j = d('j', -51.70, { ...same, district: 'Jardim' }), v = d('v', -51.70, { ...same, district: '' });
  for (const list of [[c, v, j], [c, j, v], [v, c, j], [v, j, c], [j, v, c], [j, c, v]]) {
    const g = groups(list);
    assert.equal(g.length, 2); assert.deepEqual(g.flat().sort(), ['c', 'j', 'v']);
    assert.equal(g.some(x => x.includes('c') && x.includes('j')), false);
  }
});

test('outro número ou outra rua no mesmo ponto impreciso são paradas diferentes', () => {
  for (const geo of ['rua', 'cep', undefined]) {
    assert.deepEqual(groups([d('a', -51.70, { street: 'Rua X', number: '10', geo }), d('b', -51.70, { street: 'Rua X', number: '900', geo })]), [['a'], ['b']]);
    assert.deepEqual(groups([d('a', -51.70, { geo }), d('b', -51.70, { geo })]), [['a'], ['b']]);
    assert.deepEqual(groups([d('a', -51.70, { number: '', geo }), d('b', -51.70, { number: '', geo })]), [['a'], ['b']], 'ruas diferentes sem número');
  }
});

test('continua a juntar: vizinhas com ponto da casa e a mesma morada', () => {
  const same = { street: 'Rua X', number: '10' };
  assert.deepEqual(groups([d('a', -51.70), d('b', -51.70005)]), [['a', 'b']], 'vizinhas a 5 m');
  assert.deepEqual(groups([d('a', -51.70), d('b', -51.7003)]), [['a'], ['b']], 'a 31 m já não');
  assert.deepEqual(groups([d('a', -51.70, { ...same, geo: 'rua' }), d('b', -51.70, { ...same, geo: 'rua' })]), [['a', 'b']]);
  assert.deepEqual(groups([d('a', -51.70, same), d('n', -51.70005), d('a2', -51.73, { ...same, geo: 'rua' })]), [['a', 'n', 'a2']], 'a vizinha não separa a mesma morada');
  assert.deepEqual(groups([d('a', -51.70, { street: 'Rua X', number: '', geo: 'rua' }), d('b', -51.70, { street: 'Rua X', number: '', geo: 'rua' })]), [['a', 'b']]);
});

test('pino manual de morada em conflito não vira ponto da outra, e nada é alterado', () => {
  const same = { street: 'Rua X', number: '10' };
  const list = [d('r', -51.70, { ...same, geo: 'rua' }), d('m', -51.70005, { ...same, district: 'Jardim', geo: 'manual' })], before = structuredClone(list);
  assert.deepEqual(groups(list), [['r'], ['m']]); assert.deepEqual(list, before);
});

// ---- gravação da ordem: tudo ou nada ----
const three = () => [d('longe', -51.73, { seq: 0, trip: 1 }), d('meio', -51.72, { seq: 1, trip: 1 }), d('perto', -51.71, { seq: 2, trip: 1 }), d('feita', -51.70, { status: 'entregue', proofId: 'p1' })];
const quiet = () => assert.deepEqual({ synced, telemetry, events }, { synced: 0, telemetry: 0, events: 0 }, 'sem sincronização, números ou aviso de rota nova');
const edit = (id, c) => data.recs.set(id, { ...data.recs.get(id), ...c });
/** `allow` é chamado pela 1ª vez depois do cálculo e antes da gravação: é aí que o mundo muda. */
const meanwhile = fn => { let n = 0; return { allow: () => { if (!n++) fn(); return true; } }; };

test('falha em qualquer gravação deixa tudo como estava', async () => {
  for (const [table, nth] of [['recs', 1], ['recs', 2], ['recs', 3], ['outbox', 2], ['meta', 1]]) {
    const list = three(); await reset(list); data.meta.set(O.routeKey(DAY), { key: O.routeKey(DAY), value: { at: 'antes', trips: [] } });
    const before = snap(); let n = 0, reached = false;
    hooks.put = t => { if (t === table && ++n === nth) { reached = true; throw new Error('falha sintética de gravação'); } };
    await assert.rejects(run(list), /falha sintética/, `${table} ${nth}`);
    assert.equal(reached, true); assert.deepEqual(snap(), before, `${table} ${nth}`); quiet();
  }
});

test('grava ordem, pendências e rota guardada juntas; o resto fica igual', async () => {
  const list = three(), other = d('outra', -51.70, { team_id: 't9' }), later = d('amanha', -51.70, { date: '2026-12-25', seq: 5 });
  await reset(list); data.recs.set('outra', other); data.recs.set('amanha', later);
  data.outbox.set('outra', { id: 'outra', at: 1, v: 'x', team: 't9', by: 'u9' }); data.outbox.set('feita', { id: 'feita', at: 1, v: 'y', team: 't1', by: 'u1', tries: 2 });
  const kept = structuredClone([data.outbox.get('outra'), data.outbox.get('feita')]);
  const r = await run(list);
  assert.deepEqual(['perto', 'meio', 'longe'].map(id => recs.get(id).seq), [0, 1, 2]);
  for (const x of list.slice(0, 3)) {
    const { seq, trip, legMin, etaMin, planStopMin, updated_at, ...rest } = recs.get(x.id), { seq: _s, trip: _t, updated_at: _u, ...was } = x;
    assert.deepEqual(rest, was); assert.ok(updated_at > OLD); assert.ok([trip, legMin, etaMin, planStopMin].every(Number.isFinite));
    const box = data.outbox.get(x.id); assert.equal(box.team, 't1'); assert.equal(box.by, 'u1');
  }
  assert.deepEqual([recs.get('feita'), recs.get('outra'), recs.get('amanha')], [list[3], other, later]);
  assert.deepEqual([data.outbox.get('outra'), data.outbox.get('feita')], kept); assert.equal(data.outbox.size, 5);
  assert.deepEqual(data.meta.get(O.routeKey(DAY)).value, r.cached);
  assert.deepEqual({ synced, telemetry, events }, { synced: 1, telemetry: 1, events: 1 });
});

test('qualquer mudança durante o cálculo cancela sem gravar e sem apagar a mudança', async () => {
  const key = O.routeKey(DAY), cases = {
    'entrega concluída com prova': () => edit('meio', { status: 'entregue', proofId: 'nova', updated_at: NEWER }),
    'outra data': () => edit('meio', { date: '2026-12-25', updated_at: NEWER }),
    'pino': () => edit('meio', { lng: -51.74, geo: 'manual', updated_at: NEWER }),
    'morada sem nova versão': () => edit('meio', { number: '99' }),
    'ponto sem nova versão': () => edit('meio', { lng: -51.74 }),
    'só a versão': () => edit('meio', { updated_at: NEWER }),
    'ordem à mão': () => edit('longe', { seq: 2, updated_at: NEWER }),
    'apagada': () => edit('meio', { deleted: true, updated_at: NEWER }),
    'de outra equipe': () => edit('meio', { team_id: 't9' }),
    'entrega nova': () => data.recs.set('nova', d('nova', -51.715)),
    'feita voltou a pendente': () => edit('feita', { status: 'pendente', updated_at: NEWER }),
    'conflito': () => data.outbox.set('meio', { id: 'meio', at: 1, v: 'x', team: 't1', by: 'u1', conflict: 'conflito:t1:meio:x' }),
    'pendência de outra conta': () => data.outbox.set('meio', { id: 'meio', at: 1, v: 'x', team: 't1', by: 'u2' }),
    'rota guardada por outra aba': () => data.meta.set(key, { key, value: { at: 'outra aba', trips: [] } }),
  };
  for (const [name, change] of Object.entries(cases)) {
    const list = three(); await reset(list); let after;
    await assert.rejects(run(list, meanwhile(() => { change(); after = snap(); })), { name: 'RouteChanged' }, name);
    assert.ok(after, name); assert.deepEqual(snap(), after, name); quiet();
  }
});

test('trocar de conta durante o cálculo, mesmo voltando à primeira, não grava', async () => {
  for (const path of [[B], [B, A], [null, A], [{ ...A, teamId: 't2' }, A]]) {
    const list = three(); await reset(list); const before = snap().recs;
    await assert.rejects(run(list, meanwhile(() => { for (const s of path) void D.setSession(s); })), { name: 'RouteChanged' });
    assert.deepEqual([...data.recs], before); assert.equal(data.outbox.size, 0); quiet();
  }
});

test('sem conta: perfil A não toca nas entregas do perfil B do mesmo aparelho', async () => {
  const local = u => ({ mode: 'local', userId: u, teamId: 'local', name: 'QA ' + u }), own = { team_id: 'local', created_by: 'A' };
  const list = [d('longe', -51.73, own), d('perto', -51.71, own)], other = d('dele', -51.72, { team_id: 'local', created_by: 'B', seq: 7 });
  await reset(list, local('A')); data.recs.set('dele', other);
  assert.ok(await run(list)); assert.equal(recs.get('perto').seq, 0); assert.deepEqual(recs.get('dele'), other); assert.equal(data.outbox.has('dele'), false);
});

test('dois cálculos ao mesmo tempo: um grava, o outro é recusado', async () => {
  const list = three(); await reset(list);
  const out = await Promise.allSettled([run(list), run(list)]);
  assert.deepEqual(out.map(x => x.status).sort(), ['fulfilled', 'rejected']);
  assert.equal(out.find(x => x.status === 'rejected').reason.name, 'RouteChanged');
  assert.deepEqual(data.meta.get(O.routeKey(DAY)).value, out.find(x => x.status === 'fulfilled').value.cached);
  assert.deepEqual(order(), ['perto', 'meio', 'longe']); assert.equal(synced, 1);
});

test('correção do pino feita pelo próprio cálculo é aceite; uma alteração por cima dela não', async () => {
  const start2 = async () => { const list = [d('a', -51.70), d('b', -51.71)]; await reset(list); casas = {}; fixes = new Map([['a', { lat: -20.78, lng: -51.75, precision: 'num' }]]); return list; };
  let list = await start2(); const r = await run(list);
  assert.deepEqual(order(), ['b', 'a']); assert.equal(recs.get('a').lng, -51.75);
  assert.equal(r.cached.sig, S.pinRouteSignature([...recs.values()], null, 'z', 's')); assert.equal(synced, 2, 'pino e ordem');
  list = await start2(); let after;
  await assert.rejects(run(list, meanwhile(() => { edit('a', { notes: 'de outra pessoa', updated_at: '2099-01-01T00:00:00.000Z' }); after = snap(); })), { name: 'RouteChanged' });
  assert.deepEqual(snap(), after); assert.equal(recs.get('a').lng, -51.75, 'a correção do pino é separada e fica'); assert.equal(events, 0);
});

test('toda a rede acontece fora da transação', async () => {
  const list = three(); await reset(list); const calls = [], old = globalThis.fetch;
  globalThis.fetch = async () => { calls.push(inTransaction()); throw new Error('rede proibida nos testes'); }; navigator.onLine = true;
  try { assert.ok(await run(list)); } finally { navigator.onLine = false; globalThis.fetch = old; }
  assert.ok(calls.length >= 3, 'matriz, traçado e tempo foram pedidos'); assert.equal(calls.includes(true), false);
});

test('ordem: morada homónima noutro bairro não é visitada junto com a primeira', async () => {
  const same = { street: 'Rua X', number: '10' };
  const list = [d('a', -51.70, same), d('b', -51.73, { ...same, district: 'Jardim' }), d('c', -51.71)];
  await reset(list); assert.ok(await run(list));
  assert.deepEqual(order(), ['a', 'c', 'b']);
  assert.deepEqual([...recs.values()].map(x => x.seq).sort(), [0, 1, 2], 'sem perda nem repetição');
});

test('ordem: usa o pino manual e não o ponto aproximado da mesma morada', async () => {
  const same = { street: 'Rua X', number: '10' };
  const list = [d('r', -51.73, { ...same, geo: 'rua' }), d('c', -51.71), d('m', -51.70, { ...same, geo: 'manual' })];
  await reset(list); assert.ok(await run(list));
  assert.deepEqual(order(), ['m', 'r', 'c']);
});

test('refazer explícito só muda campos da rota; entrega feita e prova ficam iguais', async () => {
  const done = d('feita', -51.70, { status: 'entregue', proofId: 'p1', doneAt: 'x', seq: 0, trip: 1 });
  const list = [done, d('longe', -51.73, { seq: 1, trip: 1 }), d('perto', -51.71, { seq: 2, trip: 1 })];
  await reset(list); const r = await run(list, { allow: () => true });
  assert.deepEqual(order(), ['perto', 'longe']);
  assert.deepEqual(recs.get('feita'), done); assert.equal(data.outbox.has('feita'), false);
  for (const x of list.slice(1)) { const { seq, trip, legMin, etaMin, planStopMin, updated_at, ...rest } = recs.get(x.id); const { seq: _s, trip: _t, updated_at: _u, ...before } = x; assert.ok(updated_at > OLD); assert.deepEqual(rest, before); }
  assert.deepEqual(r.cached.trips.flatMap(t => t.ids), order());
});

test('navegação começada em qualquer momento até ao fim da gravação: nada é gravado', async () => {
  // 1 depois do cálculo · 2 antes da transação · 3 no início dela · 4 depois de todas as gravações
  for (const stopAt of [1, 2, 3, 4]) {
    const list = three(); await reset(list); const before = snap(); let seen = 0;
    assert.equal(await run(list, { allow: () => ++seen < stopAt }), null);
    assert.equal(seen, stopAt); assert.deepEqual(snap(), before); quiet();
  }
});

test('marca de rota começada: por dia, equipe e perfil sem conta; sobrevive a recarregar', async () => {
  await reset([]); O.setStarted(DAY, true);
  assert.equal(O.isStarted(DAY), true); assert.equal(O.isStarted('2026-12-25'), false);
  await D.setSession({ ...B, teamId: 't2' }); assert.equal(O.isStarted(DAY), false);
  await D.setSession({ mode: 'local', userId: 'A', teamId: 'local', name: 'QA 1' }); O.setStarted(DAY, true);
  await D.setSession({ mode: 'local', userId: 'B', teamId: 'local', name: 'QA 2' }); assert.equal(O.isStarted(DAY), false);
  await D.setSession(A); assert.equal(O.isStarted(DAY), true);
  O.setStarted(DAY, false); assert.equal(O.isStarted(DAY), false);
});
