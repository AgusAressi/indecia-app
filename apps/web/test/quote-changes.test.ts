import assert from 'node:assert/strict';
import test from 'node:test';
import type { Quote } from '../src/features/sales/newSale.ts';
import { cashShortfall, nextConfirmation, noDifferencesMessage, QUOTE_CONDITIONS_CHANGED, quoteChanges, TENDERED_PROBE, withTenderedProbe } from '../src/features/sales/quoteChanges.ts';
import { saleConfirmBody } from '../src/features/sales/ticketEmail.ts';
import type { SaleInput } from '../src/features/sales/newSale.ts';

// RN-VEN-04: si un precio cambió entre la vista previa y la confirmación, se muestra el total nuevo y se pide revisión;
// no se cobra otro importe en silencio. Decisiones de Agus del 26/11/2026 para el modal "Cambió un precio".
type Line = Quote['lines'][number];
const line = (skuId: string, unitPrice: string, extra: Partial<Line> = {}): Line => ({ skuId, name: `Producto ${skuId}`, unit: 'UNIT', quantity: '1', unitPrice, discountPercent: '0', discountAmount: '0.00', netAmount: unitPrice, stockAvailable: '10', stockAfter: '9', negativeStock: false, discountSource: 'NONE', ...extra });
const quote = (extra: Partial<Quote> = {}): Quote => ({ quoteHash: 'h1', subtotal: '2000.00', roundingAdjustment: '0.00', total: '2000.00', paid: '2000.00', pending: '0.00', overpaid: '0.00', cashDiscountEligible: false, paymentGroup: 'CASH_OR_TRANSFER', paymentMethodRule: null, lines: [line('1', '2000.00')], ...extra });

test('Un precio que sube: muestra el producto, el total y el vuelto nuevos, y deja confirmar si el efectivo alcanza', () => {
  const before = quote({ change: '3000.00', payments: [{ method: 'CASH', amount: '2000.00', tendered: '5000.00', change: '3000.00' }] });
  const after = quote({ quoteHash: 'h2', subtotal: '2100.00', total: '2100.00', paid: '2100.00', lines: [line('1', '2100.00')], change: '2900.00', payments: [{ method: 'CASH', amount: '2100.00', tendered: '5000.00', change: '2900.00' }] });
  const result = quoteChanges(before, after, { creditEnabled: false });
  assert.deepEqual(result.prices, [{ skuId: '1', name: 'Producto 1', before: '2000.00', after: '2100.00' }]);
  assert.deepEqual(result.discounts, []);
  assert.equal(result.totalBefore, '2000.00'); assert.equal(result.totalAfter, '2100.00');
  assert.equal(result.changeBefore, '3000.00'); assert.equal(result.changeAfter, '2900.00');
  assert.equal(result.canConfirm, true); assert.equal(result.blockedBy, null);
});

test('Un precio que baja también se informa, y sin vuelto no hay vuelto que mostrar', () => {
  const after = quote({ quoteHash: 'h2', total: '1900.00', paid: '1900.00', lines: [line('1', '1900.00')] });
  const result = quoteChanges(quote(), after, { creditEnabled: false });
  assert.equal(result.prices[0]!.after, '1900.00');
  assert.equal(result.changeBefore, null); assert.equal(result.changeAfter, null);
  assert.equal(result.canConfirm, true);
});

test('Un descuento que se apaga se informa aparte del precio', () => {
  const before = quote({ total: '1900.00', lines: [line('1', '2000.00', { discountPercent: '5', discountAmount: '100.00', netAmount: '1900.00' })] });
  const after = quote({ quoteHash: 'h2', total: '2000.00', lines: [line('1', '2000.00')] });
  const result = quoteChanges(before, after, { creditEnabled: false });
  assert.deepEqual(result.prices, []);
  assert.deepEqual(result.discounts, [{ skuId: '1', name: 'Producto 1', before: '5', after: '0' }]);
});

test('Otro hash con el mismo total (por ejemplo, la fecha): sin diferencias, así que no se abre el modal', () => {
  const result = quoteChanges(quote(), quote({ quoteHash: 'h2' }), { creditEnabled: false });
  assert.deepEqual(result.prices, []); assert.deepEqual(result.discounts, []);
  assert.equal(result.totalBefore, result.totalAfter);
  assert.equal(result.hasDifferences, false);
});

