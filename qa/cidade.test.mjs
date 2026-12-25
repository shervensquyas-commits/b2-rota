import test from 'node:test';
import assert from 'node:assert/strict';
import { semUF } from '../src/lib/cidade.ts';
test('a UF colada na cidade não muda a cidade', () => {
  for (const c of ['Três Lagoas - MS', 'Três Lagoas/MS', 'Três Lagoas, MS', 'Três Lagoas (MS)', 'Três Lagoas MS', 'Três Lagoas']) assert.equal(semUF(c), 'Três Lagoas');
  for (const c of ['Água Clara', 'São Paulo', 'Itu', 'Brasilândia']) assert.equal(semUF(c), c);
});
