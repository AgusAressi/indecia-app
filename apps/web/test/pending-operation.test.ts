import test, { afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { ApiError } from '../src/api.ts';
import { bodyAllowed, classifyPending, clearAllPending, clearOtherUsersPending, clearPending, pendingFor, pendingSummary, readPending, replayPending, resumesOnMount, retryKeyAfter, routeAllowed, savePending, sendTracked } from '../src/pendingOperation.ts';

/** sessionStorage falso en memoria (node no lo trae). */
class FakeStorage {
  data = new Map<string, string>();
  get length() { return this.data.size; }
  clear() { this.data.clear(); }
  getItem(key: string) { return this.data.get(key) ?? null; }
  key(index: number) { return [...this.data.keys()][index] ?? null; }
  removeItem(key: string) { this.data.delete(key); }
  setItem(key: string, value: string) { this.data.set(key, String(value)); }
}
/** sessionStorage que falla siempre (modo privado, cuota llena, bloqueado por la política del navegador). */
class BrokenStorage extends FakeStorage {
  override getItem(): string | null { throw new Error('denied'); }
  override setItem(): void { throw new Error('quota'); }
  override removeItem(): void { throw new Error('denied'); }
}

const globals = globalThis as unknown as { sessionStorage?: Storage; fetch: typeof fetch };
const originalFetch = globals.fetch;
let store: FakeStorage;
beforeEach(() => { store = new FakeStorage(); globals.sessionStorage = store as unknown as Storage; });
afterEach(() => { delete globals.sessionStorage; globals.fetch = originalFetch; });

const KEY = '0f8f3b8e-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const saleBody = () => ({
  businessDate: '2026-11-09', saleDiscountPercent: '0', customerId: '12',
  lines: [{ skuId: '345', quantity: '0.250', manualDiscountPercent: '0' }, { skuId: '346', quantity: '2', manualDiscountPercent: '5.5' }],
  payments: [{ method: 'CASH', accountId: '3', tendered: '5000.00' }, { method: 'CREDIT', accountId: '7', amount: '1200.50', installments: 3 }],
  quoteHash: 'a3f1c09e7b5d2e48a3f1c09e7b5d2e48a3f1c09e7b5d2e48a3f1c09e7b5d2e48', shiftId: '41', idempotencyKey: KEY,
});

test('retryKeyAfter conserva ante 0, 401, 5xx y errores desconocidos; descarta ante 4xx definitivos', () => {
  assert.equal(retryKeyAfter(new ApiError(0)), true);
  assert.equal(retryKeyAfter(new ApiError(401)), true);
  assert.equal(retryKeyAfter(new ApiError(500)), true);
  assert.equal(retryKeyAfter(new ApiError(503)), true);
  assert.equal(retryKeyAfter(new ApiError(409, 'QUOTE_CHANGED')), false);
  assert.equal(retryKeyAfter(new ApiError(422)), false);
  assert.equal(retryKeyAfter(new ApiError(400)), false);
  assert.equal(retryKeyAfter(new ApiError(403)), false);
  assert.equal(retryKeyAfter(new TypeError('fallo de red')), true);
  assert.equal(retryKeyAfter(undefined), true);
});

test('mismo usuario y cuerpo solo con ids, importes y fechas: se guarda completo y se puede reintentar', () => {
  assert.equal(savePending({ operation: 'sale', method: 'POST', path: '/sales', body: saleBody(), userId: '5' }, new Date('2026-11-09T13:00:00Z')), true);
  const stored = JSON.parse(store.getItem('indecia.pending.sale')!);
  assert.deepEqual(stored, { operation: 'sale', method: 'POST', path: '/sales', body: saleBody(), key: KEY, userId: '5', at: '2026-11-09T13:00:00.000Z', replayable: true });
  const lookup = pendingFor('sale', '5');
  assert.equal(lookup?.kind, 'retry');
  assert.deepEqual(lookup?.kind === 'retry' && lookup.pending.body, saleBody());
  assert.notEqual(store.getItem('indecia.pending.sale'), null, 'el reintento del mismo usuario sigue guardado');
});

test('otro usuario: avisa sin datos del pendiente y lo borra del almacenamiento', () => {
  savePending({ operation: 'payment', method: 'POST', path: '/payments', body: { shiftId: '41', idempotencyKey: KEY, components: [{ method: 'CASH', accountId: '3', amount: '100.00' }], allocations: [{ collectibleId: '9', amount: '100.00' }] }, userId: '5' });
  assert.deepEqual(pendingFor('payment', '6'), { kind: 'otherUser' });
  assert.equal(store.getItem('indecia.pending.payment'), null);
  assert.equal(pendingFor('payment', '5'), null, 'ya no lo ve ni el usuario original');
});

