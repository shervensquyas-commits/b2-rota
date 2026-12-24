import test from 'node:test';
import assert from 'node:assert/strict';
import { diffOrder, snapshot, whyOf } from '../src/lib/liveCore.ts';
const D = '2026-12-24', r = (id, seq, o = {}) => ({ id, date: D, status: 'pendente', street: 'Rua ' + id, number: '1', lat: -20.7, lng: -51.7, seq, trip: 1, customer: 'SEGREDO', phone: '999', ...o });
test('só vai a rota do dia, sem nome nem telefone do cliente', () => {
  const s = snapshot([r('b', 1), r('a', 0), r('x', 0, { date: '2026-12-25' }), r('f', 9, { status: 'entregue', doneAt: '1' })], D);
  assert.deepEqual(s.map(x => x.id), ['f', 'a', 'b']); assert.ok(!/SEGREDO|999/.test(JSON.stringify(s)));
});
test('entregar não é mudança de ordem; inverter é, com antes e agora', () => {
  const a = snapshot([r('a', 0), r('b', 1), r('c', 2)], D);
  assert.equal(diffOrder(a, snapshot([r('a', 0, { status: 'entregue' }), r('b', 1), r('c', 2)], D)), null);
  const d = diffOrder(a, snapshot([r('a', 2), r('b', 1), r('c', 0)], D)); assert.equal(d.moved, 2); assert.equal(d.from[0], 'Rua a, 1'); assert.equal(d.to[0], 'Rua c, 1');
});
test('nova, removida e ponto corrigido contam à parte', () => {
  const a = snapshot([r('a', 0), r('b', 1)], D), d = diffOrder(a, snapshot([r('a', 0, { lng: -51.8 }), r('n')], D));
  assert.deepEqual([d.moved, d.added, d.removed, d.pins], [0, 1, 1, 1]);
});
test('motivo só vale por pouco tempo', () => { assert.equal(whyOf({ why: 'mão', at: 0 }, 5000), 'mão'); assert.match(whyOf({ why: 'mão', at: 0 }, 30000), /outro celular/); assert.match(whyOf(null, 0), /outro celular/); });
