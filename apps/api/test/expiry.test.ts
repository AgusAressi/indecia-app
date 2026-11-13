import test from 'node:test';
import assert from 'node:assert/strict';
import { dateStatus, resolveExpiry, validNearDays, type ExpiryLevel } from '../src/inventory/expiry.js';
import { businessDate } from '../src/commerce/calculation.js';

const empty: ExpiryLevel = { expiryType: null, nearExpiryDays: null };

test('RN-VTO-02: el umbral sale del producto, si no del subrubro, si no del rubro y si no del general', () => {
  const rubro: ExpiryLevel = { expiryType: 'SHORT', nearExpiryDays: 10 };
  const subrubro: ExpiryLevel = { expiryType: null, nearExpiryDays: 7 };
  assert.deepEqual(resolveExpiry({ expiryType: null, nearExpiryDays: 3 }, subrubro, rubro, 30), { type: 'SHORT', nearDays: 3, typeSource: 'CATEGORY', daysSource: 'PRODUCT' });
  assert.deepEqual(resolveExpiry(empty, subrubro, rubro, 30), { type: 'SHORT', nearDays: 7, typeSource: 'CATEGORY', daysSource: 'SUBCATEGORY' });
  assert.deepEqual(resolveExpiry(empty, empty, rubro, 30), { type: 'SHORT', nearDays: 10, typeSource: 'CATEGORY', daysSource: 'CATEGORY' });
  assert.deepEqual(resolveExpiry(empty, empty, { expiryType: 'NORMAL', nearExpiryDays: null }, 30), { type: 'NORMAL', nearDays: 30, typeSource: 'CATEGORY', daysSource: 'DEFAULT' });
});

test('RF-VTO-01: el tipo se hereda del rubro y el subrubro o el producto lo pueden cambiar (D-85)', () => {
  const rubro: ExpiryLevel = { expiryType: 'NORMAL', nearExpiryDays: null };
  assert.equal(resolveExpiry(empty, { expiryType: 'SHORT', nearExpiryDays: null }, rubro, 30).type, 'SHORT');
  assert.equal(resolveExpiry(empty, { expiryType: 'SHORT', nearExpiryDays: null }, rubro, 30).typeSource, 'SUBCATEGORY');
  assert.deepEqual(resolveExpiry({ expiryType: 'SHORT', nearExpiryDays: null }, empty, rubro, 30).typeSource, 'PRODUCT');
});

test('producto sin categoría o rubro sin tipo: NORMAL con el umbral general', () => {
  assert.deepEqual(resolveExpiry(empty, null, null, 30), { type: 'NORMAL', nearDays: 30, typeSource: 'DEFAULT', daysSource: 'DEFAULT' });
  assert.deepEqual(resolveExpiry(empty, null, empty, 15), { type: 'NORMAL', nearDays: 15, typeSource: 'DEFAULT', daysSource: 'DEFAULT' });
});

test('D-87: con tipo "no vence" el umbral se ignora, aunque esté cargado en cualquier nivel', () => {
  assert.deepEqual(resolveExpiry({ expiryType: null, nearExpiryDays: 5 }, empty, { expiryType: 'NONE', nearExpiryDays: 9 }, 30), { type: 'NONE', nearDays: null, typeSource: 'CATEGORY', daysSource: null });
  assert.equal(dateStatus('2026-11-05', '2026-11-04', null), 'VALID');
  // Un producto que vence aunque su rubro no venza: vuelve a tener umbral.
  assert.deepEqual(resolveExpiry({ expiryType: 'SHORT', nearExpiryDays: null }, empty, { expiryType: 'NONE', nearExpiryDays: 9 }, 30), { type: 'SHORT', nearDays: 9, typeSource: 'PRODUCT', daysSource: 'CATEGORY' });
});

test('CA-VTO-03: umbral de 7 días, vence el 11/11 y hoy es 04/11 → próximo a vencer (borde exacto)', () => {
  assert.equal(dateStatus('2026-11-11', '2026-11-04', 7), 'NEAR');
  assert.equal(dateStatus('2026-11-12', '2026-11-04', 7), 'VALID');
});

test('M-01: el día del vencimiento todavía es "próximo"; desde el día siguiente es vencido', () => {
  assert.equal(dateStatus('2026-11-04', '2026-11-04', 7), 'NEAR');
  assert.equal(dateStatus('2026-11-03', '2026-11-04', 7), 'EXPIRED');
  assert.equal(dateStatus('2026-12-31', '2027-01-01', 30), 'EXPIRED');
  assert.equal(dateStatus('2027-01-01', '2026-12-31', 1), 'NEAR');
});

test('RN-VTO-01: un lote sin fecha es desconocido, nunca vencido', () => {
  assert.equal(dateStatus(null, '2026-11-04', 7), 'UNKNOWN');
  assert.equal(dateStatus(null, '2026-11-04', null), 'UNKNOWN');
});

test('fechas mal formadas o inexistentes se rechazan', () => {
  assert.throws(() => dateStatus('2026-02-30', '2026-11-04', 7));
  assert.throws(() => dateStatus('04/11/2026', '2026-11-04', 7));
});

test('el día cambia a las 00:00 de Córdoba, no en UTC', () => {
  // 02:30 UTC del 05/11 = 23:30 del 04/11 en Córdoba (UTC-3): todavía es 04/11 en el local.
  const today = businessDate(new Date('2026-11-05T02:30:00Z'));
  assert.equal(today, '2026-11-04');
  assert.equal(dateStatus('2026-11-04', today, 7), 'NEAR');
  assert.equal(dateStatus('2026-11-04', businessDate(new Date('2026-11-05T03:00:00Z')), 7), 'EXPIRED');
});

test('umbral válido: entero de 1 a 365', () => {
  for (const value of [1, 30, 365]) assert.equal(validNearDays(value), true);
  for (const value of [0, 366, 1.5, '7', null, -1]) assert.equal(validNearDays(value), false);
});
