import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiError, errorMessage, request } from '../src/api.ts';
import { sendChange } from '../src/features/settings/discountSettingsApi.ts';
import { canLoadCost, canReceive, confirmationText, costActionVisible, errorRow, expiryRequired, formProblems, hasProblems, lineCostChange, missingText, newRow, quantityText, receiptChange, receiptDateRange, receiptDateReasonRequired, receiptsListPath, rowErrors, rowFields, type ReceivingForm, type ReceivingProduct } from '../src/features/receiving/receiving.ts';

// Datos ficticios. Permisos tal como los manda la sesión (auth/policy.ts, F2.2).
const SELLER = ['sales.write', 'payments.write', 'customers.write', 'inventory.read', 'receipts.write'];
const ADMIN = ['procurement.manage', 'inventory.read', 'inventory.manage', 'receipts.write', 'receipts.cost'];
const TODAY = '2026-11-13';
const expiry = (type: 'SHORT' | 'NORMAL' | 'NONE') => ({ type, nearDays: type === 'NONE' ? null : 7, typeSource: 'CATEGORY' as const, daysSource: type === 'NONE' ? null : 'CATEGORY' as const, productType: null, productNearDays: null });
const yogur: ReceivingProduct = { id: '11', code: 'YG-NAT', name: 'Yogur griego natural (ficticio)', unit: 'UNIT', expiry: expiry('SHORT') };
const sal: ReceivingProduct = { id: '12', code: 'SAL-500', name: 'Sal marina fina 500 g (ficticio)', unit: 'UNIT', expiry: expiry('NONE') };
const nueces: ReceivingProduct = { id: '13', code: 'NUE-GR', name: 'Nueces a granel (ficticio)', unit: 'KG', expiry: expiry('NORMAL') };
function form(rows: ReceivingForm['rows'], patch: Partial<ReceivingForm> = {}): ReceivingForm {
  return { supplierId: '5', reference: 'R-0001-00012345', noReference: false, receivedOn: TODAY, reason: '', rows, ...patch };
}
function row(product: ReceivingProduct, values: { quantity?: string; expiresOn?: string; lotCode?: string; unitCost?: string } = {}) {
  return { ...newRow(product, `k-${product.id}-${values.expiresOn ?? 'x'}`), quantity: '12', ...values };
}

test('permisos: la vendedora recibe pero no carga costos; A y S, las dos cosas', () => {
  assert.equal(canReceive(SELLER), true);
  assert.equal(canLoadCost(SELLER), false);
  assert.equal(canReceive(ADMIN), true);
  assert.equal(canLoadCost(ADMIN), true);
});

test('RN-COM-04 / CA-COM-08: la vendedora no tiene campo de costo ni lo manda en el cuerpo', () => {
  assert.deepEqual(rowFields(false), ['quantity', 'lotCode', 'expiresOn']);
  assert.ok(rowFields(true).includes('unitCost'));
  // Aunque el estado tuviera un costo (por ejemplo, un formulario mal armado), sin el permiso no sale nunca.
  const lines = [row(yogur, { expiresOn: '2026-11-18', unitCost: '1450' })];
  const change = receiptChange(form(lines), { today: TODAY, withCost: false }, 'key-1')!;
  const text = JSON.stringify(change.body);
  assert.equal(text.includes('unitCost'), false);
  assert.equal(text.includes('purchaseDocumentId'), false);
  assert.deepEqual(change, { method: 'POST', path: '/procurement/receipts', body: { supplierId: '5', reference: 'R-0001-00012345', receivedOn: TODAY, lines: [{ skuId: '11', quantity: '12', expiresOn: '2026-11-18' }], idempotencyKey: 'key-1' } });
  // Y un costo inválido no la bloquea: el campo no existe para ella.
  assert.deepEqual(rowErrors(row(yogur, { expiresOn: TODAY, unitCost: 'abc' }), TODAY, false), {});
});

test('A y S: el costo es opcional; si lo ponen va como texto, si no, queda pendiente (no se manda)', () => {
  const lines = [row(yogur, { expiresOn: '2026-11-18', unitCost: '1450,5' }), row(sal)];
  const body = receiptChange(form(lines), { today: TODAY, withCost: true }, 'key-2')!.body as { lines: Record<string, string>[] };
  assert.deepEqual(body.lines, [{ skuId: '11', quantity: '12', expiresOn: '2026-11-18', unitCost: '1450.5' }, { skuId: '12', quantity: '12' }]);
  assert.match(rowErrors(row(yogur, { expiresOn: TODAY, unitCost: '-3' }), TODAY, true).unitCost ?? '', /costo/);
});

