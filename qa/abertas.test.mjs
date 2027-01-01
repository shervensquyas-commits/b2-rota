import test from 'node:test'; import assert from 'node:assert/strict';
import { diasAbertos, repetidaDe } from '../src/lib/abertas.ts';
const d = (id, date, status, x = {}) => ({ id, date, status, street: 'Rua A', number: '1', customer: 'Ana', tracking: '', ...x });
test('só dias passados e pendentes, do mais novo ao mais antigo', () => assert.deepEqual(diasAbertos([d('1', '2026-12-24', 'pendente'), d('2', '2026-12-28', 'pendente'), d('3', '2027-01-01', 'pendente'), d('4', '2026-12-28', 'falhou')], '2027-01-01').map(x => [x.date, x.itens.length]), [['2026-12-28', 1], ['2026-12-24', 1]]));
test('mesmo rastreio entregue depois é repetida; rastreio diferente não, mesmo com a mesma morada', () => {
  assert.equal(repetidaDe(d('1', '2026-12-24', 'pendente', { tracking: 'BR123' }), [d('2', '2026-12-26', 'entregue', { tracking: 'br-123' })])?.id, '2');
  assert.equal(repetidaDe(d('1', '2026-12-24', 'pendente', { tracking: 'BR123' }), [d('2', '2026-12-26', 'entregue', { tracking: 'BR999' })]), undefined);
});
test('sem rastreio precisa de cliente, rua e número iguais; entregue antes não conta', () => {
  assert.ok(repetidaDe(d('1', '2026-12-24', 'pendente'), [d('2', '2026-12-24', 'entregue')]));
  assert.equal(repetidaDe(d('1', '2026-12-24', 'pendente', { customer: '' }), [d('2', '2026-12-26', 'entregue', { customer: '' })]), undefined);
  assert.equal(repetidaDe(d('1', '2026-12-24', 'pendente'), [d('2', '2026-12-23', 'entregue')]), undefined);
});
