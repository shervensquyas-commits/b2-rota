// O que deu errado na rua em 24/12: ordem a virar a cada entrega e endereços recusados por diferença de bairro. Dados fictícios.
import test from 'node:test';
import assert from 'node:assert/strict';
import { contextVerdict as v } from '../src/lib/geoSafety.ts';
import { swapPatches } from '../src/lib/routeGuard.ts';

test('mapa com outro nome de bairro não perde o ponto da casa', () => {
  const w = { district: 'Santos Dumont', city: 'Três Lagoas', cep: '79620-010' };
  assert.equal(v(w, 'Três Lagoas', 'Vila Alegre', '79620010'), 'certo', 'mesmo CEP basta');
  assert.equal(v(w, 'Tres Lagoas', 'Vila Alegre', ''), 'duvida'); assert.equal(v(w, 'Três Lagoas', '', ''), 'certo');
  assert.equal(v({ ...w, cep: '79600-000' }, 'Três Lagoas', 'Santos Dumont', '79620010'), 'certo', 'CEP geral da cidade não contradiz');
  assert.equal(v(w, 'Três Lagoas', 'Vila Alegre', '79630000'), 'outro', 'bairro e CEP diferentes: rua homónima');
  assert.equal(v(w, 'Andradina', 'Santos Dumont', '79620010'), 'outro');
});
test('trocar à mão numa lista sem ordem não manda entregas para o topo', () => {
  const l = ['a', 'b', 'c', 'd'].map(id => ({ id })), p = new Map(swapPatches(l, 2, 3).map(x => [x.id, x]));
  assert.equal(l.map(d => ({ ...d, ...p.get(d.id) })).sort((x, y) => (x.trip ?? 99) - (y.trip ?? 99) || (x.seq ?? 999) - (y.seq ?? 999)).map(d => d.id).join(''), 'abdc');
});