test('RF-VTO-02 / CA-VTO-02a y b: la fecha es obligatoria según el tipo de vencimiento del producto', () => {
  assert.equal(expiryRequired(newRow(yogur, 'a')), true);
  assert.equal(expiryRequired(newRow(nueces, 'b')), true);
  assert.equal(expiryRequired(newRow(sal, 'c')), false);
  // Sin tipo informado por la API no se bloquea en la pantalla: el servidor decide al confirmar.
  assert.equal(expiryRequired(newRow({ ...yogur, expiry: undefined }, 'd')), false);
  assert.match(rowErrors(row(yogur), TODAY, false).expiresOn ?? '', /^Falta la fecha de vencimiento/);
  assert.equal(rowErrors(row(sal), TODAY, false).expiresOn, undefined);
  // Con un renglón sin fecha no se arma el cuerpo y la línea de "qué falta" dice cuál.
  const blocked = form([row(sal), row(yogur)]);
  assert.equal(receiptChange(blocked, { today: TODAY, withCost: false }, 'k'), null);
  assert.equal(missingText(formProblems(blocked, TODAY, false), blocked.rows), 'Para confirmar, revisá: vencimiento del renglón 2.');
});

test('CA-VTO-02c: aviso de fecha pasada; la fecha de hoy se acepta', () => {
  assert.match(rowErrors(row(yogur, { expiresOn: '2026-11-12' }), TODAY, false).expiresOn ?? '', /ya pasó/);
  assert.equal(rowErrors(row(yogur, { expiresOn: TODAY }), TODAY, false).expiresOn, undefined);
  // También en un producto "no vence": si se carga una fecha, no puede ser pasada.
  assert.match(rowErrors(row(sal, { expiresOn: '2026-01-01' }), TODAY, false).expiresOn ?? '', /ya pasó/);
});

test('cantidad: unidades enteras y kg con hasta tres decimales, mayor que cero', () => {
  assert.equal(quantityText('12', 'UNIT'), '12');
  assert.equal(quantityText('1,5', 'UNIT'), null);
  assert.equal(quantityText('0', 'UNIT'), null);
  assert.equal(quantityText('1,250', 'KG'), '1.250');
  assert.equal(quantityText('007', 'UNIT'), '7');
  assert.equal(quantityText('1.2345', 'KG'), null);
  assert.match(rowErrors(row(yogur, { quantity: '', expiresOn: TODAY }), TODAY, false).quantity ?? '', /cantidad/);
});

test('D-93: "Vino sin remito" manda noReference y no manda reference; sin la casilla, el remito es obligatorio', () => {
  const lines = [row(sal)];
  const body = receiptChange(form(lines, { noReference: true, reference: 'quedó escrito' }), { today: TODAY, withCost: false }, 'k3')!.body;
  assert.equal(body.noReference, true);
  assert.equal('reference' in body, false);
  const missing = form(lines, { reference: '  ' });
  assert.ok(formProblems(missing, TODAY, false).reference);
  assert.equal(receiptChange(missing, { today: TODAY, withCost: false }, 'k4'), null);
});

test('fecha de recepción no futura (los dos roles)', () => {
  assert.ok(formProblems(form([row(sal)], { receivedOn: '2026-11-14' }), TODAY, false).receivedOn);
  assert.ok(formProblems(form([row(sal)], { receivedOn: '2026-11-14' }), TODAY, true).receivedOn);
  assert.equal(hasProblems(formProblems(form([row(sal)]), TODAY, false)), false);
  assert.ok(formProblems(form([]), TODAY, false).lines);
});

test('D-97: con fecha de hoy no hay motivo: ni se pide ni se manda, aunque haya quedado algo escrito', () => {
  assert.equal(receiptDateReasonRequired(TODAY, TODAY), false);
  const today = form([row(sal)], { reason: 'quedó escrito' });
  assert.equal(formProblems(today, TODAY, false).reason, undefined);
  assert.equal('reason' in receiptChange(today, { today: TODAY, withCost: false }, 'k')!.body, false);
  assert.equal('reason' in receiptChange(form([row(sal)]), { today: TODAY, withCost: true }, 'k')!.body, false);
});

