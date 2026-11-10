import test from 'node:test';
import assert from 'node:assert/strict';
import { noAmount, onAccountMode, paymentComponents, type PaymentRow } from '../src/features/sales/paymentRows.ts';

const cash = (change: Partial<PaymentRow> = {}): PaymentRow => ({ key: 'k', method: 'CASH', accountId: '7', amount: '', tendered: '', reference: '', installments: '', ...change });

// D-44: "Dejar a cuenta corriente" solo con un único efectivo y cliente con cuenta corriente.
test('D-44: el modo cuenta corriente exige cliente habilitado y un único efectivo', () => {
  assert.equal(onAccountMode([cash({ onAccount: true })], true), true);
  assert.equal(onAccountMode([cash({ onAccount: true })], false), false, 'Sin cuenta corriente no hay modo');
  assert.equal(onAccountMode([cash({ onAccount: true, method: 'DEBIT' })], true), false);
  assert.equal(onAccountMode([cash({ onAccount: true }), cash({ key: 'b' })], true), false);
});

test('D-44: el cuerpo lleva lo aplicado; con 0 o vacío no lleva ningún cobro', () => {
  assert.deepEqual(paymentComponents([cash({ onAccount: true, amount: '1000', tendered: '2000' })], true), [{ method: 'CASH', accountId: '7', amount: '1000', tendered: '2000' }]);
  assert.deepEqual(paymentComponents([cash({ onAccount: true, amount: '1000,50' })], true), [{ method: 'CASH', accountId: '7', amount: '1000.50' }]);
  for (const amount of ['', '0', '0,00', ' 0 ']) assert.deepEqual(paymentComponents([cash({ onAccount: true, amount, tendered: '500' })], true), [], `"${amount}"`);
  // Un texto inválido no se convierte en "todo a cuenta": va al servidor, que lo rechaza.
  assert.deepEqual(paymentComponents([cash({ onAccount: true, amount: 'abc' })], true), [{ method: 'CASH', accountId: '7', amount: 'abc' }]);
});

test('D-44: sin cuenta corriente, el único efectivo sigue aplicando lo que falta (F1.3)', () => {
  // Si el cliente cambia a uno sin cuenta corriente, la marca queda sin efecto y no se manda un importe oculto.
  assert.deepEqual(paymentComponents([cash({ onAccount: true, amount: '1000', tendered: '5000' })], false), [{ method: 'CASH', accountId: '7', tendered: '5000' }]);
  assert.deepEqual(paymentComponents([cash({ tendered: '5000' })]), [{ method: 'CASH', accountId: '7', tendered: '5000' }]);
});

test('D-44: importe vacío o en cero, en cualquier forma de escribirlo', () => {
  for (const value of ['', ' ', '0', '00', '0,00', '0.0']) assert.equal(noAmount(value), true, `"${value}"`);
  for (const value of ['1', '0,01', '10', 'abc']) assert.equal(noAmount(value), false, `"${value}"`);
});
