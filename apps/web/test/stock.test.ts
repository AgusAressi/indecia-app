import test from 'node:test';
import assert from 'node:assert/strict';
import { checkUnitCost, writeOffCostChange, canAdjustStock, canSeeWriteOffCost, canWriteOff, checkCountQuantity, checkCountRows, checkWriteOffQuantity, countChange, cancelWriteOffChange, differenceText, monthLabel, normalizeQuantity, noteError, pendingCostText, reasonError, reportRow, signedQuantity, sourceTexts, splitReport, toMilli, withoutLotHint, writeOffChange, writeOffDoneText, type ControlProduct, type CountRow, type WriteOff, type WriteOffReportRow } from '../src/features/stock/stock.ts';
import { ApiError, errorMessage, errorProduct } from '../src/api.ts';

// Datos ficticios. El costo, el saldo, la diferencia del conteo y los totales los calcula la API (F2.6); la web solo
// valida lo que se escribe, arma el cuerpo y muestra la respuesta.
const ADMIN = ['stock.writeoff', 'stock.adjust', 'inventory.read', 'finance.read'];
const SELLER = ['stock.writeoff', 'inventory.read', 'tasks.use', 'sales.write'];

test('`08` §4.2 y D-122: los tres roles dan de baja; solo A y S ajustan, ven el informe, el control y el costo', () => {
  assert.equal(canWriteOff(ADMIN), true);
  assert.equal(canWriteOff(SELLER), true);
  assert.equal(canAdjustStock(ADMIN), true);
  assert.equal(canAdjustStock(SELLER), false);
  assert.equal(canSeeWriteOffCost(SELLER), false);
  assert.equal(canWriteOff(['inventory.read']), false);
});

test('cantidades sin float: normalización y milésimas', () => {
  assert.equal(normalizeQuantity(' 0,250 '), '0.250');
  assert.equal(normalizeQuantity('007'), '7');
  assert.equal(toMilli('1.5'), 1500n);
  assert.equal(toMilli('0.001'), 1n);
  assert.equal(toMilli('-2'), -2000n);
  assert.equal(toMilli('1.0000'), 1000n);
  assert.equal(toMilli('1.0001'), null);
  assert.equal(toMilli('abc'), null);
  // 0.1 + 0.2 no tiene problemas de redondeo: se compara en enteros.
  assert.equal(toMilli('0.3')! === toMilli('0.1')! + toMilli('0.2')!, true);
});

test('RF-VTO-10: cantidad de la baja mayor que 0, como máximo el saldo, enteros para unidad y 3 decimales para granel', () => {
  assert.deepEqual(checkWriteOffQuantity('2', 'UNIT', '10'), { value: '2', error: null });
  assert.deepEqual(checkWriteOffQuantity('10', 'UNIT', '10'), { value: '10', error: null });
  assert.match(checkWriteOffQuantity('11', 'UNIT', '10').error!, /El lote tiene 10 u\./);
  assert.match(checkWriteOffQuantity('', 'UNIT', '10').error!, /Ingresá la cantidad/);
  assert.match(checkWriteOffQuantity('0', 'UNIT', '10').error!, /mayor que 0/);
  assert.match(checkWriteOffQuantity('1,5', 'UNIT', '10').error!, /unidades enteras/);
  // "2.000" es entero: vale para unidad.
  assert.equal(checkWriteOffQuantity('2.000', 'UNIT', '10').error, null);
  assert.deepEqual(checkWriteOffQuantity('0,375', 'KG', '1.250'), { value: '0.375', error: null });
  assert.match(checkWriteOffQuantity('0.3755', 'KG', '1.250').error!, /tres decimales/);
  assert.match(checkWriteOffQuantity('1.251', 'KG', '1.250').error!, /El lote tiene 1,25 kg/);
  assert.match(checkWriteOffQuantity('-1', 'KG', '1').error!, /mayor que 0/);
  // Sin unidad conocida (la tarea no la trae): formato y saldo; la unidad la controla el servidor.
  assert.equal(checkWriteOffQuantity('0.5', 'PENDING', '6').error, null);
  assert.match(checkWriteOffQuantity('7', 'PENDING', '6').error!, /El lote tiene 6\./);
});