test('D-97: con fecha anterior el motivo es obligatorio (3 a 255) y se manda recortado', () => {
  assert.equal(receiptDateReasonRequired('2026-11-12', TODAY), true);
  const yesterday = form([row(sal)], { receivedOn: '2026-11-12' });
  assert.match(formProblems(yesterday, TODAY, false).reason ?? '', /motivo de la fecha anterior/);
  assert.equal(receiptChange(yesterday, { today: TODAY, withCost: false }, 'k'), null);
  assert.equal(missingText(formProblems(yesterday, TODAY, false), yesterday.rows), 'Para confirmar, revisá: el motivo de la fecha anterior.');
  assert.ok(formProblems({ ...yesterday, reason: 'ok' }, TODAY, false).reason);
  assert.ok(formProblems({ ...yesterday, reason: 'x'.repeat(256) }, TODAY, false).reason);
  const body = receiptChange({ ...yesterday, reason: '  Llegó a última hora  ' }, { today: TODAY, withCost: false }, 'k')!.body;
  assert.equal(body.reason, 'Llegó a última hora');
  assert.equal(body.receivedOn, '2026-11-12');
});

test('D-95: la vendedora elige hoy o ayer; administración cualquier fecha hasta hoy', () => {
  assert.deepEqual(receiptDateRange(false, TODAY), { min: '2026-11-12', max: TODAY });
  assert.deepEqual(receiptDateRange(true, TODAY), { max: TODAY });
  // Cambio de mes: ayer del 1 de diciembre es el 30 de noviembre.
  assert.equal(receiptDateRange(false, '2026-12-01').min, '2026-11-30');
  const older = form([row(sal)], { receivedOn: '2026-11-11', reason: 'Llegó el martes' });
  assert.match(formProblems(older, TODAY, false).receivedOn ?? '', /hoy o de ayer/);
  assert.equal(formProblems(older, TODAY, false).reason, undefined, 'primero se corrige la fecha');
  assert.equal(receiptChange(older, { today: TODAY, withCost: false }, 'k'), null);
  assert.equal(formProblems(older, TODAY, true).receivedOn, undefined);
  assert.equal(receiptChange(older, { today: TODAY, withCost: true }, 'k')!.body.reason, 'Llegó el martes');
  assert.match(errorMessage(new ApiError(403, 'RECEIPT_DATE_NOT_ALLOWED')), /hoy o de ayer/);
  assert.match(errorMessage(new ApiError(400, 'RECEIPT_DATE_REASON_REQUIRED')), /motivo de la fecha anterior/);
});

test('productos sin modalidad o deshabilitados no se pueden agregar', () => {
  assert.throws(() => newRow({ ...yogur, unit: 'PENDING' }, 'x'));
  assert.throws(() => newRow({ ...yogur, active: false }, 'x'));
});

test('confirmación: N productos y lotes internos; el costo pendiente solo para A y S', () => {
  const lines = [
    { id: '1', skuId: '11', code: 'YG', name: 'Yogur', unit: 'UNIT', quantity: '12', lotCode: 'L-2311', internalLotCode: null, expiresOn: '2026-11-18', pendingCost: true },
    { id: '2', skuId: '14', code: 'PAN', name: 'Pan', unit: 'UNIT', quantity: '5', lotCode: null, internalLotCode: 'INT-20261113-000123', expiresOn: '2026-11-15', pendingCost: true },
  ];
  const seller = confirmationText({ lines }, false);
  assert.equal(seller.title, 'Recepción confirmada: 2 productos ingresaron al stock.');
  assert.deepEqual(seller.details, ['Uno quedó con lote interno porque el envase no traía código.']);
  assert.equal(JSON.stringify(seller).toLowerCase().includes('costo'), false);
  const admin = confirmationText({ lines }, true);
  assert.match(admin.details.join(' '), /2 quedaron con costo pendiente/);
  assert.equal(confirmationText({ lines: [lines[0]!] }, false).title, 'Recepción confirmada: 1 producto ingresó al stock.');
});