test('privacidad: con motivos, referencias o texto libre se guarda sin cuerpo y queda solo para revisar', () => {
  const cases: Record<string, unknown>[] = [
    { ...saleBody(), discountReason: 'cliente frecuente' },
    { ...saleBody(), businessDateReason: 'corte de luz' },
    { ...saleBody(), payments: [{ method: 'TRANSFER', accountId: '3', amount: '10.00', reference: 'op123' }] },
    { reason: 'cargada dos veces', idempotencyKey: KEY },
    { accountId: '3', openingCash: '100.00', expectedOpeningCash: '90.00', openingDifferenceReason: 'faltante', idempotencyKey: KEY },
    { customerId: '12', note: 'x', idempotencyKey: KEY },
    { customerId: 'Juan Pérez', idempotencyKey: KEY },
    { customerId: '12', email: 'a@b.c', idempotencyKey: KEY },
  ];
  for (const body of cases) {
    for (const [operation, path] of [['sale', '/sales'], ['payment', '/payments'], ['cash', '/cash/shifts'], ['cancel', '/sales/77/cancel']] as const) assert.equal(bodyAllowed(operation, path, body), false, JSON.stringify(body));
    assert.equal(savePending({ operation: 'cancel', method: 'POST', path: '/sales/77/cancel', body, userId: '5' }), true);
    const raw = store.getItem('indecia.pending.cancel')!;
    const stored = JSON.parse(raw);
    assert.equal(stored.replayable, false);
    assert.equal('body' in stored, false);
    assert.equal(stored.key, KEY);
    for (const secret of ['cliente frecuente', 'corte de luz', 'op123', 'cargada dos veces', 'faltante', 'Juan', 'a@b.c']) assert.equal(raw.includes(secret), false, secret);
    const lookup = pendingFor('cancel', '5');
    assert.equal(lookup?.kind, 'check');
  }
});

test('un registro alterado a mano con texto libre tampoco se reintenta', () => {
  store.setItem('indecia.pending.cash', JSON.stringify({ operation: 'cash', method: 'POST', path: '/cash/transfers', body: { reason: 'algo', idempotencyKey: KEY }, key: KEY, userId: '5', at: '2026-11-09T13:00:00.000Z', replayable: true }));
  assert.equal(pendingFor('cash', '5')?.kind, 'check');
  store.setItem('indecia.pending.cash', '{no es json');
  assert.equal(pendingFor('cash', '5'), null);
  assert.equal(store.getItem('indecia.pending.cash'), null, 'el registro ilegible se descarta');
});

test('sin clave de idempotencia válida no se guarda nada', () => {
  assert.equal(savePending({ operation: 'sale', method: 'POST', path: '/sales', body: { shiftId: '1' }, userId: '5' }), false);
  assert.equal(savePending({ operation: 'sale', method: 'POST', path: '/sales', body: { idempotencyKey: KEY }, userId: '' }), false);
  assert.equal(store.length, 0);
});

test('clearPending borra solo la operación indicada', () => {
  savePending({ operation: 'sale', method: 'POST', path: '/sales', body: saleBody(), userId: '5' });
  savePending({ operation: 'cash', method: 'POST', path: '/cash/shifts/9/closing', body: { idempotencyKey: KEY }, userId: '5' });
  clearPending('sale');
  assert.equal(readPending('sale'), null);
  assert.equal(pendingFor('cash', '5')?.kind, 'retry');
  assert.equal(pendingFor('payment', '5'), null);
});

test('sessionStorage que tira excepción o no existe: no rompe y no hay pendiente', () => {
  globals.sessionStorage = new BrokenStorage() as unknown as Storage;
  assert.equal(savePending({ operation: 'sale', method: 'POST', path: '/sales', body: saleBody(), userId: '5' }), false);
  assert.equal(pendingFor('sale', '5'), null);
  assert.doesNotThrow(() => clearPending('sale'));
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, get() { throw new Error('SecurityError'); } });
  assert.equal(savePending({ operation: 'sale', method: 'POST', path: '/sales', body: saleBody(), userId: '5' }), false);
  assert.equal(pendingFor('sale', '5'), null);
  assert.doesNotThrow(() => clearPending('sale'));
  delete globals.sessionStorage;
  assert.equal(pendingFor('sale', '5'), null);
});

test('classifyPending no modifica el almacenamiento (la pantalla borra el de otro usuario en un efecto)', () => {
  savePending({ operation: 'sale', method: 'POST', path: '/sales', body: saleBody(), userId: '5' });
  assert.deepEqual(classifyPending(readPending('sale'), '6'), { kind: 'otherUser' });
  assert.notEqual(store.getItem('indecia.pending.sale'), null);
});

function respond(status: number, body: unknown = {}) {
  const calls: { url: string; init: RequestInit }[] = [];
  globals.fetch = (async (url: string, init: RequestInit) => { calls.push({ url, init }); return new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }); }) as typeof fetch;
  return calls;
}
// D-96: recepción de mercadería de la vendedora (sin costo), con remito y lote acotados. Datos ficticios.
const receiptBody = (): Record<string, unknown> => ({
  supplierId: '5', reference: 'R-0001-00012345', receivedOn: '2026-11-16', idempotencyKey: KEY,
  lines: [{ skuId: '11', quantity: '12', lotCode: 'L-2311/A', expiresOn: '2026-11-30' }, { skuId: '13', quantity: '1.250', expiresOn: '2027-03-01' }],
});
const tracked = (csrfToken = 'csrf-a') => ({ method: 'POST' as const, path: '/sales', body: saleBody(), csrfToken, userId: '5' });

