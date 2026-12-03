// F1.2 · Turno compartido de la caja menor (RF-CAJ-04/05, M-14, RT-29). Prueba integrada contra MySQL.
// Solo para una base local NUEVA y descartable `indecia_flow_<id>_dev`, ya migrada. Datos ficticios; nunca la base habitual.
import assert from 'node:assert/strict';
import { Prisma } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { createDatabase } from '../apps/api/src/database.ts';
import { buildApp } from '../apps/api/src/app.ts';
import { hashPassword } from '../apps/api/src/auth/routes.ts';
import { prismaAuthStore } from '../apps/api/src/auth/store.ts';
import { prismaTreasuryStore } from '../apps/api/src/treasury/routes.ts';
import { prismaCommerceStore } from '../apps/api/src/commerce/index.ts';
import { prismaProductsStore } from '../apps/api/src/products.ts';
import { assertLotConsistency } from './lot-consistency.mjs';
import { disablePaymentMethodDiscountRules } from '../apps/api/test/support/discount-rules.ts';

const url = new URL(process.env.DATABASE_URL ?? '');
if (!['localhost', '127.0.0.1'].includes(url.hostname) || !/^indecia_flow_[a-z0-9]+_dev$/.test(url.pathname.slice(1))) throw new Error('Usá una base local nueva y descartable indecia_flow_<id>_dev.');
const db = createDatabase();
const origin = 'http://127.0.0.1:5173';
const password = randomBytes(24).toString('hex');
const key = () => 'shared-' + randomBytes(16).toString('hex');
// Pool: se registra en qué etapa cortó cada pedido (auth = findSession del hook; operation = transacción de runOperation).
const cuts = [];
const poolTimeout = error => error?.code === 'P2039' || /pool timeout/i.test(String(error?.message));
const authStore = prismaAuthStore(db); const findSession = authStore.findSession;
authStore.findSession = async (...args) => { try { return await findSession(...args); } catch (error) { if (poolTimeout(error)) cuts.push('auth'); throw error; } };
const commerceStore = prismaCommerceStore(db); const confirmSale = commerceStore.confirm;
commerceStore.confirm = async (...args) => { try { return await confirmSale(...args); } catch (error) { if (poolTimeout(error)) cuts.push('operation'); throw error; } };
const app = buildApp({ checkDatabase: async () => { await db.role.count(); }, auth: { store: authStore, publicOrigin: origin, secureCookies: false }, treasury: prismaTreasuryStore(db), commerce: commerceStore, products: prismaProductsStore(db), correctionDatabase: db });
// D-45: si algo falla, queda el código de Prisma y el de MySQL (por ejemplo 1213 deadlock o 1205 lock wait timeout).
// Los errores de negocio (código propio, 4xx) no se registran.
app.addHook('onError', async (request, _reply, error) => { if (error?.statusCode && error.statusCode < 500) return; console.error('ERROR ' + JSON.stringify({ url: request.url, name: error?.name, code: error?.code, meta: error?.meta, message: String(error?.message ?? '').replace(/\s+/g, ' ').slice(-400) })); });
const actors = {}; const accounts = {};
async function raw(method, path, actor, body, remoteAddress = '127.60.61.63') {
  return app.inject({ method, url: path, remoteAddress, headers: { origin, ...(actor ? { cookie: actor.cookie, 'x-csrf-token': actor.csrfToken } : {}) }, ...(body === undefined ? {} : { payload: body }) });
}
// F3.8: ingresar (o volver a ingresar después de que el cierre de caja cerró la sesión). Actualiza el mismo objeto, así
// los alias (actors.seller, actors.admin) siguen apuntando a la sesión vigente.
async function signIn(name, remoteAddress = '127.60.61.63') {
  const r = await raw('POST', '/auth/login', undefined, { login: 'shared_' + name, password }, remoteAddress); assert.equal(r.statusCode, 200);
  const session = { ...r.json(), cookie: String(r.headers['set-cookie']).split(';')[0] };
  if (actors[name]) Object.assign(actors[name], session); return actors[name] ?? session;
}
const alive = async actor => (await raw('GET', '/auth/me', actor)).statusCode === 200;
// onResponse escribe el 403 después de enviar la respuesta: se espera la fila (como mucho 3 s).
async function eventually(read, check, message) {
  for (let i = 0; i < 60; i++) { const value = await read(); if (check(value)) return value; await new Promise(resolve => setTimeout(resolve, 50)); }
  assert.fail(message);
}
async function call(method, path, actor, body, expected = 200, code) {
  const response = await raw(method, path, actor, body);
  if (response.statusCode !== expected) throw new Error(`${method} ${path}: se esperaba ${expected} y llegó ${response.statusCode}, código ${response.json().code ?? 'ninguno'}`);
  if (code) assert.equal(response.json().code, code, `${method} ${path}`);
  return response.statusCode === 204 ? null : response.json();
}
async function account(code, kind, openingBalance) { const r = await call('POST', '/accounts', actors.super, { code, name: code, kind, openingBalance, cutoff: new Date(Date.now() - 60000).toISOString(), idempotencyKey: key() }); accounts[code] = r.account; return r.account; }
const balance = async id => (await db.accountMovement.aggregate({ where: { accountId: BigInt(id) }, _sum: { amount: true } }))._sum.amount?.toFixed(2) ?? '0.00';
const currentShift = async (actor = actors.seller) => (await call('GET', '/cash/shifts/current', actor)).shift;
let sku, customer;
const cashBody = (amount = '2000', customerId) => ({ ...(customerId ? { customerId } : {}), lines: [{ skuId: String(sku.id), quantity: '1' }], payments: [{ method: 'CASH', accountId: accounts.SH_PETTY.id, amount }] });
const debitBody = () => ({ lines: [{ skuId: String(sku.id), quantity: '1' }], payments: [{ method: 'DEBIT', accountId: accounts.SH_PAYWAY.id, amount: '2000' }] });
async function sell(body, shiftId, actor, expected = 200, code) {
  const q = await call('POST', '/sales/quote', actor, body);
  return call('POST', '/sales', actor, { ...body, shiftId, idempotencyKey: key(), quoteHash: q.quoteHash }, expected, code);
}
try {
  assert.equal(await db.account.count(), 0, 'La base de prueba no debe tener cuentas'); assert.equal(await db.sku.count(), 0, 'La base de prueba no debe tener catálogo');
  const hash = await hashPassword(password);
  for (const [name, code] of [['super', 'SUPERADMIN'], ['duena', 'ADMIN'], ['vendedora', 'SELLER'], ['vendedora2', 'SELLER'], ['socia', 'ADMIN']]) {
    const role = await db.role.upsert({ where: { code }, create: { code }, update: {} });
    const person = await db.person.create({ data: { name: `Persona ficticia ${name}` } });
    const user = await db.user.create({ data: { login: 'shared_' + name, passwordHash: hash, roleId: role.id, mustChangePassword: false, personId: person.id } });
    const r = await raw('POST', '/auth/login', undefined, { login: user.login, password }); assert.equal(r.statusCode, 200);
    actors[name] = { ...r.json(), id: user.id, cookie: String(r.headers['set-cookie']).split(';')[0] };
  }
  actors.seller = actors.vendedora; actors.admin = actors.duena;
  await account('SH_PETTY', 'PETTY_CASH', '10000.00'); await account('SH_MAIN', 'MAIN_CASH', '0.00'); await account('SH_PAYWAY', 'PROCESSOR_PENDING', '0.00');
  // Las reglas de descuento por medio de pago dependen del día de la semana: se apagan con el ayudante compartido para que
  // los importes fijos de esta prueba valgan cualquier día. Base desechable: no hace falta volver a encenderlas.
  await disablePaymentMethodDiscountRules(db);
  sku = await db.sku.create({ data: { code: 'SHARED_UNIT', unit: 'UNIT', sourceStock: '1000', sourceCost: '1000', product: { create: { name: 'Producto ficticio' } }, basePrice_sku: { create: { amount: '2000', validFrom: new Date(Date.now() - 60000) } } } });
  const person = await db.person.create({ data: { name: 'Cliente ficticio' } });
  customer = await db.customer.create({ data: { personId: person.id, creditEnabled: true } });

  // CA-CAJ-05 · Apertura con esperado = saldo de la caja; la diferencia se registra con motivo y no bloquea.
  // D-27 · Conteo a ciegas: sin turno no se informa el esperado; se ve recién al declarar lo contado.
  const pettyId = accounts.SH_PETTY.id;
  const before = await call('GET', '/cash/shifts/current', actors.seller);
  assert.equal(before.shift, null); assert.equal(before.account.id, pettyId); assert.equal(before.account.expectedOpeningCash, undefined);
  await call('POST', '/cash/shifts', actors.seller, { accountId: pettyId, openingCash: '9900', idempotencyKey: key() }, 400);
  // Sin conteo declarado, acertar o no el esperado da la misma respuesta (no es un oráculo del saldo).
  for (const guess of ['10000', '1234']) await call('POST', '/cash/shifts', actors.seller, { accountId: pettyId, openingCash: '9900', expectedOpeningCash: guess, openingDifferenceReason: 'Sin declarar (ficticio)', idempotencyKey: key() }, 409, 'OPENING_COUNT_NOT_DECLARED');
  const firstCount = await call('POST', '/cash/shifts/opening-count', actors.seller, { accountId: pettyId, openingCash: '9800', idempotencyKey: key() });
  assert.equal(firstCount.expectedOpeningCash, '10000.00'); assert.equal(firstCount.difference, '-200.00');
  // Recontar se permite; cada conteo declarado queda auditado y se abre con el último.
  const recount = await call('POST', '/cash/shifts/opening-count', actors.seller, { accountId: pettyId, openingCash: '9900', idempotencyKey: key() });
  assert.equal(recount.difference, '-100.00');
  await call('POST', '/cash/shifts', actors.seller, { accountId: pettyId, openingCash: '9800', expectedOpeningCash: '10000.00', openingDifferenceReason: 'Primer conteo (ficticio)', idempotencyKey: key() }, 409, 'OPENING_COUNT_NOT_DECLARED');
  await call('POST', '/cash/shifts', actors.admin, { accountId: pettyId, openingCash: '9900', expectedOpeningCash: '10000.00', openingDifferenceReason: 'Conteo ajeno (ficticio)', idempotencyKey: key() }, 409, 'OPENING_COUNT_NOT_DECLARED');
  const declaredCounts = await db.auditEvent.findMany({ where: { action: 'cash.shift.opening_count_declared', entity: 'Account', entityId: String(pettyId) }, orderBy: { id: 'asc' } });
  assert.deepEqual(declaredCounts.map(event => [event.actorId, event.changes.openingCash, event.changes.expectedOpeningCash]), [[actors.seller.id, '9800.00', '10000.00'], [actors.seller.id, '9900.00', '10000.00']]);
  await call('POST', '/cash/shifts', actors.seller, { accountId: pettyId, openingCash: '9900', expectedOpeningCash: '10000.00', idempotencyKey: key() }, 400, 'REASON_REQUIRED');
  const openInput = { accountId: pettyId, openingCash: '9900', expectedOpeningCash: '10000.00', openingDifferenceReason: 'Faltan $100 del fondo (ficticio)', idempotencyKey: key() };
  const opened = (await call('POST', '/cash/shifts', actors.seller, openInput)).shift;
  assert.equal((await call('POST', '/cash/shifts', actors.seller, openInput)).shift.id, opened.id, 'Reintento de apertura sin duplicar');
  assert.equal(opened.expectedOpeningCash, '10000.00'); assert.equal(opened.openingCash, '9900.00'); assert.equal(opened.openingDifference, '-100.00'); assert.equal(opened.expectedCash, '9900.00');
  const openingAdjustment = await db.cashAdjustment.findFirstOrThrow({ where: { shiftId: BigInt(opened.id) } });
  assert.equal(openingAdjustment.amount.toFixed(2), '-100.00');
  const openingMovement = await db.accountMovement.findFirstOrThrow({ where: { adjustmentId: openingAdjustment.id } });
  assert.equal(openingMovement.shiftId, null); assert.equal(openingMovement.authorId, actors.seller.id);
  assert.equal(await balance(accounts.SH_PETTY.id), '9900.00');
  await call('POST', '/cash/shifts/opening-count', actors.admin, { accountId: accounts.SH_PETTY.id, openingCash: '9900', idempotencyKey: key() }, 409, 'SHIFT_ALREADY_OPEN');

  // CA-CAJ-04 · La dueña vende en el turno que abrió la vendedora y queda como autora.
  const ownerSale = await sell(cashBody('2000', String(customer.id)), opened.id, actors.admin);
  const sale = await db.sale.findUniqueOrThrow({ where: { id: BigInt(ownerSale.sale.id) } });
  assert.equal(sale.sellerId, actors.admin.id); assert.equal(sale.shiftId, BigInt(opened.id));
  const receipt = await db.paymentReceipt.findFirstOrThrow({ where: { id: BigInt(ownerSale.payment.id) } });
  assert.equal(receipt.authorId, actors.admin.id);
  const ownerMovement = await db.accountMovement.findFirstOrThrow({ where: { component: { receiptId: receipt.id } } });
  assert.equal(ownerMovement.authorId, actors.admin.id); assert.equal(ownerMovement.shiftId, BigInt(opened.id));
  assert.equal((await db.shift.findUniqueOrThrow({ where: { id: BigInt(opened.id) } })).userId, actors.seller.id);
  assert.equal((await currentShift(actors.admin)).expectedCash, '11900.00');

  // RNF-03 · Vendedora y dueña cobran en efectivo a la vez: nada se pierde ni se duplica.
  // Pool (paso 4): como la pantalla, ante un 503 se reintenta con la MISMA clave y el mismo cuerpo (hasta 3 veces).
  let retries = 0;
  async function confirmRetrying(actor, body) {
    for (let attempt = 0; ; attempt++) {
      const response = await raw('POST', '/sales', actor, body);
      if (response.statusCode === 200) return response.json();
      if (response.statusCode !== 503 || attempt >= 3) throw new Error(`POST /sales: llegó ${response.statusCode}, código ${response.json().code ?? 'ninguno'} (intento ${attempt + 1})`);
      retries++;
    }
  }
  // F2.3 (plan, sección 5): dos lotes del mismo SKU antes de las 20 ventas simultáneas: uno sin fecha (5) y uno que vence
  // en 30 días (30). Se arman como ajuste porque cada movimiento necesita un origen (stock_origin_exactly_one).
  const warehouse = await db.warehouse.findUniqueOrThrow({ where: { name: 'Depósito principal' } });
  const author = await db.user.findFirstOrThrow({ orderBy: { id: 'asc' } });
  const lotFixture = async (quantity, expiresOn) => {
    const adjustment = await db.stockAdjustment.create({ data: { skuId: sku.id, quantity, reason: 'Lote ficticio de concurrencia', authorId: author.id } });
    const lot = await db.lot.create({ data: { skuId: sku.id, origin: 'RECEIPT', expiresOn, receivedOn: new Date('2026-11-01T00:00:00Z') } });
    await db.stockMovement.create({ data: { skuId: sku.id, warehouseId: warehouse.id, lotId: lot.id, adjustmentId: adjustment.id, quantity, postedAt: new Date(), originKey: `verify-shared-lot:${lot.id}` } });
    return lot;
  };
  const undated = await lotFixture('5', null), dated = await lotFixture('30', new Date(Date.now() + 30 * 86_400_000));
  const quotes = await Promise.all(Array.from({ length: 20 }, () => call('POST', '/sales/quote', actors.seller, cashBody())));
  const concurrentKeys = quotes.map(() => key());
  const salesBefore = await db.sale.count();
  const concurrent = await Promise.allSettled(quotes.map((q, index) => confirmRetrying(index % 2 ? actors.admin : actors.seller, { ...cashBody(), shiftId: opened.id, idempotencyKey: concurrentKeys[index], quoteHash: q.quoteHash })));
  assert.equal(concurrent.filter(result => result.status === 'fulfilled').length, 20, 'Las 20 ventas concurrentes se confirman: ' + concurrent.filter(result => result.status === 'rejected').map(result => result.reason?.message).join(' | '));
  console.log(`Ventas concurrentes: 20 confirmadas, ${retries} reintento(s) por 503 con la misma clave.`);
  // Ninguna duplicada: 20 ventas nuevas, una operación por clave y 20 ventas distintas.
  assert.equal(await db.sale.count() - salesBefore, 20, 'Exactamente 20 ventas nuevas');
  assert.equal(await db.operationRequest.count({ where: { action: 'sale.confirm', requestKey: { in: concurrentKeys } } }), 20, 'Una operación por clave');
  assert.equal(new Set(concurrent.map(result => result.value.sale.id)).size, 20, '20 ventas distintas');
  // F2.3: el SKU bloqueado serializa el FEFO. Se descontaron 20 de los lotes (primero los 5 sin fecha), ningún lote
  // quedó negativo y no hubo faltantes.
  const lotSum = async lotId => String((await db.stockMovement.aggregate({ where: { lotId }, _sum: { quantity: true } }))._sum.quantity ?? '0');
  assert.equal(await lotSum(undated.id), '0', 'El lote sin fecha se agota primero');
  assert.equal(await lotSum(dated.id), '15', 'Del lote con fecha salen las 15 restantes');
  assert.equal((await db.lot.findUniqueOrThrow({ where: { id: undated.id } })).actionState, 'EXHAUSTED');
  const concurrentMoves = await db.stockMovement.findMany({ where: { saleLine: { saleId: { in: concurrent.map(result => BigInt(result.value.sale.id)) } } } });
  assert.equal(concurrentMoves.reduce((sum, move) => sum.plus(move.quantity), new Prisma.Decimal(0)).toString(), '-20', 'Lo descontado es igual a lo vendido');
  assert.equal(concurrentMoves.filter(move => move.lotId === null).length, 0, 'Sin faltantes: alcanzaba el stock de los lotes');
  await assertLotConsistency(db, 'verify-shared-shift');
  assert.equal((await currentShift()).expectedCash, '51900.00');
  assert.equal(await db.accountMovement.count({ where: { shiftId: BigInt(opened.id), authorId: actors.admin.id } }), 11);
  assert.equal(await db.accountMovement.count({ where: { shiftId: BigInt(opened.id), authorId: actors.seller.id } }), 10);

  // ── Pool (pasos 1 y 2): un 503 por pool timeout no deja nada registrado, y reintentar con la misma clave no duplica ──
  const snapshot = async () => [await db.sale.count(), await db.saleLine.count(), await db.stockMovement.count(), await db.paymentReceipt.count(), await db.accountMovement.count(), await db.auditEvent.count(), await db.operationRequest.count(), (await currentShift(actors.admin)).expectedCash];
  const poolQuote = await call('POST', '/sales/quote', actors.admin, cashBody());
  const httpBody = { ...cashBody(), shiftId: opened.id, idempotencyKey: key(), quoteHash: poolQuote.quoteHash };
  const directBody = { ...cashBody(), shiftId: opened.id, idempotencyKey: key(), quoteHash: poolQuote.quoteHash };
  const adminActor = { id: actors.admin.id, role: { code: 'ADMIN' } };
  const beforePool = await snapshot();
  cuts.length = 0;
  // Las 5 conexiones del pool quedan ocupadas 12 s (más que los 10 s de espera de conexión). Base desechable.
  // Cada transacción avisa cuando ya tiene su conexión (primera sentencia hecha); recién con las 5 se manda el pedido.
  const ready = [];
  const holders = Array.from({ length: 5 }, () => { let signal; ready.push(new Promise(resolve => { signal = resolve; })); return db.$transaction(async tx => { await tx.$queryRaw`SELECT 1`; signal(); await tx.$queryRaw`SELECT SLEEP(12)`; }, { maxWait: 5000, timeout: 30000 }); });
  await Promise.all(ready);
  const [httpCut, directCut] = await Promise.allSettled([raw('POST', '/sales', actors.admin, httpBody), commerceStore.confirm(directBody, adminActor)]);
  await Promise.all(holders);
  assert.equal(httpCut.value.statusCode, 503, 'Por HTTP, con el pool ocupado: 503');
  assert.equal(directCut.status, 'rejected', 'Directo a runOperation, con el pool ocupado: falla');
  assert.ok(cuts.includes('operation'), 'Hubo un corte al iniciar la transacción de runOperation: ' + cuts.join(','));
  console.log(`Pool ocupado: cortes registrados en ${cuts.join(', ')} (auth = findSession del hook; operation = transacción de runOperation).`);
  assert.deepEqual(await snapshot(), beforePool, 'El 503 por pool timeout no deja nada registrado');
  assert.equal(await db.operationRequest.count({ where: { requestKey: { in: [httpBody.idempotencyKey, directBody.idempotencyKey] } } }), 0);
  // Reintento con la misma clave: confirma una sola vez, y otro reintento devuelve la misma respuesta guardada.
  const retried = await call('POST', '/sales', actors.admin, httpBody);
  assert.deepEqual(await call('POST', '/sales', actors.admin, httpBody), retried, 'Segundo reintento: la respuesta guardada');
  const directRetried = await call('POST', '/sales', actors.admin, directBody);
  assert.notEqual(directRetried.sale.id, retried.sale.id);
  for (const k of [httpBody.idempotencyKey, directBody.idempotencyKey]) assert.equal(await db.operationRequest.count({ where: { requestKey: k } }), 1, 'Una operación por clave');
  assert.equal(await db.sale.count() - beforePool[0], 2, 'Dos ventas, no más');
  assert.equal(await db.paymentReceipt.count() - beforePool[3], 2, 'Dos cobros, no más');
  // La clave está atada al usuario y al contenido (seguridad): otro usuario no recibe la respuesta guardada…
  const sellerSameKey = await call('POST', '/sales', actors.seller, httpBody);
  assert.notEqual(sellerSameKey.sale.id, retried.sale.id, 'Otro usuario con la misma clave no recibe la venta de la dueña');
  assert.equal(await db.operationRequest.count({ where: { requestKey: httpBody.idempotencyKey } }), 2, 'Una operación por usuario');
  // …y la misma clave con otro cuerpo se rechaza sin registrar nada.
  const beforeConflict = await snapshot();
  await call('POST', '/sales', actors.admin, { ...httpBody, lines: [{ skuId: String(sku.id), quantity: '2' }], payments: [{ method: 'CASH', accountId: accounts.SH_PETTY.id, amount: '4000' }] }, 409, 'IDEMPOTENCY_CONFLICT');
  assert.deepEqual(await snapshot(), beforeConflict, 'El conflicto no registra nada');

  // RT-29 · Carrera entre empezar el cierre y una venta en efectivo: la venta entra antes o se rechaza; nunca después.
  const raceQuote = await call('POST', '/sales/quote', actors.admin, cashBody());
  const race = await Promise.allSettled([
    call('POST', `/cash/shifts/${opened.id}/closing`, actors.seller, { idempotencyKey: key() }),
    call('POST', '/sales', actors.admin, { ...cashBody(), shiftId: opened.id, idempotencyKey: key(), quoteHash: raceQuote.quoteHash }),
  ]);
  assert.equal(race[0].status, 'fulfilled', 'Empezar el cierre siempre se registra');
  if (race[1].status === 'rejected') assert.match(race[1].reason.message, /SHIFT_CLOSING/);
  const closingShift = await db.shift.findUniqueOrThrow({ where: { id: BigInt(opened.id) } });
  assert.equal(closingShift.status, 'CLOSING'); assert.equal(closingShift.closingStartedById, actors.seller.id);
  assert.equal(await db.accountMovement.count({ where: { shiftId: closingShift.id, componentId: { not: null }, postedAt: { gt: closingShift.closingStartedAt } } }), 0, 'Ningún cobro en efectivo después de empezar el cierre');
  const closingExpected = (await currentShift()).expectedCash;

  // RT-29 · En cierre: efectivo rechazado (venta, devolución y traslado); tarjeta aceptada; el esperado no cambia.
  await sell(cashBody(), opened.id, actors.seller, 409, 'SHIFT_CLOSING');
  const debitSale = await sell(debitBody(), opened.id, actors.seller);
  assert.equal(debitSale.sale.pending, '0.00');
  await call('POST', '/cash/transfers', actors.admin, { fromAccountId: accounts.SH_PETTY.id, toAccountId: accounts.SH_MAIN.id, amount: '100', reason: 'Traslado ficticio en cierre', idempotencyKey: key() }, 409, 'SHIFT_CLOSING');
  await call('POST', `/payments/${ownerSale.payment.id}/reverse`, actors.admin, { reason: 'Devolución ficticia en cierre', idempotencyKey: key() }, 409, 'SHIFT_CLOSING');
  // F1.5: anular una venta pagada en efectivo con la caja en cierre también se rechaza (devolvería efectivo).
  await call('POST', `/sales/${concurrent[0].value.sale.id}/cancel`, actors.admin, { reason: 'Anulación ficticia en cierre', idempotencyKey: key() }, 409, 'SHIFT_CLOSING');
  assert.equal((await currentShift()).expectedCash, closingExpected);

  // M-14 · Cancelar o confirmar: solo quien empezó o administración.
  await call('POST', `/cash/shifts/${opened.id}/closing/cancel`, actors.vendedora2, { idempotencyKey: key() }, 403, 'CLOSING_NOT_OWNED');
  await call('POST', `/cash/shifts/${opened.id}/close`, actors.vendedora2, { countedCash: closingExpected, retainedCash: closingExpected, idempotencyKey: key() }, 403, 'CLOSING_NOT_OWNED');
  // F3.8 (CP-SEG-02, B2): los 403 del dominio (DomainError dentro de runOperation, con rollback) quedan en AccessEvent,
  // con la ruta plantilla y el código. Y un cierre que falla no revoca ninguna sesión.
  const forbidden = await eventually(() => db.accessEvent.findMany({ where: { type: 'FORBIDDEN', userId: actors.vendedora2.id, code: 'CLOSING_NOT_OWNED' }, orderBy: { id: 'asc' } }), rows => rows.length === 2, 'Los dos 403 CLOSING_NOT_OWNED quedan auditados');
  assert.deepEqual(forbidden.map(row => [row.method, row.route, row.status]), [['POST', '/cash/shifts/:id/closing/cancel', 403], ['POST', '/cash/shifts/:id/close', 403]]);
  assert.equal(await db.accessEvent.count({ where: { type: 'SESSION_REVOKED' } }), 0, 'Un cierre que falla no revoca');
  assert.ok(await alive(actors.vendedora2));
  const cancelInput = { idempotencyKey: key() };
  const cancelled = (await call('POST', `/cash/shifts/${opened.id}/closing/cancel`, actors.admin, cancelInput)).shift;
  assert.equal(cancelled.status, 'OPEN'); assert.equal(cancelled.closingStartedBy, null);
  assert.equal((await call('POST', `/cash/shifts/${opened.id}/closing/cancel`, actors.admin, cancelInput)).shift.status, 'OPEN', 'Reintento de cancelar devuelve lo mismo');
  await sell(cashBody(), opened.id, actors.seller);
  await call('POST', `/cash/shifts/${opened.id}/close`, actors.seller, { countedCash: '1', retainedCash: '1', reason: 'x'.repeat(5), idempotencyKey: key() }, 409, 'SHIFT_NOT_CLOSING');

  // RF-CAJ-02/03 · La vendedora no traslada a caja mayor ni corrige turnos confirmados.
  const startInput = { idempotencyKey: key() };
  await call('POST', `/cash/shifts/${opened.id}/closing`, actors.seller, startInput);
  assert.equal((await call('POST', `/cash/shifts/${opened.id}/closing`, actors.seller, startInput)).shift.status, 'CLOSING', 'Reintento de empezar el cierre');
  assert.equal(await db.auditEvent.count({ where: { action: 'cash.shift.closing_started', entityId: opened.id } }), 2, 'Dos inicios de cierre (carrera y este), sin duplicar el reintento');
  const expected = (await currentShift()).expectedCash;
  await call('POST', `/cash/shifts/${opened.id}/close`, actors.seller, { countedCash: expected, retainedCash: '100', transferToAccountId: accounts.SH_MAIN.id, idempotencyKey: key() }, 403, 'MANAGER_REQUIRED');

  // -- F3.8 (decisión 1, D-26; CP-SEG-05): la vendedora empezó el cierre y la dueña lo confirma --
  // Un cierre que falla (acá, una diferencia sin motivo) no revoca nada.
  await call('POST', `/cash/shifts/${opened.id}/close`, actors.admin, { countedCash: '1.00', retainedCash: '1.00', idempotencyKey: key() }, 400, 'REASON_REQUIRED');
  assert.equal(await db.accessEvent.count({ where: { type: 'SESSION_REVOKED' } }), 0, 'Los cierres que fallan no revocan');
  // Otros "equipos": la dueña con una segunda sesión, otra persona de Administración (socia) y el superadmin.
  const other = await raw('POST', '/auth/login', undefined, { login: 'shared_duena', password }, '127.60.61.90'); assert.equal(other.statusCode, 200);
  const duenaOtherDevice = { ...other.json(), cookie: String(other.headers['set-cookie']).split(';')[0] };
  const sociaOtherDevice = await signIn('socia', '127.60.61.91');
  for (const actor of [actors.vendedora, actors.vendedora2, actors.duena, duenaOtherDevice, sociaOtherDevice, actors.super]) assert.ok(await alive(actor));
  const activeBefore = await db.session.count({ where: { revokedAt: null } });
  const closeInput = { countedCash: expected, retainedCash: expected, idempotencyKey: key() };
  const closeResponse = await raw('POST', `/cash/shifts/${opened.id}/close`, actors.admin, closeInput);
  assert.equal(closeResponse.statusCode, 200);
  const closed = closeResponse.json().shift;
  assert.equal(closed.status, 'CONFIRMED'); assert.equal(closed.closedBy.id, String(actors.admin.id)); assert.equal(closed.difference, '0.00');
  // La sesión de quien confirma se cerró: la respuesta lo dice y borra la cookie.
  assert.equal(closeResponse.json().sessionClosed, true);
  assert.match(String(closeResponse.headers['set-cookie']), /indecia_session=;/, 'La respuesta del cierre borra la cookie');
  // Se revocan todas las de Vendedor (también la de vendedora2, que no participó) y las de quien abrió, empezó y confirmó.
  // Supuesto de la decisión 1 (a confirmar por Agus): "la de quien confirma" se toma por persona, así que también se
  // cierra la otra sesión de la dueña. Las de otras personas de Administración y del superadmin siguen.
  for (const [name, actor] of [['vendedora', actors.vendedora], ['vendedora2', actors.vendedora2], ['dueña', actors.duena], ['dueña en otro equipo', duenaOtherDevice]]) assert.equal(await alive(actor), false, `${name}: sesión cerrada`);
  assert.ok(await alive(sociaOtherDevice), 'Otra persona de Administración en otro equipo sigue');
  assert.ok(await alive(actors.super), 'El superadmin sigue');
  const revoked = activeBefore - await db.session.count({ where: { revokedAt: null } });
  assert.equal(revoked, 4);
  const cashCloseEvents = await db.accessEvent.findMany({ where: { type: 'SESSION_REVOKED', detail: 'CASH_CLOSE' } });
  assert.equal(cashCloseEvents.length, revoked, 'Un SESSION_REVOKED con CASH_CLOSE por sesión revocada');
  assert.deepEqual([...new Set(cashCloseEvents.map(event => String(event.userId)))].sort(), [actors.vendedora.id, actors.vendedora2.id, actors.duena.id].map(String).sort());
  // Reintento con la misma clave: con la sesión cerrada da 401; después de volver a ingresar, devuelve el resultado
  // guardado, sin volver a revocar (la sesión nueva sigue) y sin `sessionClosed`.
  assert.equal((await raw('POST', `/cash/shifts/${opened.id}/close`, actors.admin, closeInput)).statusCode, 401);
  await signIn('duena');
  const retriedClose = await raw('POST', `/cash/shifts/${opened.id}/close`, actors.admin, closeInput);
  assert.equal(retriedClose.statusCode, 200); assert.equal(retriedClose.json().shift.id, opened.id, 'Reintento de confirmar sin duplicar');
  assert.equal(retriedClose.json().sessionClosed, undefined); assert.equal(retriedClose.headers['set-cookie'], undefined);
  assert.ok(await alive(actors.duena), 'El reintento no vuelve a revocar');
  assert.equal(await db.accessEvent.count({ where: { type: 'SESSION_REVOKED', detail: 'CASH_CLOSE' } }), revoked);
  assert.equal(await db.auditEvent.count({ where: { action: 'cash.shift.closed', entityId: opened.id } }), 1);
  await signIn('vendedora'); await signIn('vendedora2');
  await call('POST', `/cash/shifts/${opened.id}/corrections`, actors.seller, { amount: '-1', reason: 'Corrección no permitida', idempotencyKey: key() }, 403);

  // Decisión de Agus · Sin turno abierto, la administración devuelve efectivo: queda en la caja sin turno y el próximo esperado lo incluye.
  assert.equal(await currentShift(), null);
  const reversalInput = { reason: 'Devolución ficticia sin turno', idempotencyKey: key() };
  const reversal = await call('POST', `/payments/${ownerSale.payment.id}/reverse`, actors.admin, reversalInput);
  assert.ok(reversal.payment.reversedAt);
  assert.deepEqual(await call('POST', `/payments/${ownerSale.payment.id}/reverse`, actors.admin, reversalInput), reversal, 'Reintento de la reversión sin duplicar');
  await call('POST', `/payments/${ownerSale.payment.id}/reverse`, actors.admin, { ...reversalInput, idempotencyKey: key() }, 409, 'PAYMENT_ALREADY_REVERSED');
  const reversalMovement = await db.accountMovement.findFirstOrThrow({ where: { originKey: { startsWith: `payment-reverse:${ownerSale.payment.id}:` } } });
  assert.equal(reversalMovement.shiftId, null); assert.equal(reversalMovement.authorId, actors.admin.id);
  const afterReversal = (BigInt(expected.split('.')[0]) - 2000n).toString() + '.00';
  assert.equal(await balance(accounts.SH_PETTY.id), afterReversal);
  assert.equal((await call('POST', '/cash/shifts/opening-count', actors.vendedora2, { accountId: accounts.SH_PETTY.id, openingCash: afterReversal, idempotencyKey: key() })).expectedOpeningCash, afterReversal);
  // Si el esperado cambió desde que se mostró, la apertura no registra una diferencia que quien abre no vio.
  await call('POST', '/cash/shifts', actors.vendedora2, { accountId: accounts.SH_PETTY.id, openingCash: afterReversal, expectedOpeningCash: expected, idempotencyKey: key() }, 409, 'OPENING_EXPECTED_CHANGED');
  const next = (await call('POST', '/cash/shifts', actors.vendedora2, { accountId: accounts.SH_PETTY.id, openingCash: afterReversal, expectedOpeningCash: afterReversal, idempotencyKey: key() })).shift;
  assert.equal(next.openingDifference, '0.00'); assert.equal(next.openedBy.id, String(actors.vendedora2.id));
  // Corrección de administración de un turno confirmado: va al turno abierto de la caja, aunque sea de otra persona.
  const correction = await call('POST', `/cash/shifts/${opened.id}/corrections`, actors.admin, { amount: '-1', reason: 'Corrección ficticia', idempotencyKey: key() });
  assert.equal(correction.correction.currentShiftId, next.id);
  // RT-29 · Con la caja en cierre tampoco hay ajustes ni correcciones de efectivo.
  await call('POST', `/cash/shifts/${next.id}/closing`, actors.admin, { idempotencyKey: key() });
  await call('POST', `/cash/shifts/${next.id}/adjustments`, actors.admin, { amount: '10', reason: 'Ajuste ficticio en cierre', idempotencyKey: key() }, 409, 'SHIFT_CLOSING');
  await call('POST', `/cash/shifts/${opened.id}/corrections`, actors.admin, { amount: '-1', reason: 'Corrección ficticia en cierre', idempotencyKey: key() }, 409, 'SHIFT_CLOSING');
  // N2 · La dueña confirma con retiro a caja mayor el turno que abrió la vendedora 2: ella no ve conteo ni retiro.
  const nextExpected = (await currentShift(actors.admin)).expectedCash;
  // F3.8 (S-2 de `seguridad`): ventas de las vendedoras en paralelo con el cierre de la dueña, que revoca sus sesiones y
  // escribe AccessEvent. Sin la FK de AccessEvent a User no hay deadlock: la venta entra (200), o la rechaza la caja
  // (409) o la sesión ya cerrada (401). Nunca un 5xx.
  const parallelQuotes = await Promise.all([actors.vendedora, actors.vendedora2, actors.vendedora, actors.vendedora2].map(actor => call('POST', '/sales/quote', actor, debitBody()).then(q => ({ actor, q }))));
  const [closeNext, ...parallelSales] = await Promise.all([
    raw('POST', `/cash/shifts/${next.id}/close`, actors.admin, { countedCash: nextExpected, retainedCash: '1000', transferToAccountId: accounts.SH_MAIN.id, reason: 'Retiro ficticio a caja mayor', idempotencyKey: key() }),
    ...parallelQuotes.map(({ actor, q }) => raw('POST', '/sales', actor, { ...debitBody(), shiftId: next.id, idempotencyKey: key(), quoteHash: q.quoteHash })),
  ]);
  assert.equal(closeNext.statusCode, 200, `Cierre en paralelo con ventas: ${closeNext.statusCode} ${closeNext.body}`);
  const parallelCodes = parallelSales.map(r => r.statusCode);
  assert.ok(parallelCodes.every(code => [200, 401, 409].includes(code)), `Ventas en paralelo con el cierre, sin 5xx: ${parallelCodes.join(',')}`);
  console.log(`Cierre de la dueña con 4 ventas de las vendedoras en paralelo: ${parallelCodes.join(',')} (sin 5xx).`);
  // F3.8: este cierre también cerró las sesiones de Vendedor y la de la dueña (abrió vendedora2; empezó y confirmó la dueña).
  for (const name of ['vendedora', 'vendedora2', 'duena']) { assert.equal(await alive(actors[name]), false, name); await signIn(name); }
  assert.ok(await alive(actors.socia), 'La socia sigue');
  const sellerView = (await call('GET', '/cash/shifts', actors.vendedora2)).shifts.find(item => item.id === next.id);
  assert.equal(sellerView.countedCash, null); assert.equal(sellerView.retainedCash, null); assert.equal(sellerView.difference, null);
  const adminView = (await call('GET', '/cash/shifts', actors.admin)).shifts.find(item => item.id === next.id);
  assert.equal(adminView.retainedCash, '1000.00');
  // D-27 · Un conteo declarado antes de un turno anterior no sirve para abrir el siguiente (se ata por id de turno, no por hora).
  await call('POST', '/cash/shifts', actors.seller, { accountId: pettyId, openingCash: '9900', expectedOpeningCash: '10000.00', openingDifferenceReason: 'Conteo viejo (ficticio)', idempotencyKey: key() }, 409, 'OPENING_COUNT_NOT_DECLARED');

  console.log('PASS: turno compartido (MySQL): apertura con diferencia y motivo, venta de la dueña en el turno de la vendedora, 20 cobros concurrentes, carrera con el cierre, efectivo rechazado en cierre y tarjeta aceptada, cancelar/confirmar con permisos, idempotencia y devolución sin turno.');
} finally { await app.close(); await db.$disconnect(); }
