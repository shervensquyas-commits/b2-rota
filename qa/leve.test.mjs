import test from 'node:test'; import assert from 'node:assert/strict';
import { fraco, mede, pesado } from '../src/lib/leveCore.ts';
const bom = { fps: 58, preso: 0 }, mau = { fps: 12, preso: .1 };
test('engasgo solto não liga o modo leve; travar seguido liga', () => { assert.equal(pesado([bom, mau, bom, mau]), false); assert.equal(pesado([mau, mau]), false); assert.equal(pesado([mau, bom, mau, mau]), true); });
test('economia de bateria (30 quadros) não é celular fraco', () => assert.equal(pesado(Array(4).fill(mede(Array(60).fill(33.3)))), false));
test('tela presa conta mesmo com média boa', () => assert.equal(mede([...Array(70).fill(16), 900]).preso > .35, true));
test('aparelho fraco pela ficha; iPhone não informa memória', () => { assert.equal(fraco(2, 8), true); assert.equal(fraco(4, 4), true); assert.equal(fraco(4, 8), false); assert.equal(fraco(undefined, 4), false); });