test('sendTracked guarda ante 503 y 401, y borra ante una respuesta definitiva', async () => {
  respond(503);
  await assert.rejects(sendTracked('sale', tracked()), (error: unknown) => error instanceof ApiError && error.status === 503);
  assert.equal(pendingFor('sale', '5')?.kind, 'retry');
  respond(401);
  await assert.rejects(sendTracked('sale', tracked()));
  assert.equal(pendingFor('sale', '5')?.kind, 'retry');
  respond(409, { code: 'QUOTE_CHANGED' });
  await assert.rejects(sendTracked('sale', tracked()));
  assert.equal(readPending('sale'), null);
  respond(503);
  await assert.rejects(sendTracked('sale', tracked()));
  respond(201, { sale: { id: '1', number: '0001-00000010' } });
  assert.deepEqual(await sendTracked('sale', tracked()), { sale: { id: '1', number: '0001-00000010' } });
  assert.equal(readPending('sale'), null);
});

test('replayPending reenvía el mismo cuerpo y la misma clave con el csrfToken de la sesión actual', async () => {
  savePending({ operation: 'sale', method: 'POST', path: '/sales', body: saleBody(), userId: '5' });
  const lookup = pendingFor('sale', '5');
  assert.equal(lookup?.kind, 'retry');
  if (lookup?.kind !== 'retry') return;
  const calls = respond(503);
  await assert.rejects(replayPending(lookup.pending, 'csrf-nuevo', '5'));
  assert.equal(pendingFor('sale', '5')?.kind, 'retry', 'sigue pendiente');
  assert.equal(calls[0]!.url, '/api/sales');
  assert.equal(calls[0]!.init.method, 'POST');
  assert.equal((calls[0]!.init.headers as Record<string, string>)['x-csrf-token'], 'csrf-nuevo');
  assert.deepEqual(JSON.parse(String(calls[0]!.init.body)), saleBody());
  respond(422);
  await assert.rejects(replayPending(lookup.pending, 'csrf-nuevo', '5'));
  assert.equal(readPending('sale'), null, 'un 4xx definitivo lo borra');
});

test('replayPending nunca reenvía un pendiente sin cuerpo', async () => {
  savePending({ operation: 'cancel', method: 'POST', path: '/sales/77/cancel', body: { reason: 'duplicada', idempotencyKey: KEY }, userId: '5' });
  const lookup = pendingFor('cancel', '5');
  assert.equal(lookup?.kind, 'check');
  if (lookup?.kind !== 'check') return;
  const calls = respond(200);
  await assert.rejects(replayPending(lookup.pending, 'csrf', '5'), (error: unknown) => error instanceof ApiError && error.status === 400);
  assert.equal(calls.length, 0);
});

const storedRecord = (operation: string, extra: Record<string, unknown>) => JSON.stringify({ operation, method: 'POST', key: KEY, userId: '5', at: '2026-11-09T13:00:00.000Z', replayable: true, body: { idempotencyKey: KEY }, ...extra });

test('S-01: método y ruta permitidos por tipo', () => {
  assert.equal(routeAllowed('sale', 'POST', '/sales'), true);
  assert.equal(routeAllowed('payment', 'POST', '/payments'), true);
  for (const path of ['/cash/shifts/opening-count', '/cash/shifts', '/cash/shifts/41/closing', '/cash/shifts/41/closing/cancel', '/cash/shifts/41/close', '/cash/transfers']) assert.equal(routeAllowed('cash', 'POST', path), true, path);
  assert.equal(routeAllowed('cancel', 'POST', '/sales/77/cancel'), true);
  assert.equal(routeAllowed('sale', 'DELETE', '/sales'), false);
  assert.equal(routeAllowed('sale', 'POST', '/payments'), false);
  assert.equal(routeAllowed('sale', 'POST', '/sales/77/cancel'), false);
  assert.equal(routeAllowed('cash', 'POST', '/cash/shifts/0/close'), false);
  assert.equal(routeAllowed('cash', 'POST', '/cash/shifts/41/close?x=1'), false);
  assert.equal(routeAllowed('cash', 'POST', '/users/5/password'), false);
  assert.equal(routeAllowed('cancel', 'POST', '/sales/abc/cancel'), false);
  assert.equal(savePending({ operation: 'sale', method: 'POST', path: '/users', body: { idempotencyKey: KEY }, userId: '5' }), false);
  assert.equal(store.length, 0);
});

