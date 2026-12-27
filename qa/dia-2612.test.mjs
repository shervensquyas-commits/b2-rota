// Dia real de 26/12 (sem endereços): o que o painel dizia e o que de facto aconteceu.
import test from 'node:test'; import assert from 'node:assert/strict';
import { limpaEv, resumo, whyOf } from '../src/lib/liveCore.ts'; import { groupStops } from '../src/lib/geoSafety.ts';
let id = 0; const e = (h, kind, info = {}) => ({ id: ++id, at: `2026-12-26T${h}Z`, kind, info });
test('tela apagada não é falta de internet; falta a sério continua', () => {
  const l = [e('12:31:08', 'internet', { on: false }), e('12:31:30', 'voltou', { de: 'outro app', s: 22 }), e('12:31:30', 'internet', { on: true }), e('13:01:29', 'internet', { on: false }), e('13:01:33', 'internet', { on: true }), e('13:10:00', 'internet', { on: false }), e('13:12:00', 'internet', { on: true })];
  assert.deepEqual(limpaEv(l).filter(x => x.kind === 'internet').map(x => x.at.slice(11, 19)), ['13:10:00', '13:12:00']);
});
test('GPS que acerta logo não é problema', () => assert.equal(limpaEv([e('12:49:26', 'gps', { m: 166, bom: false }), e('12:49:26', 'gps', { m: 34, bom: true })]).length, 0));
test('resumo conta pacotes, não repete a mesma porta e mede o tempo', () => {
  const r = resumo([e('10:00:00', 'entregue', { a: 'A', era: 1 }), e('10:06:00', 'falhou', { a: 'B' }), e('10:10:00', 'entregue', { a: 'C', era: 3 }), e('10:10:08', 'entregue', { a: 'C', era: 1 })]);
  assert.deepEqual([r.ok, r.nao, r.pulou, r.paradas.length, r.porParada], [3, 1, 1, 3, 5]);
});
test('adicionar pela etiqueta não é "outro celular"', () => { assert.equal(whyOf(null, 50000, 49000, { added: 1 }), 'ela adicionou'); assert.equal(whyOf({ why: 'Otimizar', at: 40000 }, 55000, 54000, { removed: 1 }), 'ela tirou da lista'); assert.match(whyOf(null, 50000, 1000, { added: 1 }), /outro celular/); });
test('entrega sem número e sem ponto não derruba a tela nem se junta a outra', () => {
  const g = groupStops([{ id: 'a', street: 'Rua X', number: '' }, { id: 'b', street: 'Rua X', number: '' }, { id: 'c', street: '', number: '' }, { id: 'd', street: 'Rua Y', number: '1', lat: -20.7, lng: -51.7 }], d => d.street + '|' + d.number, 0);
  assert.equal(g.length, 4);
});
