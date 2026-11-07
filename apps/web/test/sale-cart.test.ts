import test from 'node:test';
import assert from 'node:assert/strict';
import { addCartProduct, canSellProduct, lookupBarcode, previewPaymentsReady, quantityUnits, validCart, saleDiscountSummary, type Product, type Quote } from '../src/features/sales/newSale.ts';
import { displayCents, displayTotals, showRounding } from '../src/features/sales/salesPresentation.ts';

const unit: Product = { id: '1', code: '001', name: 'Producto', barcodes: ['00123'], unit: 'UNIT', price: '10.50', sourceStock: '4' };
const kg: Product = { ...unit, id: '2', unit: 'KG' };

test('resumen visual a 2 decimales: tachado − descuento = total, con el redondeo incluido y avisado (F1.1)', () => {
  const line = (netAmount: string, discountAmount: string, discountPercent: string) => ({ netAmount, discountAmount, discountPercent }) as Quote['lines'][number];
  assert.equal(saleDiscountSummary(null), null);
  assert.equal(saleDiscountSummary({ lines: [line('12.5', '0', '0')], total: '12.00' }), null);
  assert.deepEqual(saleDiscountSummary({ lines: [line('11594.871', '1288.319', '10')], total: '11594.00' }), { originalTotal: '12883.19', discountAmount: '1289.19', rounded: true, percent: '10' });
  assert.deepEqual(saleDiscountSummary({ lines: [line('0.225', '0.025', '10'), line('0.2', '0.05', '20')], total: '0.00' }), { originalTotal: '0.50', discountAmount: '0.50', rounded: true, percent: null });
  assert.deepEqual(saleDiscountSummary({ lines: [line('0', '123456789012345.123456789012345', '100')], total: '0.00' }), { originalTotal: '123456789012345.12', discountAmount: '123456789012345.12', rounded: false, percent: '100' });
});

// Caso ficticio pedido por Agus: budín $4.200 con 15 %, granola 0,125 kg a $12.345 y almendras 0,333 kg a $9.870, todo con 15 %.
const discountedCase = { lines: [{ netAmount: '3570', discountAmount: '630' }, { netAmount: '1311.65625', discountAmount: '231.46875' }, { netAmount: '2793.7035', discountAmount: '493.0065' }], total: '7675.00' };
const cents = (value: string) => BigInt(value.replace('.', ''));

test('displayTotals: revisión y ticket muestran 2 decimales y las filas suman exactamente el total (F1.1)', () => {
  const shown = displayTotals(discountedCase.lines, discountedCase.total)!;
  assert.deepEqual(shown, { lines: ['3570.00', '1311.65', '2793.70'], gross: '9029.83', discounts: '1354.48', subtotal: '7675.35', rounding: '-0.35', total: '7675.00' });
  assert.equal(shown.lines.reduce((sum, value) => sum + cents(value), 0n), cents(shown.subtotal));
  assert.equal(cents(shown.gross) - cents(shown.discounts), cents(shown.subtotal));
  assert.equal(cents(shown.subtotal) + cents(shown.rounding), cents(shown.total));
  assert.deepEqual(saleDiscountSummary({ lines: discountedCase.lines.map(line => ({ ...line, discountPercent: '15' })) as Quote['lines'], total: '7675.00' }), { originalTotal: '9029.83', discountAmount: '1354.83', rounded: true, percent: '15' });
  assert.equal(displayCents('1311.65625'), '1311.65');
  assert.equal(displayCents('-0.35975'), '-0.35');
});

test('displayTotals: con varios renglones chicos el redondeo mostrado puede salir positivo, pero las filas siguen cerrando (caso límite F1.1)', () => {
  const shown = displayTotals([{ netAmount: '0.335', discountAmount: '0' }, { netAmount: '0.335', discountAmount: '0' }, { netAmount: '0.335', discountAmount: '0' }], '1.00')!;
  assert.deepEqual(shown, { lines: ['0.33', '0.33', '0.33'], gross: '0.99', discounts: '0.00', subtotal: '0.99', rounding: '0.01', total: '1.00' });
  assert.equal(cents(shown.subtotal) + cents(shown.rounding), cents(shown.total));
  // Decisión de Agus: un redondeo mostrado positivo no se muestra.
  assert.equal(showRounding(shown.rounding), false);
  assert.equal(showRounding('-0.35'), true); assert.equal(showRounding('0.00'), false); assert.equal(showRounding('-0.00'), false);
});