test('S-01: un registro escrito a mano con ruta o método ajenos al tipo se descarta y no llama a fetch', async () => {
  const calls = respond(200);
  const forged = [['sale', { path: '/users/5/password' }], ['sale', { path: '/sales', method: 'DELETE' }], ['payment', { path: '/sales' }], ['cash', { path: '/accounts' }], ['cancel', { path: '/sales/77/cancel/../../users' }]] as const;
  for (const [operation, extra] of forged) {
    store.setItem('indecia.pending.' + operation, storedRecord(operation, extra));
    assert.equal(pendingFor(operation, '5'), null, JSON.stringify(extra));
    assert.equal(store.getItem('indecia.pending.' + operation), null, 'se descarta');
  }
  // Aunque llegue a replayPending (por ejemplo, un objeto armado en memoria), tampoco se manda.
  await assert.rejects(replayPending({ operation: 'sale', method: 'POST', path: '/users/5/password', body: { idempotencyKey: KEY }, key: KEY, userId: '5', at: '', replayable: true }, 'csrf', '5'));
  assert.equal(calls.length, 0);
});

test('S-01: una anulación nunca se reintenta desde lo guardado', () => {
  store.setItem('indecia.pending.cancel', storedRecord('cancel', { path: '/sales/77/cancel' }));
  assert.equal(pendingFor('cancel', '5')?.kind, 'check');
});

test('S-02: solo claves permitidas por tipo y ruta; ids numéricos', () => {
  assert.equal(bodyAllowed('sale', '/sales', saleBody()), true);
  assert.equal(bodyAllowed('payment', '/payments', { customerId: '12', shiftId: '41', idempotencyKey: KEY, components: [{ method: 'CASH', accountId: '3', amount: '100.00', tendered: '200' }], allocations: [{ collectibleId: '9', amount: '100.00' }] }), true);
  assert.equal(bodyAllowed('cash', '/cash/shifts/opening-count', { accountId: '3', openingCash: '100.00', idempotencyKey: KEY }), true);
  assert.equal(bodyAllowed('cash', '/cash/shifts', { accountId: '3', openingCash: '100.00', expectedOpeningCash: '100.00', idempotencyKey: KEY }), true);
  assert.equal(bodyAllowed('cash', '/cash/shifts/41/closing', { idempotencyKey: KEY }), true);
  assert.equal(bodyAllowed('cash', '/cash/shifts/41/close', { countedCash: '100.00', retainedCash: '50.00', transferToAccountId: '4', idempotencyKey: KEY }), true);
  // Claves fuera de la lista, aunque su valor parezca inofensivo.
  assert.equal(bodyAllowed('sale', '/sales', { ...saleBody(), extra: '1' }), false);
  assert.equal(bodyAllowed('sale', '/sales', { ...saleBody(), lines: [{ skuId: '1', quantity: '1', label: 'x' }] }), false);
  assert.equal(bodyAllowed('cash', '/cash/shifts/41/closing', { idempotencyKey: KEY, accountId: '3' }), false, 'clave de otra ruta de caja');
  assert.equal(bodyAllowed('cash', '/cash/transfers', { fromAccountId: '3', toAccountId: '4', amount: '1.00', idempotencyKey: KEY }), false);
  assert.equal(bodyAllowed('payment', '/payments', saleBody()), false, 'cuerpo de venta en un cobro');
  // Ids no numéricos, con cero inicial o como número.
  assert.equal(bodyAllowed('sale', '/sales', { ...saleBody(), customerId: 'abc' }), false);
  assert.equal(bodyAllowed('sale', '/sales', { ...saleBody(), shiftId: '041' }), false);
  assert.equal(bodyAllowed('sale', '/sales', { ...saleBody(), shiftId: 41 }), false);
  savePending({ operation: 'sale', method: 'POST', path: '/sales', body: { ...saleBody(), extra: '1' }, userId: '5' });
  const raw = JSON.parse(store.getItem('indecia.pending.sale')!);
  assert.equal(raw.replayable, false); assert.equal('body' in raw, false);
  assert.equal(pendingFor('sale', '5')?.kind, 'check');
  // Un registro marcado reintentable a mano con una clave no permitida queda solo para revisar.
  store.setItem('indecia.pending.sale', storedRecord('sale', { path: '/sales', body: { ...saleBody(), extra: '1' } }));
  assert.equal(pendingFor('sale', '5')?.kind, 'check');
});

test('S-04: replayPending aborta sin fetch si la sesión es de otro usuario, y vuelve a guardar con el id de la sesión', async () => {
  savePending({ operation: 'sale', method: 'POST', path: '/sales', body: saleBody(), userId: '5' });
  const lookup = pendingFor('sale', '5');
  if (lookup?.kind !== 'retry') return assert.fail('debería ser retry');
  let calls = respond(201);
  await assert.rejects(replayPending(lookup.pending, 'csrf', '6'), (error: unknown) => error instanceof ApiError && error.status === 400);
  assert.equal(calls.length, 0);
  assert.equal(readPending('sale'), null);
  savePending({ operation: 'sale', method: 'POST', path: '/sales', body: saleBody(), userId: '5' });
  calls = respond(503);
  await assert.rejects(replayPending(lookup.pending, 'csrf', '5'));
  assert.equal(calls.length, 1);
  assert.equal(readPending('sale')?.userId, '5');
});