test('"Cargar costo" solo para A y S, en renglones pendientes de recepciones vigentes', () => {
  const live = { cancelledAt: null }, cancelled = { cancelledAt: '2026-11-13T15:00:00.000Z' };
  assert.equal(costActionVisible(SELLER, live, { pendingCost: true }), false);
  assert.equal(costActionVisible(ADMIN, live, { pendingCost: true }), true);
  assert.equal(costActionVisible(ADMIN, live, { pendingCost: false }), false);
  assert.equal(costActionVisible(ADMIN, cancelled, { pendingCost: true }), false);
  assert.equal(costActionVisible(ADMIN, live, {}), false);
  assert.deepEqual(lineCostChange('7', '21', '1450,5', ' Factura A-0003 ', 'k5'), { method: 'PATCH', path: '/procurement/receipts/7/lines/21/cost', body: { unitCost: '1450.5', reason: 'Factura A-0003', idempotencyKey: 'k5' } });
  assert.equal(lineCostChange('7', '21', '', 'Factura', 'k6'), null);
  assert.equal(lineCostChange('7', '21', '10', 'no', 'k7'), null);
});

test('filtro "Solo con costo pendiente" en la URL del listado', async () => {
  assert.equal(receiptsListPath({ page: 1, pendingCost: true }), '/procurement/receipts?page=1&pageSize=25&pendingCost=true');
  assert.equal(receiptsListPath({ page: 2, supplierId: '5' }), '/procurement/receipts?page=2&pageSize=25&supplierId=5');
  const original = globalThis.fetch;
  let seen = '';
  globalThis.fetch = async url => { seen = String(url); return new Response(JSON.stringify({ receipts: [], total: 0 }), { status: 200 }); };
  try { await request(receiptsListPath({ page: 1, pendingCost: true })); }
  finally { globalThis.fetch = original; }
  assert.equal(new URL(seen, 'http://local.test').searchParams.get('pendingCost'), 'true');
});

test('el envío de la vendedora va con CSRF y sin costo; un reintento reenvía la misma clave', async () => {
  const change = receiptChange(form([row(yogur, { expiresOn: '2026-11-18' })], { noReference: true }), { today: TODAY, withCost: false }, 'same-key')!;
  const original = globalThis.fetch;
  const bodies: Record<string, unknown>[] = [];
  globalThis.fetch = async (url, options) => {
    assert.equal(String(url), '/api/procurement/receipts');
    assert.equal(options?.method, 'POST');
    assert.equal((options?.headers as Record<string, string>)['x-csrf-token'], 'csrf');
    bodies.push(JSON.parse(String(options?.body)));
    return bodies.length === 1 ? new Response('', { status: 503 }) : new Response(JSON.stringify({ receipt: { id: '1', lines: [] } }), { status: 201 });
  };
  try {
    await assert.rejects(sendChange(change, 'csrf'), (error: unknown) => error instanceof ApiError && error.status === 503);
    await sendChange(change, 'csrf');
  } finally { globalThis.fetch = original; }
  assert.equal(bodies.length, 2);
  assert.deepEqual(bodies[0], bodies[1]);
  assert.equal(bodies[0]!.idempotencyKey, 'same-key');
  assert.equal('unitCost' in (bodies[0]!.lines as Record<string, unknown>[])[0]!, false);
  assert.equal('reference' in bodies[0]!, false);
});

test('errores del servidor por renglón: se toma solo el número y se marca el renglón', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ code: 'EXPIRY_PAST', message: 'Renglón 2 (Yogur <b>x</b>): la fecha de vencimiento ya pasó.' }), { status: 400 });
  try {
    await assert.rejects(request('/procurement/receipts', { method: 'POST', body: {} }), (error: unknown) => {
      const message = errorMessage(error);
      assert.equal(message, 'Renglón 2: la fecha de vencimiento ya pasó. Revisala: no se puede recibir mercadería vencida.');
      assert.equal(errorRow(message), 2);
      assert.equal(message.includes('<b>'), false);
      return true;
    });
  } finally { globalThis.fetch = original; }
  assert.match(errorMessage(new ApiError(400, 'EXPIRY_REQUIRED')), /Falta la fecha de vencimiento/);
  assert.match(errorMessage(new ApiError(400, 'COST_NOT_ALLOWED')), /administración/);
  assert.match(errorMessage(new ApiError(409, 'COST_ALREADY_SET')), /ya tiene costo/);
  assert.equal(errorRow('No se pudo confirmar.'), null);
});
