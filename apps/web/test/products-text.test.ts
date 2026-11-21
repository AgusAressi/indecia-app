import assert from 'node:assert/strict';
import test from 'node:test';
import { stockUnit } from '../src/features/products/stockUnit.ts';

// Productos (PR B, 21/11/2026): "1 unidades" pasa a "1 unidad".
test('La unidad del stock va en singular solo para 1 y -1', () => {
  assert.equal(stockUnit('UNIT', '1'), 'unidad');
  assert.equal(stockUnit('UNIT', '1.000'), 'unidad');
  assert.equal(stockUnit('UNIT', '-1'), 'unidad');
  assert.equal(stockUnit('UNIT', '0'), 'unidades');
  assert.equal(stockUnit('UNIT', '10'), 'unidades');
  assert.equal(stockUnit('UNIT', '1.5'), 'unidades');
  assert.equal(stockUnit('UNIT', '11'), 'unidades');
  assert.equal(stockUnit('UNIT', null), 'unidades');
  assert.equal(stockUnit('UNIT', '-1.000'), 'unidad');
  assert.equal(stockUnit('UNIT', '01'), 'unidad');
  for (const value of ['1.0001', '10.000', '0.1', '']) assert.equal(stockUnit('UNIT', value), 'unidades');
  assert.equal(stockUnit('KG', '1'), 'kg');
  assert.equal(stockUnit('PENDING', '1'), '');
});