test('S-03: clearAllPending borra los cinco tipos', () => {
  savePending({ operation: 'sale', method: 'POST', path: '/sales', body: saleBody(), userId: '5' });
  savePending({ operation: 'payment', method: 'POST', path: '/payments', body: { shiftId: '1', idempotencyKey: KEY, components: [], allocations: [] }, userId: '5' });
  savePending({ operation: 'cancel', method: 'POST', path: '/sales/77/cancel', body: { reason: 'x', idempotencyKey: KEY }, userId: '5' });
  savePending({ operation: 'cash', method: 'POST', path: '/cash/shifts/41/closing', body: { idempotencyKey: KEY }, userId: '5' });
  savePending({ operation: 'receipt', method: 'POST', path: '/procurement/receipts', body: receiptBody(), userId: '5' });
  assert.equal(store.length, 5);
  clearAllPending();
  assert.equal(store.length, 0);
});

test('Ventas abre la nueva venta solo con un pendiente propio; con uno de otro usuario se queda en el listado', () => {
  savePending({ operation: 'sale', method: 'POST', path: '/sales', body: saleBody(), userId: '5' });
  assert.equal(resumesOnMount(classifyPending(readPending('sale'), '5')), true);
  assert.equal(resumesOnMount(classifyPending(readPending('sale'), '6')), false);
  savePending({ operation: 'sale', method: 'POST', path: '/sales', body: { ...saleBody(), discountReason: 'x' }, userId: '5' });
  assert.equal(resumesOnMount(classifyPending(readPending('sale'), '5')), true, 'check también abre');
  clearPending('sale');
  assert.equal(resumesOnMount(classifyPending(readPending('sale'), '5')), false);
});

test('S-06: el resumen de lo que se reintenta sale del cuerpo guardado, con hora de Córdoba', () => {
  const at = '2026-11-09T13:05:00.000Z'; // 10:05 en Córdoba
  assert.equal(pendingSummary({ operation: 'sale', path: '/sales', at, body: { ...saleBody(), payments: [{ method: 'CASH', accountId: '3', amount: '500', tendered: '1000.00' }, { method: 'CREDIT', accountId: '7', amount: '1200.50', installments: 3 }] } }), 'Venta · pagos cargados $ 1.700,50 · 2 productos · 09/11 10:05');
  assert.equal(pendingSummary({ operation: 'sale', path: '/sales', at, body: saleBody() }), 'Venta · pagos cargados: los completa el sistema · 2 productos · 09/11 10:05', 'efectivo sin importe: lo calcula el sistema');
  assert.equal(pendingSummary({ operation: 'sale', path: '/sales', at, body: { ...saleBody(), lines: [{ skuId: '1', quantity: '1' }], payments: [] } }), 'Venta · sin pagos cargados · 1 producto · 09/11 10:05');
  assert.equal(pendingSummary({ operation: 'payment', path: '/payments', at, body: { shiftId: '41', idempotencyKey: KEY, components: [{ method: 'CASH', accountId: '3', tendered: '1000' }], allocations: [{ collectibleId: '9', amount: '100.10' }, { collectibleId: '10', amount: '1234.9' }] } }), 'Cobro · importe $ 1.335,00 · 2 comprobantes · 09/11 10:05');
  assert.equal(pendingSummary({ operation: 'cash', path: '/cash/shifts/opening-count', at, body: { accountId: '3', openingCash: '15000.00', idempotencyKey: KEY } }), 'Conteo de apertura · contado $ 15.000,00 · 09/11 10:05');
  assert.equal(pendingSummary({ operation: 'cash', path: '/cash/shifts', at, body: { accountId: '3', openingCash: '15000.00', expectedOpeningCash: '15000.00', idempotencyKey: KEY } }), 'Apertura de turno · contado $ 15.000,00 · 09/11 10:05');
  assert.equal(pendingSummary({ operation: 'cash', path: '/cash/shifts/41/closing', at, body: { idempotencyKey: KEY } }), 'Empezar cierre · 09/11 10:05');
  assert.equal(pendingSummary({ operation: 'cash', path: '/cash/shifts/41/closing/cancel', at, body: { idempotencyKey: KEY } }), 'Cancelar cierre · 09/11 10:05');
  assert.equal(pendingSummary({ operation: 'cash', path: '/cash/shifts/41/close', at, body: { countedCash: '82000.5', retainedCash: '20000.00', idempotencyKey: KEY } }), 'Confirmar cierre · contado $ 82.000,50 · 09/11 10:05');
  assert.equal(pendingSummary({ operation: 'cash', path: '/cash/shifts/41/close', at, body: { countedCash: '82000.50', retainedCash: '20000.00', transferToAccountId: '4', idempotencyKey: KEY } }), 'Confirmar cierre · contado $ 82.000,50 · con retiro a otra cuenta · 09/11 10:05');
  // Sin cuerpo: solo la operación y la hora.
  assert.equal(pendingSummary({ operation: 'sale', path: '/sales', at }), 'Venta · 09/11 10:05');
  assert.equal(pendingSummary({ operation: 'payment', path: '/payments', at }), 'Cobro · 09/11 10:05');
  assert.equal(pendingSummary({ operation: 'cancel', path: '/sales/77/cancel', at }), 'Anulación de venta · 09/11 10:05');
  assert.equal(pendingSummary({ operation: 'cash', path: '/cash/transfers', at }), 'Transferencia entre cuentas · 09/11 10:05');
  assert.equal(pendingSummary({ operation: 'cash', path: '/cash/shifts/41/close', at: '2026-11-10T02:59:00.000Z' }), 'Confirmar cierre · 09/11 23:59', 'cruce de día en UTC');
});

