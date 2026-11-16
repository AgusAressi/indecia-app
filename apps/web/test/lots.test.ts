import test from 'node:test';
import assert from 'node:assert/strict';
import { canViewLots, LOT_COLUMNS, LOT_WARNING_TEXT, lotRow, lotsEmptyText, quantityWithUnit, quoteLineNotes, saleLotLines, visibleLots, type ProductLot } from '../src/features/lots/lots.ts';

// Datos ficticios. Las advertencias y el lote los decide la API (FEFO, RF-VTO-08); la web solo los muestra.
const negative = (after: string) => `Quedará stock negativo: ${after}. Permitido en esta etapa.`;

test('RF-VTO-09: cada advertencia del FEFO tiene su texto de mostrador y no se repite', () => {
  assert.deepEqual(quoteLineNotes({ lotWarnings: ['EXPIRED'] }, negative), ['Se descuenta de un lote vencido: avisale al cliente o revisá la góndola.']);
  assert.deepEqual(quoteLineNotes({ lotWarnings: ['NEAR'] }, negative), ['Se descuenta de un lote que vence pronto.']);
  assert.deepEqual(quoteLineNotes({ lotWarnings: ['NO_STOCK'] }, negative), ['No alcanza el stock de los lotes: el resto queda sin lote para el próximo control.']);
  // Varios lotes: primero lo vencido, después lo que vence pronto y al final el faltante.
  assert.deepEqual(quoteLineNotes({ lotWarnings: ['NO_STOCK', 'NEAR', 'EXPIRED', 'NEAR'] }, negative), [LOT_WARNING_TEXT.EXPIRED, LOT_WARNING_TEXT.NEAR, LOT_WARNING_TEXT.NO_STOCK]);
  // Sin advertencias (o un renglón de una vista previa anterior a F2.3), no hay aviso.
  assert.deepEqual(quoteLineNotes({ lotWarnings: [] }, negative), []);
  assert.deepEqual(quoteLineNotes({}, negative), []);
  // Un valor desconocido no se muestra crudo.
  assert.deepEqual(quoteLineNotes({ lotWarnings: ['OTRO'] }, negative), []);
});

test('RF-VEN-05: el faltante sin lote se integra con el aviso de stock negativo, sin duplicarlo', () => {
  assert.deepEqual(quoteLineNotes({ lotWarnings: ['NO_STOCK'], negativeStock: true, stockAfter: '-2.000' }, negative), [`${LOT_WARNING_TEXT.NO_STOCK} Stock posterior: -2.`]);
  // Producto todavía sin seguimiento por lote: queda el aviso de stock negativo de siempre, con coma decimal.
  assert.deepEqual(quoteLineNotes({ lotWarnings: [], negativeStock: true, stockAfter: '-0.500' }, negative), ['Quedará stock negativo: -0,5. Permitido en esta etapa.']);
  assert.deepEqual(quoteLineNotes({ lotWarnings: ['EXPIRED'], negativeStock: true, stockAfter: '-1' }, negative), [LOT_WARNING_TEXT.EXPIRED, 'Quedará stock negativo: -1. Permitido en esta etapa.']);
});

test('detalle de la venta: cada lote descontado con cantidad, código y vencimiento; el faltante sin lote', () => {
  const views = saleLotLines([
    { lotCode: 'L-123', expiresOn: '2026-11-30', quantity: '3', warning: null },
    { lotCode: 'L-090', expiresOn: '2026-11-10', quantity: '1', warning: 'EXPIRED' },
    { lotCode: 'INT-20261105-000042', expiresOn: '2026-11-20', quantity: '2', warning: 'NEAR' },
    { lotCode: 'L-777', expiresOn: null, quantity: '1', warning: null },
    { lotCode: null, expiresOn: null, quantity: '2', warning: 'NO_STOCK' },
  ], 'UNIT');
  assert.deepEqual(views.map(view => view.text), [
    '3 u. · Lote L-123 · vence 30/11/2026',
    '1 u. · Lote L-090 · vence 10/11/2026',
    '2 u. · Lote interno INT-20261105-000042 · vence 20/11/2026',
    '1 u. · Lote L-777 · sin fecha',
    '2 u. sin lote (faltante)',
  ]);
  assert.deepEqual(views.map(view => view.warning), [null, 'EXPIRED', 'NEAR', null, 'NO_STOCK']);
  assert.deepEqual(views.map(view => view.missing), [false, false, false, false, true]);
  // Granel: en kg, con coma y sin ceros de más.
  assert.equal(saleLotLines([{ lotCode: 'G-1', expiresOn: '2026-12-01', quantity: '0.250', warning: null }], 'KG')[0]!.text, '0,25 kg · Lote G-1 · vence 01/12/2026');
  assert.equal(saleLotLines([{ lotCode: null, expiresOn: null, quantity: '1.500', warning: 'NO_STOCK' }], 'KG')[0]!.text, '1,5 kg sin lote (faltante)');
});