test('CP-SEG-01: el cuerpo de la baja lleva solo lote, cantidad, motivo, observación y clave (nunca costo), todo texto', () => {
  const change = writeOffChange({ lotId: '41', quantity: '2', reason: 'EXPIRED', note: '  ' }, 'key-00000001');
  assert.deepEqual(change, { method: 'POST', path: '/stock/write-offs', body: { lotId: '41', quantity: '2', reason: 'EXPIRED', idempotencyKey: 'key-00000001' } });
  const withNote = writeOffChange({ lotId: '41', quantity: '0.250', reason: 'BROKEN', note: ' se cayó ' }, 'key-00000002');
  assert.deepEqual(Object.keys(withNote.body).sort(), ['idempotencyKey', 'lotId', 'note', 'quantity', 'reason']);
  assert.equal(withNote.body.note, 'se cayó');
  assert.ok(Object.values(withNote.body).every(value => typeof value === 'string'));
  assert.ok(!Object.keys(withNote.body).some(key => /cost/i.test(key)));
  assert.match(noteError('x'.repeat(256))!, /255/);
  assert.equal(noteError(''), null);
});

test('anular una baja: motivo obligatorio y clave', () => {
  assert.deepEqual(cancelWriteOffChange('7', ' error de carga ', 'key-00000003'), { method: 'POST', path: '/stock/write-offs/7/cancel', body: { reason: 'error de carga', idempotencyKey: 'key-00000003' } });
  assert.match(reasonError(' a ')!, /al menos 3/);
  assert.match(reasonError('x'.repeat(256))!, /255/);
  assert.equal(reasonError('faltante sin lote'), null);
});

const writeOff = (extra: Partial<WriteOff> = {}): WriteOff => ({ id: '1', lotId: '41', skuId: '5', quantity: '3', reason: 'EXPIRED', businessDate: '2026-11-16', lotState: 'ACTIVE', cancelled: false, ...extra });

test('RN-COM-04 / CP-SEG-01: la vendedora no ve el costo de la baja, aunque la respuesta lo trajera', () => {
  const seller = writeOffDoneText(writeOff({ unitCost: '1000', totalCost: '3000', costPending: false }), { code: 'L-2298', unit: 'UNIT' }, false);
  assert.equal(seller, 'Baja registrada: 3 u. del lote L-2298 por vencido.');
  assert.doesNotMatch(seller, /\$|costo|pérdida/i);
  // CA-VTO-10: A y S ven la pérdida (3 budines a $1.000 = $3.000, calculado por la API).
  assert.equal(writeOffDoneText(writeOff({ unitCost: '1000', totalCost: '3000.00', costPending: false }), { code: 'L-2298', unit: 'UNIT' }, true), 'Baja registrada: 3 u. del lote L-2298 por vencido. Pérdida: $ 3.000,00.');
  assert.match(writeOffDoneText(writeOff({ unitCost: null, totalCost: null, costPending: true }), { code: 'L-1', unit: 'UNIT' }, true), /Costo pendiente/);
  // Sin los campos de costo (respuesta de la vendedora) no se inventa nada, ni siquiera para A y S.
  assert.equal(writeOffDoneText(writeOff({ reason: 'BROKEN' }), { code: 'L-1', unit: 'KG' }, true), 'Baja registrada: 3 kg del lote L-1 por roto.');
  assert.match(writeOffDoneText(writeOff({ lotState: 'WRITTEN_OFF' }), { code: 'L-1', unit: 'UNIT' }, false), /quedó dado de baja/);
});

test('RF-VTO-15: lo contado admite 0, enteros para unidad, 3 decimales para granel y exige la unidad definida', () => {
  assert.deepEqual(checkCountQuantity('0', 'UNIT'), { value: '0', error: null });
  assert.deepEqual(checkCountQuantity('10', 'UNIT'), { value: '10', error: null });
  assert.match(checkCountQuantity('2,5', 'UNIT').error!, /unidades enteras/);
  assert.deepEqual(checkCountQuantity('2,125', 'KG'), { value: '2.125', error: null });
  assert.match(checkCountQuantity('-1', 'KG').error!, /de 0 en adelante/);
  assert.match(checkCountQuantity('', 'KG').error!, /0 si no hay/);
  assert.match(checkCountQuantity('3', 'PENDING').error!, /por unidad o a granel/);
});

