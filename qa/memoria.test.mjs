import test from 'node:test'; import assert from 'node:assert/strict';
import { lib, setup } from './route-load.mjs';
setup({}); const { lembra, memoriaDoDia, mesmaCasa, porta } = await lib('memoria');
const rua = s => s.replace(/^R\.? /i, 'Rua '), B = { street: 'Rua das Garças', number: '1558', district: 'Centro', city: 'Três Lagoas' };
let n = 0; const e = (date, x = {}) => ({ id: 'x' + ++n, date, status: 'entregue', ...B, doneAt: date + 'T15:10:00Z', proofLat: -20.79, proofLng: -51.70, proofAcc: 10, ...x }), novo = { id: 'novo', date: '2027-01-05', status: 'pendente', ...B };
test('mesma casa com a rua escrita de outro jeito; bairro ou número diferente não', () => { assert.ok(mesmaCasa(B, { ...B, street: 'R. Das Garcas' }, rua)); assert.ok(!mesmaCasa(B, { ...B, district: 'Lapa' }, rua)); assert.ok(!mesmaCasa(B, { ...B, number: '1560' }, rua)); assert.ok(!mesmaCasa({ ...B, number: '' }, { ...B, number: '' }, rua)); });
test('conta visitas, não pacotes, e lembra a dica mais nova', () => { const m = lembra(novo, [e('2026-12-20', { dica: 'Portão azul', updated_at: '1' }), e('2026-12-20'), e('2026-12-28', { dica: 'Portão verde', updated_at: '2' })], rua); assert.deepEqual([m.vezes, m.dica, m.ultima.date], [2, 'Portão verde', '2026-12-28']); });
test('a própria tentativa falhada de ontem aparece', () => assert.equal(lembra({ ...novo, rescheduledFrom: '2027-01-04', failReason: 'Cliente ausente' }, [{ ...novo, rescheduledFrom: '2027-01-04', failReason: 'Cliente ausente' }], rua).ausente, 1));
test('apartamento diferente não herda a história', () => assert.equal(lembra({ ...novo, complement: 'apto 2' }, [e('2026-12-20', { complement: 'apto 1' })], rua), null));
test('duas visitas de acordo ensinam a porta; uma vale pouco; duas longe uma da outra não', () => { assert.equal(porta(B, [e('2026-12-20'), e('2026-12-22', { proofLat: -20.7901 })], rua).visitas, 2); assert.equal(porta(B, [e('2026-12-20')], rua).visitas, 1); assert.equal(porta(B, [e('2026-12-20'), e('2026-12-22', { proofLat: -20.80 })], rua), null); });
test('não aprende: GPS ruim, longe da casa, várias marcadas seguidas, tudo marcado da base', () => {
  assert.equal(porta(B, [e('2026-12-20', { proofAcc: 80 })], rua), null); assert.equal(porta(B, [e('2026-12-20', { geo: 'num', lat: -20.78, lng: -51.70 })], rua), null);
  assert.equal(porta(B, [e('2026-12-20'), e('2026-12-20', { street: 'Rua Y', number: '9', doneAt: '2026-12-20T15:10:40Z', proofLat: -20.77 })], rua), null);
  assert.equal(porta(B, [e('2026-12-20'), ...[1, 2, 3].map(i => e('2026-12-21', { street: 'Rua ' + i, number: '' + i, doneAt: `2026-12-21T1${i}:00:00Z` }))], rua), null);
});

test('bom-dia: fala das casas vazias antes, e dois pacotes na mesma porta contam uma casa', () => {
  const h = [novo, { ...novo, id: 'novo2' }];
  assert.equal(memoriaDoDia(h, [e('2026-12-20')], rua), 'Você já conhece uma casa de hoje.');
  assert.match(memoriaDoDia(h, [e('2026-12-20', { status: 'nao_entregue', failReason: 'Cliente ausente' })], rua), /^Uma casa de hoje já ficou sem ninguém/);
  assert.equal(memoriaDoDia(h, [], rua), '');
});