test('Efectivo insuficiente sin ningún cambio de precio: no hay diferencias y va solo el mensaje (Agus, 26/11/2026)', () => {
  // La vendedora cargó "Entregó" 1500 para un total de 2000: el sondeo da el mismo total y los mismos precios.
  const input: SaleInput = { lines: [{ skuId: '1', quantity: '1' }], payments: [{ method: 'CASH', accountId: '7', tendered: '1500' }] };
  const probe = quote({ quoteHash: 'h1', payments: [{ method: 'CASH', amount: '2000.00', tendered: TENDERED_PROBE, change: '0' }] });
  const result = quoteChanges(quote(), probe, { creditEnabled: false, cashShortBy: cashShortfall(input, probe) });
  assert.equal(result.cashShortBy, '500.00');
  assert.equal(result.hasDifferences, false);
  assert.equal(result.canConfirm, false);
});

test('Un cambio de precio sí tiene diferencias, aunque lo entregado tampoco alcance', () => {
  const after = quote({ quoteHash: 'h2', total: '2100.00', lines: [line('1', '2100.00')] });
  assert.equal(quoteChanges(quote(), after, { creditEnabled: false }).hasDifferences, true);
  assert.equal(quoteChanges(quote(), after, { creditEnabled: false, cashShortBy: '100.00' }).hasDifferences, true);
});

test('Varios renglones y granel: solo cuenta el que cambió, y compara números, no texto', () => {
  const before = quote({ lines: [line('1', '2000'), line('2', '15000.5', { unit: 'KG', quantity: '0.250' })] });
  const after = quote({ quoteHash: 'h2', lines: [line('1', '2000.00'), line('2', '15500.00', { unit: 'KG', quantity: '0.250' })] });
  const result = quoteChanges(before, after, { creditEnabled: false });
  assert.deepEqual(result.prices.map(change => change.skuId), ['2']);
});

test('El efectivo entregado ya no alcanza: solo se revisa el cobro', () => {
  const after = quote({ quoteHash: 'h2', total: '2100.00', paid: '2000.00', pending: '100.00', lines: [line('1', '2100.00')], payments: [{ method: 'CASH', amount: '2000.00', tendered: '2000.00', change: '0.00', warning: true }] });
  const result = quoteChanges(quote(), after, { creditEnabled: false });
  assert.equal(result.canConfirm, false); assert.equal(result.blockedBy, 'payment');
});

test('Tarjeta con importe fijo: con el total nuevo queda saldo o sobrante, y solo se revisa el cobro', () => {
  const card = [{ method: 'DEBIT', amount: '2000.00', tendered: null, change: null }];
  const short = quoteChanges(quote({ payments: card }), quote({ quoteHash: 'h2', total: '2100.00', pending: '100.00', lines: [line('1', '2100.00')], payments: card }), { creditEnabled: false });
  assert.equal(short.canConfirm, false); assert.equal(short.blockedBy, 'payment');
  const over = quoteChanges(quote({ payments: card }), quote({ quoteHash: 'h2', total: '1900.00', paid: '2000.00', overpaid: '100.00', lines: [line('1', '1900.00')], payments: card }), { creditEnabled: false });
  assert.equal(over.canConfirm, false); assert.equal(over.blockedBy, 'payment');
});

test('Cuenta corriente: si cambia el saldo que queda a cuenta, solo se revisa el cobro aunque el cobro cierre', () => {
  // Todo a cuenta corriente: el cobro cierra (el cliente tiene cuenta), pero la deuda pasa de 2000 a 2100.
  const before = quote({ paid: '0.00', pending: '2000.00' });
  const after = quote({ quoteHash: 'h2', total: '2100.00', paid: '0.00', pending: '2100.00', lines: [line('1', '2100.00')] });
  const result = quoteChanges(before, after, { creditEnabled: true });
  assert.equal(result.canConfirm, false); assert.equal(result.blockedBy, 'account');
  // Pago parcial en efectivo que ya no cubre el total nuevo: aparece saldo a cuenta donde no había.
  const partial = quoteChanges(quote(), quote({ quoteHash: 'h2', total: '2100.00', pending: '100.00', lines: [line('1', '2100.00')] }), { creditEnabled: true });
  assert.equal(partial.blockedBy, 'account');
});

test('Cuenta corriente con el mismo saldo (cambió otra cosa, no el total): se puede confirmar', () => {
  const before = quote({ paid: '0.00', pending: '2000.00' });
  const result = quoteChanges(before, quote({ quoteHash: 'h2', paid: '0.00', pending: '2000.00' }), { creditEnabled: true });
  assert.equal(result.canConfirm, true);
});