test('ajuste por conteo: cuerpo con renglones (lote solo si se contó uno), motivo general y clave', () => {
  const change = countChange([{ skuId: '5', counted: '10' }, { skuId: '6', lotId: '41', counted: '0.500' }, { skuId: '7', lotId: null, counted: '0' }], ' faltante sin lote ', 'key-00000004');
  assert.deepEqual(change, { method: 'POST', path: '/stock/counts', body: {
    lines: [{ skuId: '5', counted: '10' }, { skuId: '6', lotId: '41', counted: '0.500' }, { skuId: '7', counted: '0' }], reason: 'faltante sin lote', idempotencyKey: 'key-00000004' } });
});

const row = (extra: Partial<CountRow> = {}): CountRow => ({ key: 'k1', skuId: '5', code: 'GRA-01', name: 'Granola', unit: 'UNIT', counted: '10', ...extra });
test('conteo de varios productos: entre 1 y 100 renglones, cada producto una vez y cada cantidad válida', () => {
  assert.match(checkCountRows([]).error!, /al menos un producto/);
  assert.deepEqual(checkCountRows([row(), row({ key: 'k2', skuId: '6', name: 'Almendras', unit: 'KG', counted: '1,5' })]), { lines: [{ skuId: '5', counted: '10' }, { skuId: '6', counted: '1.5' }], error: null });
  assert.match(checkCountRows([row(), row({ key: 'k2' })]).error!, /dos veces/);
  assert.match(checkCountRows([row({ counted: '' })]).error!, /^Granola: /);
  assert.match(checkCountRows(Array.from({ length: 101 }, (_, index) => row({ key: `k${index}`, skuId: String(index + 1) }))).error!, /hasta 100/);
});

test('D-113: control de stock con signo, de dónde viene y la diferencia que devuelve la API', () => {
  assert.equal(signedQuantity('-2', 'UNIT'), '−2 u.');
  assert.equal(signedQuantity('2.500', 'KG'), '+2,5 kg');
  assert.equal(signedQuantity('0', 'UNIT'), '0 u.');
  assert.match(withoutLotHint('-2'), /Faltante/);
  assert.match(withoutLotHint('3'), /Sobrante/);
  const product: ControlProduct = { skuId: '5', productCode: 'GRA-01', productName: 'Granola', unit: 'UNIT', withoutLot: '-2', inLots: '14', total: '12',
    sources: { sales: { quantity: '-5', count: 2 }, returnsToWrittenOff: { quantity: '0', count: 0 }, receiptCancellations: { quantity: '-4', count: 1 }, adjustments: { quantity: '0', count: 0 } } };
  assert.deepEqual(sourceTexts(product), ['2 ventas sin lote (−5 u.)', '1 anulación de recepción con unidades ya descontadas (−4 u.)']);
  // CA-VTO-15: 12 → 10 da −2.
  assert.equal(differenceText('-2', 'UNIT'), '−2 u.');
  assert.equal(differenceText('0.000', 'KG'), 'Sin diferencia');
});

const reportItem = (extra: Partial<WriteOffReportRow> = {}): WriteOffReportRow => ({ id: '1', businessDate: '2026-11-05', productName: 'Budín de limón', productCode: 'BUD-01', unit: 'UNIT', lotId: '41', lotCode: 'L-2298', expiresOn: '2026-11-04',
  quantity: '3', reason: 'EXPIRED', unitCost: '1000', totalCost: '3000.00', costPending: false, author: 'Dueña', note: null, cancelled: false, cancelReason: null, ...extra });

test('CA-VTO-10: el informe separa las de costo pendiente (no suman) y marca las anuladas', () => {
  const view = reportRow(reportItem());
  assert.deepEqual(view, { id: '1', date: '05/11/2026', product: 'Budín de limón (BUD-01)', lot: 'L-2298', quantity: '3 u.', reason: 'Vencido', cost: '$ 3.000,00', author: 'Dueña', note: null, cancelled: false, cancelReason: null, costPending: false, canSetCost: false });
  const groups = splitReport([reportItem(), reportItem({ id: '2', unitCost: null, totalCost: null, costPending: true, lotCode: null }), reportItem({ id: '3', cancelled: true, cancelReason: 'error de carga', reason: 'BROKEN' })]);
  assert.deepEqual(groups.withCost.map(item => item.id), ['1', '3']);
  assert.deepEqual(groups.pending.map(item => [item.id, item.cost, item.lot]), [['2', 'Pendiente', 'Sin código']]);
  assert.equal(groups.withCost[1]!.cancelled, true);
  assert.equal(groups.withCost[1]!.reason, 'Roto');
  // D-132: "Cargar costo" a mano solo en pendientes de lotes de conteo o de apertura, no anuladas.
  assert.equal(reportRow(reportItem({ unitCost: null, totalCost: null, costPending: true, costFromReceipt: false })).canSetCost, true);
  assert.equal(reportRow(reportItem({ unitCost: null, totalCost: null, costPending: true, costFromReceipt: true })).canSetCost, false);
  assert.equal(reportRow(reportItem({ unitCost: null, totalCost: null, costPending: true, cancelled: true })).canSetCost, false);
  assert.match(pendingCostText(1), /^1 baja con costo pendiente: no suma/);
  assert.match(pendingCostText(3), /^3 bajas con costo pendiente: no suman/);
  assert.equal(reportRow(reportItem({ unit: 'KG', quantity: '0.750' })).quantity, '0,75 kg');
  assert.equal(monthLabel('2026-11'), 'noviembre de 2026');
});