// Decisión de Agus: el aviso de un pendiente que no se puede reintentar muestra operación, importe (si se puede leer) y hora.
test('Pendiente sin cuerpo: se guarda solo el importe cargado y el resumen muestra operación, importe y hora', () => {
  const at = new Date('2026-11-09T13:05:00.000Z');
  // Venta con motivo de descuento: no se guarda el cuerpo, sí la suma de los pagos cargados.
  savePending({ operation: 'sale', method: 'POST', path: '/sales', body: { ...saleBody(), discountReason: 'Cliente frecuente', payments: [{ method: 'CASH', accountId: '3', amount: '1500' }, { method: 'DEBIT', accountId: '7', amount: '250.5' }] }, userId: '5' }, at);
  const sale = readPending('sale')!;
  assert.equal(sale.body, undefined); assert.equal(sale.amount, '1750.50');
  assert.ok(!JSON.stringify(sale).includes('Cliente frecuente'), 'El motivo no se guarda');
  assert.equal(pendingSummary(sale), 'Venta · pagos cargados $ 1.750,50 · 09/11 10:05');
  // Cobro con referencia: importe de las aplicaciones.
  savePending({ operation: 'payment', method: 'POST', path: '/payments', body: { shiftId: '41', idempotencyKey: KEY, components: [{ method: 'TRANSFER', accountId: '3', amount: '300', reference: 'Op 123 de Juan' }], allocations: [{ collectibleId: '9', amount: '300' }] }, userId: '5' }, at);
  const payment = readPending('payment')!;
  assert.equal(payment.amount, '300.00'); assert.ok(!JSON.stringify(payment).includes('Juan'));
  assert.equal(pendingSummary(payment), 'Cobro · importe $ 300,00 · 09/11 10:05');
  // Transferencia (siempre con motivo): importe transferido.
  savePending({ operation: 'cash', method: 'POST', path: '/cash/transfers', body: { fromAccountId: '3', toAccountId: '4', amount: '5000', reason: 'Retiro a caja mayor', idempotencyKey: KEY }, userId: '5' }, at);
  assert.equal(pendingSummary(readPending('cash')!), 'Transferencia entre cuentas · importe $ 5.000,00 · 09/11 10:05');
  // Apertura con motivo de diferencia: contado.
  savePending({ operation: 'cash', method: 'POST', path: '/cash/shifts', body: { accountId: '3', openingCash: '9900', expectedOpeningCash: '10000', openingDifferenceReason: 'Faltan $100', idempotencyKey: KEY }, userId: '5' }, at);
  assert.equal(pendingSummary(readPending('cash')!), 'Apertura de turno · contado $ 9.900,00 · 09/11 10:05');
  // Anulación: no hay importe en lo cargado → solo operación y hora.
  savePending({ operation: 'cancel', method: 'POST', path: '/sales/77/cancel', body: { reason: 'Error de carga', idempotencyKey: KEY }, userId: '5' }, at);
  const cancel = readPending('cancel')!;
  assert.equal(cancel.amount, undefined); assert.equal(pendingSummary(cancel), 'Anulación de venta · 09/11 10:05');
  // Venta con efectivo sin importe y motivo: el importe no se puede leer → solo operación y hora.
  savePending({ operation: 'sale', method: 'POST', path: '/sales', body: { ...saleBody(), discountReason: 'x' }, userId: '5' }, at);
  assert.equal(pendingSummary(readPending('sale')!), 'Venta · 09/11 10:05');
  clearAllPending();
});

test('El resumen no confía en un cuerpo ni en un importe que no pasan la validación', () => {
  const at = '2026-11-09T13:05:00.000Z';
  // Cuerpo con una clave fuera de la lista (escrito a mano): se ignora y queda solo operación y hora.
  assert.equal(pendingSummary({ operation: 'payment', path: '/payments', at, body: { allocations: [{ collectibleId: '9', amount: '999999' }], customerName: 'Juan' } }), 'Cobro · 09/11 10:05');
  // Importe que no es un decimal de 2 posiciones: no se muestra.
  assert.equal(pendingSummary({ operation: 'sale', path: '/sales', at, amount: 'Juan Pérez' }), 'Venta · 09/11 10:05');
  // Y un registro guardado con un importe de texto se descarta al leer.
  globalThis.sessionStorage.setItem('indecia.pending.sale', JSON.stringify({ operation: 'sale', method: 'POST', path: '/sales', key: KEY, userId: '5', at, replayable: false, amount: 'Juan Pérez' }));
  assert.equal(readPending('sale'), null);
});

