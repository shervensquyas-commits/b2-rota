import test from 'node:test';
import assert from 'node:assert/strict';
import { enfeite } from '../api/_lib/festas.ts';
test('o ícone segue a época', () => {
  for (const [d, e] of [['2026-12-25', 'natal'], ['2026-12-31', 'anonovo'], ['2027-01-02', 'anonovo'], ['2027-01-20', 'base'], ['2027-02-08', 'carnaval'], ['2027-03-08', 'coracao'], ['2027-03-28', 'pascoa'], ['2027-03-26', 'base'], ['2027-05-08', 'coracao'], ['2027-06-12', 'coracao'], ['2027-06-15', 'aniversario'], ['2027-06-24', 'junina'], ['2027-08-08', 'coroa'], ['2027-10-31', 'halloween'], ['2027-11-02', 'base']]) assert.equal(enfeite(d), e, d);
});
