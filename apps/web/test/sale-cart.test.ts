import test from 'node:test';
import assert from 'node:assert/strict';
import { addCartProduct, canSellProduct, lookupBarcode, previewPaymentsReady, quantityUnits, validCart, saleDiscountSummary, type Product, type Quote } from '../src/features/sales/newSale.ts';

const unit: Product = { id: '1', code: '001', name: 'Producto', barcodes: ['00123'], unit: 'UNIT', price: '10.50', sourceStock: '4' };
const kg: Product = { ...unit, id: '2', unit: 'KG' };

test('resumen visual usa los descuentos cotizados exactos y trunca el total original como el total (RN-VEN-01)', () => {
  const line = (netAmount: string, discountAmount: string, discountPercent: string) => ({ netAmount, discountAmount, discountPercent }) as Quote['lines'][number];
  assert.equal(saleDiscountSummary(null), null);
  assert.equal(saleDiscountSummary({ lines: [line('12.5', '0', '0')] }), null);
  assert.deepEqual(saleDiscountSummary({ lines: [line('11594.871', '1288.319', '10')] }), { originalTotal: '12883.00', discountAmount: '1288.319', percent: '10' });
  assert.deepEqual(saleDiscountSummary({ lines: [line('0.225', '0.025', '10'), line('0.2', '0.05', '20')] }), { originalTotal: '0.00', discountAmount: '0.075', percent: null });
  assert.deepEqual(saleDiscountSummary({ lines: [line('0', '123456789012345.123456789012345', '100')] }), { originalTotal: '123456789012345.00', discountAmount: '123456789012345.123456789012345', percent: '100' });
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