test('F1.6: una venta con sendTicketEmail sigue siendo reintentable', () => {
  assert.equal(bodyAllowed('sale', '/sales', { ...saleBody(), sendTicketEmail: true }), true);
  assert.equal(bodyAllowed('sale', '/sales', { ...saleBody(), sendTicketEmail: 'true' }), false, 'solo booleano');
  savePending({ operation: 'sale', method: 'POST', path: '/sales', body: { ...saleBody(), sendTicketEmail: true }, userId: '5' });
  const lookup = pendingFor('sale', '5');
  assert.equal(lookup?.kind, 'retry');
  assert.equal(lookup?.kind === 'retry' && lookup.pending.body?.sendTicketEmail, true);
});

test('D-96: la recepción solo se guarda para POST /procurement/receipts', () => {
  assert.equal(routeAllowed('receipt', 'POST', '/procurement/receipts'), true);
  assert.equal(routeAllowed('receipt', 'PATCH', '/procurement/receipts'), false);
  assert.equal(routeAllowed('receipt', 'POST', '/procurement/receipts/7/cancel'), false);
  assert.equal(routeAllowed('receipt', 'POST', '/procurement/receipts/7/lines/2/cost'), false);
  assert.equal(routeAllowed('receipt', 'POST', '/procurement/receipts?x=1'), false);
  assert.equal(routeAllowed('receipt', 'POST', '/sales'), false);
  assert.equal(routeAllowed('sale', 'POST', '/procurement/receipts'), false);
  assert.equal(savePending({ operation: 'receipt', method: 'POST', path: '/procurement/receipts/7/cancel', body: receiptBody(), userId: '5' }), false);
  assert.equal(store.length, 0);
});

test('D-96 / S-02: con remito y lote acotados se guarda el cuerpo y se puede reintentar', () => {
  assert.equal(bodyAllowed('receipt', '/procurement/receipts', receiptBody()), true);
  // Sin remito, y con costo (solo lo manda administración).
  const noReference = { ...receiptBody(), reference: undefined, noReference: true, lines: [{ skuId: '11', quantity: '3', unitCost: '1450.5' }] };
  delete noReference.reference;
  assert.equal(bodyAllowed('receipt', '/procurement/receipts', noReference), true);
  assert.equal(savePending({ operation: 'receipt', method: 'POST', path: '/procurement/receipts', body: receiptBody(), userId: '5' }), true);
  const lookup = pendingFor('receipt', '5');
  assert.equal(lookup?.kind, 'retry');
  if (lookup?.kind === 'retry') assert.deepEqual(lookup.pending.body, receiptBody());
});

test('D-96 / S-02: con motivo, texto raro en el lote o el remito, o una clave de más, se guarda sin cuerpo (solo el aviso)', () => {
  const variants: Record<string, unknown>[] = [
    { ...receiptBody(), receivedOn: '2026-11-15', reason: 'Llegó ayer a la tarde' },
    { ...receiptBody(), lines: [{ skuId: '11', quantity: '12', lotCode: '<script>alert(1)</script>' }] },
    { ...receiptBody(), reference: 'R-1 "Juan Pérez"' },
    { ...receiptBody(), reference: 'R'.repeat(61) },
    { ...receiptBody(), purchaseDocumentId: '9' },
    { ...receiptBody(), lines: [{ skuId: '11', quantity: '12', note: 'faltó un bulto' }] },
    { ...receiptBody(), lines: [{ skuId: '11', quantity: '-1' }] },
    { ...receiptBody(), lines: Array.from({ length: 101 }, () => ({ skuId: '11', quantity: '1' })) },
  ];
  for (const body of variants) {
    assert.equal(bodyAllowed('receipt', '/procurement/receipts', body), false, JSON.stringify(body).slice(0, 80));
    store.clear();
    assert.equal(savePending({ operation: 'receipt', method: 'POST', path: '/procurement/receipts', body, userId: '5' }), true);
    const raw = store.getItem('indecia.pending.receipt')!;
    assert.equal(JSON.parse(raw).body, undefined);
    assert.equal(raw.includes('script'), false);
    assert.equal(raw.includes('Llegó'), false);
    assert.equal(pendingFor('receipt', '5')?.kind, 'check');
  }
  // La clave del cuerpo es la de otra ruta: nunca se toma como recepción.
  assert.equal(bodyAllowed('receipt', '/sales', receiptBody()), false);
});

test('D-96 / S-04: el pendiente de recepción queda atado al usuario que lo dejó', async () => {
  savePending({ operation: 'receipt', method: 'POST', path: '/procurement/receipts', body: receiptBody(), userId: '5' });
  const own = readPending('receipt')!;
  assert.equal(own.userId, '5');
  const calls = respond(201, { receipt: { id: '1', lines: [] } });
  await assert.rejects(replayPending(own, 'csrf', '6'), (error: unknown) => error instanceof ApiError && error.status === 400);
  assert.equal(calls.length, 0, 'con otra sesión no se manda');
  assert.equal(readPending('receipt'), null);
  savePending({ operation: 'receipt', method: 'POST', path: '/procurement/receipts', body: receiptBody(), userId: '5' });
  assert.deepEqual(pendingFor('receipt', '6'), { kind: 'otherUser' });
  assert.equal(readPending('receipt'), null, 'el de otro usuario se borra');
});