test('repetir un producto agrupa cantidades y conserva el descuento sin mutar el carrito', () => {
  const original = [{ product: unit, quantity: '2', discount: '5' }];
  const result = addCartProduct(original, unit, '1');
  assert.equal(result.length, 1); assert.equal(result[0]!.quantity, '3'); assert.equal(result[0]!.discount, '5');
  assert.equal(original[0]!.quantity, '2');
});

test('granel exige peso positivo explícito y suma milésimos sin errores de float', () => {
  assert.throws(() => addCartProduct([], kg, ''));
  assert.throws(() => addCartProduct([], kg, '0'));
  assert.equal(addCartProduct(addCartProduct([], kg, '0,125'), kg, '0.001')[0]!.quantity, '0.126');
  assert.equal(quantityUnits('0.0001', 'KG'), null);
  assert.equal(quantityUnits('1.5', 'UNIT'), null);
  assert.equal(quantityUnits('-1', 'KG'), null);
  assert.equal(quantityUnits('1e3', 'UNIT'), null);
});

test('no agrega pendientes, inactivos o sin precio y conserva el límite de cien renglones', () => {
  for (const product of [{ ...unit, unit: 'PENDING' as const }, { ...unit, active: false }, { ...unit, price: '0.00' }, { ...unit, price: null }]) {
    assert.equal(canSellProduct(product), false); assert.throws(() => addCartProduct([], product, '1'));
  }
  const full = Array.from({ length: 100 }, (_, i) => ({ product: { ...unit, id: String(i + 1) }, quantity: '1', discount: '0' }));
  assert.throws(() => addCartProduct(full, { ...unit, id: '101' }, '1'));
  assert.equal(addCartProduct(full, unit, '1').length, 100);
  assert.throws(() => addCartProduct([{ product: unit, quantity: '999999999999', discount: '0' }], unit, '1'));
});

test('la vista previa espera cantidades, descuentos y medios completos sin sustituir validación del servidor', () => {
  assert.equal(validCart([{ product: unit, quantity: '1', discount: '100.000001' }]), false);
  assert.equal(validCart([{ product: unit, quantity: '1', discount: '100' }]), true);
  assert.equal(validCart([{ product: kg, quantity: '0,125', discount: '2,5' }]), true);
  assert.equal(validCart([{ product: unit, quantity: '', discount: '0' }]), false);
  assert.equal(previewPaymentsReady([]), true);
  assert.equal(previewPaymentsReady([{ method: 'CASH', accountId: '', amount: '' }]), false);
  assert.equal(previewPaymentsReady([{ method: 'CREDIT', accountId: '1', amount: '10.50', installments: 37 }]), false);
  assert.equal(previewPaymentsReady([{ method: 'CASH', accountId: '1', amount: '10.50' }]), true);
  // F1.3: el efectivo puede ir solo con lo entregado (se aplica lo que falta); otros medios no.
  assert.equal(previewPaymentsReady([{ method: 'CASH', accountId: '1', tendered: '20000' }]), true);
  assert.equal(previewPaymentsReady([{ method: 'CASH', accountId: '1' }]), false);
  assert.equal(previewPaymentsReady([{ method: 'DEBIT', accountId: '1', tendered: '20000' }]), false);
  assert.equal(previewPaymentsReady([{ method: 'DEBIT', accountId: '1', amount: '10', tendered: '20' }]), false);
});

test('el lector consulta coincidencia exacta con ceros iniciales y no agrega coincidencias ambiguas', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    const path = new URL(String(url), 'http://local.test');
    assert.equal(path.searchParams.get('barcode'), '00123'); assert.equal(path.searchParams.has('q'), false);
    assert.equal(options?.credentials, 'same-origin');
    return new Response(JSON.stringify({ products: [unit], total: 1 }), { status: 200 });
  };
  try {
    assert.deepEqual(await lookupBarcode('00123'), unit);
    globalThis.fetch = async () => new Response(JSON.stringify({ products: [], total: 0 }), { status: 200 });
    assert.equal(await lookupBarcode('00123'), null);
    globalThis.fetch = async () => new Response(JSON.stringify({ products: [unit, kg], total: 2 }), { status: 200 });
    await assert.rejects(lookupBarcode('00123'));
  } finally { globalThis.fetch = original; }
});