test('ventas anteriores a F2.3: sin lotes, lista vacía o movimiento sin lote ni advertencia, no se muestra nada', () => {
  assert.deepEqual(saleLotLines(undefined, 'UNIT'), []);
  assert.deepEqual(saleLotLines([], 'UNIT'), []);
  assert.deepEqual(saleLotLines([{ lotCode: null, expiresOn: null, quantity: '4', warning: null }], 'UNIT'), []);
});

const lot = (id: string, state: ProductLot['state'], extra: Partial<ProductLot> = {}): ProductLot => ({ id, code: `L-${id}`, internal: false, origin: 'RECEIPT', expiresOn: '2026-12-15', receivedOn: '2026-11-01', balance: state === 'ACTIVE' ? '5' : '0', state, dateStatus: 'VALID', ...extra });

test('modal de lotes: por defecto solo los activos; el interruptor suma agotados y dados de baja', () => {
  const lots = [lot('1', 'ACTIVE'), lot('2', 'EXHAUSTED'), lot('3', 'WRITTEN_OFF'), lot('4', 'ACTIVE')];
  assert.deepEqual(visibleLots(lots, false).map(item => item.id), ['1', '4']);
  assert.deepEqual(visibleLots(lots, true).map(item => item.id), ['1', '2', '3', '4']);
  assert.equal(lotsEmptyText(0, false), 'Este producto no tiene lotes todavía.');
  assert.match(lotsEmptyText(2, false), /Ver también agotados y dados de baja/);
});

test('modal de lotes: código, vencimiento, saldo con unidad y estados con texto', () => {
  assert.deepEqual(lotRow(lot('1', 'ACTIVE', { dateStatus: 'NEAR' }), 'UNIT'), { id: '1', code: 'L-1', codeKind: 'supplier', expires: '15/12/2026', received: '01/11/2026', balance: '5 u.', state: 'ACTIVE', stateLabel: 'Activo', dateStatus: 'NEAR', dateLabel: 'Vence pronto' });
  const internal = lotRow(lot('2', 'EXHAUSTED', { code: 'INT-20261101-000002', internal: true, dateStatus: 'EXPIRED' }), 'UNIT');
  assert.equal(internal.code, 'Interno INT-20261101-000002');
  assert.equal(internal.stateLabel, 'Agotado');
  assert.equal(internal.dateLabel, 'Vencido');
  const opening = lotRow(lot('3', 'ACTIVE', { code: null, origin: 'OPENING', expiresOn: null, dateStatus: 'UNKNOWN', balance: '12.500' }), 'KG');
  assert.deepEqual([opening.code, opening.expires, opening.balance, opening.dateLabel], ['Apertura', 'Sin fecha', '12,5 kg', 'Sin fecha']);
  assert.equal(lotRow(lot('4', 'WRITTEN_OFF', { receivedOn: null }), 'UNIT').stateLabel, 'Dado de baja');
  assert.equal(lotRow(lot('4', 'WRITTEN_OFF', { receivedOn: null }), 'UNIT').received, 'Sin dato');
  assert.equal(lotRow(lot('5', 'ACTIVE'), 'UNIT').dateLabel, 'Vigente');
  assert.equal(quantityWithUnit('1234.000', 'KG'), '1.234 kg');
});

test('RN-COM-04: la vendedora ve la acción "Lotes", pero la tabla nunca lleva costos', () => {
  // Permisos de cada rol, como los define la API (apps/api/src/auth/policy.ts).
  const seller = ['receipts.write', 'shifts.open.own', 'shifts.read.own', 'sales.write', 'sales.read.own.today', 'sales.read.for.payment', 'payments.write', 'customers.write', 'inventory.read', 'shifts.close.own'];
  assert.equal(canViewLots(seller), true);
  assert.equal(canViewLots(['inventory.read', 'inventory.manage', 'finance.read']), true);
  assert.equal(canViewLots([]), false);
  assert.ok(LOT_COLUMNS.every(column => !/costo|margen/i.test(column)));
  // Aunque la respuesta trajera un costo, la fila de la vista no lo copia.
  const row = lotRow({ ...lot('9', 'ACTIVE'), unitCost: '1500.00' } as ProductLot, 'UNIT');
  assert.ok(!Object.keys(row).some(key => /cost/i.test(key)));
  assert.ok(!Object.values(row).some(value => String(value).includes('1500')));
});

test('F2.3: una venta que salió del lote de apertura lo muestra; una venta vieja sin lote, no', () => {
  assert.deepEqual(saleLotLines([{ lotCode: null, expiresOn: null, quantity: '2', warning: null, hasLot: true, origin: 'OPENING' }], 'UNIT').map(view => view.text), ['2 u. · Lote de apertura · sin fecha']);
  assert.deepEqual(saleLotLines([{ lotCode: null, expiresOn: null, quantity: '2', warning: null, hasLot: false, origin: null }], 'UNIT'), []);
});