test('mensajes de error de F2.6 sin mostrar el texto del servidor', () => {
  assert.match(errorMessage(new ApiError(409, 'STOCK_NOT_OPENED')), /apertura de stock/);
  assert.match(errorMessage(new ApiError(409, 'LOT_WRITTEN_OFF')), /ya está dado de baja/);
  assert.equal(errorMessage(new ApiError(409, 'WRITE_OFF_EXCEEDS_BALANCE', '0.25')), 'El lote tiene 0,25. No se puede dar de baja más que eso: actualizá los lotes y revisá la cantidad.');
  assert.match(errorMessage(new ApiError(409, 'WRITE_OFF_EXCEEDS_BALANCE')), /supera el saldo/);
  assert.equal(errorMessage(new ApiError(409, 'PRODUCT_UNAVAILABLE')), 'Ese producto no está vigente o no lleva stock.');
});

test('conteo: el error de un renglón dice de qué producto es, tomando solo el código con un patrón cerrado', () => {
  assert.equal(errorProduct('Producto GRA-01: Ese producto no está vigente o no lleva stock.'), 'GRA-01');
  assert.equal(errorProduct('Producto <script>: algo'), undefined);
  assert.equal(errorProduct('Producto GRA 01: algo'), undefined);
  assert.equal(errorProduct('Ingresá un motivo'), undefined);
  assert.equal(errorProduct(42), undefined);
  assert.equal(errorProduct(`Producto ${'A'.repeat(101)}: x`), undefined);
  // El resto del mensaje es el texto fijo del código, nunca el del servidor.
  assert.equal(errorMessage(new ApiError(409, 'PRODUCT_UNAVAILABLE', undefined, 'GRA-01')), 'Producto GRA-01: Ese producto no está vigente o no lleva stock.');
  assert.match(errorMessage(new ApiError(400, 'INVALID_COUNT', undefined, 'ALM.KG_2')), /^Producto ALM.KG_2: Lo contado/);
});

test('D-126: cargar el costo de una baja pendiente, costo sin float y cuerpo con costo, motivo y clave', () => {
  assert.deepEqual(checkUnitCost('1000'), { value: '1000', error: null });
  assert.deepEqual(checkUnitCost(' $ 1000,50 '), { value: '1000.50', error: null });
  assert.deepEqual(checkUnitCost('0'), { value: '0', error: null });
  assert.deepEqual(checkUnitCost('0,123456'), { value: '0.123456', error: null });
  // Con más de 6 decimales no se redondea: se rechaza.
  assert.match(checkUnitCost('0.1234567').error!, /seis decimales/);
  assert.match(checkUnitCost('-1').error!, /de 0 en adelante/);
  assert.match(checkUnitCost('1.000,50').error!, /sin separador de miles/);
  assert.match(checkUnitCost('abc').error!, /de 0 en adelante/);
  assert.match(checkUnitCost('').error!, /Ingresá el costo/);
  const change = writeOffCostChange('9', '1000.50', ' costo de la factura ', 'key-00000005');
  assert.deepEqual(change, { method: 'POST', path: '/stock/write-offs/9/cost', body: { unitCost: '1000.50', reason: 'costo de la factura', idempotencyKey: 'key-00000005' } });
  assert.ok(Object.values(change.body).every(value => typeof value === 'string'));
  assert.equal(errorMessage(new ApiError(409, 'WRITE_OFF_COST_SET')), 'Esa baja ya tiene costo. Actualizá el informe.');
  assert.match(errorMessage(new ApiError(400, 'INVALID_COST')), /seis decimales/);
});