test('Lo entregado ya no alcanza: la cotización de sondeo solo toca el efectivo con entregado, y se informa cuánto falta', () => {
  const input: SaleInput = { lines: [{ skuId: '1', quantity: '1' }], payments: [{ method: 'CASH', accountId: '7', tendered: '1900' }, { method: 'DEBIT', accountId: '8', amount: '100' }] };
  const probeInput = withTenderedProbe(input);
  assert.equal(probeInput.payments[0]!.tendered, TENDERED_PROBE);
  assert.deepEqual(probeInput.payments[1], input.payments[1]);
  assert.equal(input.payments[0]!.tendered, '1900', 'No modifica la entrada original');
  const probe = quote({ quoteHash: 'h2', total: '2095.00', lines: [line('1', '2095.00')], payments: [{ method: 'CASH', amount: '1995.00', tendered: TENDERED_PROBE, change: '0' }, { method: 'DEBIT', amount: '100.00', tendered: null, change: null }] });
  assert.equal(cashShortfall(input, probe), '95.00');
  const result = quoteChanges(quote(), probe, { creditEnabled: false, cashShortBy: cashShortfall(input, probe) });
  assert.equal(result.canConfirm, false); assert.equal(result.blockedBy, 'payment'); assert.equal(result.cashShortBy, '95.00');
  assert.equal(result.changeAfter, null, 'El vuelto del sondeo no se muestra');
  assert.equal(cashShortfall({ ...input, payments: [{ method: 'CASH', accountId: '7', tendered: '5000' }] }, probe), null);
});

test('Precio y descuento que cambian en el mismo renglón: se informan los dos', () => {
  const before = quote({ total: '1900.00', lines: [line('1', '2000.00', { discountPercent: '5' })] });
  const after = quote({ quoteHash: 'h2', total: '2100.00', lines: [line('1', '2100.00', { discountPercent: '0' })] });
  const result = quoteChanges(before, after, { creditEnabled: false });
  assert.equal(result.prices.length, 1); assert.equal(result.discounts.length, 1);
});

test('Confirmar con el total nuevo: el cuerpo lleva el quoteHash nuevo, una clave nueva y nunca el Entregó de relleno', () => {
  const input: SaleInput = { lines: [{ skuId: '1', quantity: '1' }], payments: [{ method: 'CASH', accountId: '7', tendered: '5000' }] };
  const before = quote({ quoteHash: 'viejo' });
  const after = quote({ quoteHash: 'nuevo', total: '2100.00', lines: [line('1', '2100.00')] });
  const changes = quoteChanges(before, after, { creditEnabled: false });
  const attempt = nextConfirmation({ changes, next: { input, quote: after } }, 'clave-nueva-123');
  assert.ok(attempt);
  const body = saleConfirmBody(attempt.target.input, { quoteHash: attempt.target.quote.quoteHash, shiftId: '1', idempotencyKey: attempt.idempotencyKey, offerEmail: false, sendTicketEmail: false });
  assert.equal(body.quoteHash, 'nuevo'); assert.notEqual(body.quoteHash, before.quoteHash);
  assert.equal(body.idempotencyKey, 'clave-nueva-123');
  assert.equal(body.payments[0]!.tendered, '5000');
  assert.ok(!JSON.stringify(body).includes(TENDERED_PROBE));
  // Sin vista previa siguiente (el sondeo), sin poder confirmar, o con el relleno en la entrada: no hay confirmación.
  assert.equal(nextConfirmation({ changes, next: null }, 'k'), null);
  assert.equal(nextConfirmation({ changes: { ...changes, canConfirm: false }, next: { input, quote: after } }, 'k'), null);
  assert.equal(nextConfirmation({ changes, next: { input: withTenderedProbe(input), quote: after } }, 'k'), null);
});

test('D-139: un 409 sin diferencias visibles lleva el texto neutro; el efectivo de menos sin cambios, su mensaje de siempre', () => {
  assert.equal(noDifferencesMessage('QUOTE_CHANGED'), QUOTE_CONDITIONS_CHANGED);
  assert.equal(QUOTE_CONDITIONS_CHANGED, 'Cambiaron las condiciones de la venta, por ejemplo la fecha. Revisá antes de confirmar.');
  assert.equal(noDifferencesMessage('TENDERED_INSUFFICIENT'), null);
  assert.equal(noDifferencesMessage(undefined), null);
});