test('D-96: sendTracked guarda la recepción ante 401 y la borra al confirmarse; el reintento usa la misma clave', async () => {
  respond(401);
  await assert.rejects(sendTracked('receipt', { method: 'POST', path: '/procurement/receipts', body: receiptBody(), csrfToken: 'csrf-a', userId: '5' }));
  const lookup = pendingFor('receipt', '5');
  assert.equal(lookup?.kind, 'retry');
  if (lookup?.kind !== 'retry') return;
  const calls = respond(201, { receipt: { id: '9', lines: [] } });
  await replayPending(lookup.pending, 'csrf-b', '5');
  assert.equal(JSON.parse(String(calls[0]!.init.body)).idempotencyKey, KEY);
  assert.equal(calls[0]!.url, '/api/procurement/receipts');
  assert.equal(readPending('receipt'), null);
  respond(403, { code: 'RECEIPT_DATE_NOT_ALLOWED' });
  await assert.rejects(sendTracked('receipt', { method: 'POST', path: '/procurement/receipts', body: receiptBody(), csrfToken: 'csrf-b', userId: '5' }));
  assert.equal(readPending('receipt'), null, 'una respuesta definitiva no deja pendiente');
});

test('D-96 y D-101: el aviso dice "Recepción de mercadería", cuántos productos, la fecha de recepción y la hora; nunca el costo', () => {
  const body = { ...receiptBody(), lines: [{ skuId: '11', quantity: '3', unitCost: '1450.5' }, { skuId: '12', quantity: '1' }] };
  const text = pendingSummary({ operation: 'receipt', path: '/procurement/receipts', body, at: '2026-11-16T13:05:00.000Z' });
  assert.equal(text, 'Recepción de mercadería · 2 productos · recibida el 16/11/2026 · 16/11 10:05');
  assert.equal(text.includes('1450'), false);
  const withoutBody = pendingSummary({ operation: 'receipt', path: '/procurement/receipts', at: '2026-11-16T13:05:00.000Z' });
  assert.equal(withoutBody, 'Recepción de mercadería · 16/11 10:05');
});

test('D-100: al iniciar sesión otra persona, el reintento de recepción ajeno se borra del sessionStorage (con costo incluido)', () => {
  savePending({ operation: 'receipt', method: 'POST', path: '/procurement/receipts', body: { ...receiptBody(), lines: [{ skuId: '7', quantity: '2', unitCost: '850.5', expiresOn: '2026-12-01' }] }, userId: '5' });
  assert.ok(store.getItem('indecia.pending.receipt')?.includes('850.5'), 'precondición: quedó guardado con el costo');
  savePending({ operation: 'sale', method: 'POST', path: '/sales', body: saleBody(), userId: '5' });
  clearOtherUsersPending('6');
  assert.equal(store.getItem('indecia.pending.receipt'), null, 'se borra, no solo se oculta');
  assert.equal([...store.data.values()].some(value => value.includes('850.5')), false, 'el costo no queda en ningún lado');
  assert.notEqual(store.getItem('indecia.pending.sale'), null, 'los otros tipos no cambian');
  // El mismo usuario lo conserva para reintentar.
  savePending({ operation: 'receipt', method: 'POST', path: '/procurement/receipts', body: receiptBody(), userId: '5' });
  clearOtherUsersPending('5');
  assert.notEqual(store.getItem('indecia.pending.receipt'), null);
});

test('D-101: el aviso de la recepción muestra la fecha de recepción, con o sin cuerpo guardado, y nunca el costo', () => {
  savePending({ operation: 'receipt', method: 'POST', path: '/procurement/receipts', body: { ...receiptBody(), receivedOn: '2026-11-15', lines: [{ skuId: '7', quantity: '2', unitCost: '850.5', expiresOn: '2026-12-01' }] }, userId: '5' });
  const replayable = readPending('receipt')!;
  assert.match(pendingSummary(replayable), /recibida el 15\/11\/2026/);
  assert.equal(pendingSummary(replayable).includes('850'), false);
  // Con motivo (fecha anterior) no se guarda el cuerpo, pero la fecha sí.
  savePending({ operation: 'receipt', method: 'POST', path: '/procurement/receipts', body: { ...receiptBody(), receivedOn: '2026-11-15', reason: 'Llegó ayer' }, userId: '5' });
  const check = readPending('receipt')!;
  assert.equal(check.body, undefined); assert.equal(check.receivedOn, '2026-11-15');
  assert.match(pendingSummary(check), /recibida el 15\/11\/2026/);
  // Una fecha escrita a mano con otro formato descarta el registro.
  store.setItem('indecia.pending.receipt', JSON.stringify({ ...check, receivedOn: '<b>hoy</b>' }));
  assert.equal(readPending('receipt'), null);
});
