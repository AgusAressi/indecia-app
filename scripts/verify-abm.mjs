// Run only against a fresh disposable database. Keeps synthetic history for inspection.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { buildApp } from '../apps/api/src/app.ts';
import { createDatabase } from '../apps/api/src/database.ts';
import { hashPassword } from '../apps/api/src/auth/routes.ts';
import { prismaAuthStore } from '../apps/api/src/auth/store.ts';
import { prismaPeopleStore } from '../apps/api/src/people.ts';
import { prismaProductsStore } from '../apps/api/src/products.ts';
import { prismaTreasuryStore } from '../apps/api/src/treasury/routes.ts';
import { prismaCommerceStore } from '../apps/api/src/commerce/index.ts';
import { disablePaymentMethodDiscountRules } from '../apps/api/test/support/discount-rules.ts';

const url = new URL(process.env.DATABASE_URL ?? '');
if (!['localhost', '127.0.0.1'].includes(url.hostname) || !/^indecia_abm_[a-z0-9]+_dev$/.test(url.pathname.slice(1))) throw new Error('Use a fresh disposable local indecia_abm_<id>_dev database.');
const db = createDatabase();
const origin = 'http://127.0.0.1:5173';
const password = randomBytes(24).toString('hex');
const key = () => `abm-${randomBytes(12).toString('hex')}`;
const reason = 'Synthetic ABM integration verification';
const app = buildApp({ checkDatabase: async () => {}, auth: { store: prismaAuthStore(db), publicOrigin: origin, secureCookies: false }, people: prismaPeopleStore(db), products: prismaProductsStore(db), treasury: prismaTreasuryStore(db), commerce: prismaCommerceStore(db), correctionDatabase: db });
const actors = {};
// D-27 (conteo a ciegas): primero se declara lo contado y se abre con el esperado que devolvió el servidor.
async function blindOpening(actor, accountId, openingCash) { const seen = await call('POST', '/cash/shifts/opening-count', actor, { accountId, openingCash, idempotencyKey: key() }); return { accountId, openingCash, expectedOpeningCash: seen.expectedOpeningCash, idempotencyKey: key() }; }
async function call(method, path, actor, body, expected = 200) {
  const response = await app.inject({ method, url: path, remoteAddress: '127.62.63.64', headers: { origin, ...(actor ? { cookie: actor.cookie, 'x-csrf-token': actor.csrfToken } : {}) }, ...(body === undefined ? {} : { payload: body }) });
  assert.equal(response.statusCode, expected, `${method} ${path}: ${response.body}`);
  return expected === 204 ? null : response.json();
}
async function login(login, pass = password) {
  const r = await app.inject({ method: 'POST', url: '/auth/login', remoteAddress: '127.62.63.64', headers: { origin }, payload: { login, password: pass } });
  assert.equal(r.statusCode, 200, r.body);
  return { ...r.json(), cookie: String(r.headers['set-cookie']).split(';')[0] };
}
async function account(code, kind, openingBalance = '100.00') {
  return (await call('POST', '/accounts', actors.super, { code, name: code, kind, openingBalance, cutoff: new Date(Date.now() - 60000).toISOString(), idempotencyKey: key() })).account;
}
try {
  assert.equal(await db.user.count(), 0, 'Fresh DB must have no users');
  assert.equal(await db.account.count(), 0, 'Fresh DB must have no accounts');
  // Las reglas de descuento por medio de pago dependen del día de la semana: se apagan con el ayudante compartido para que
  // los importes fijos de esta prueba valgan cualquier día. Base desechable: no hace falta volver a encenderlas.
  await disablePaymentMethodDiscountRules(db);
  const hash = await hashPassword(password);
  for (const [name, code] of [['super', 'SUPERADMIN'], ['admin', 'ADMIN'], ['seller', 'SELLER']]) {
    const role = await db.role.upsert({ where: { code }, create: { code }, update: {} });
    const user = await db.user.create({ data: { login: `abm_${name}`, passwordHash: hash, roleId: role.id, mustChangePassword: false } });
    actors[name] = await login(user.login);
  }
  const bica = await account('BICA', 'PROCESSOR_PENDING', '1234.56');
  const opening = await db.accountOpening.findFirstOrThrow({ where: { accountId: BigInt(bica.id) } });
  const movement = await db.accountMovement.findFirstOrThrow({ where: { accountId: BigInt(bica.id) } });
  await call('PATCH', `/accounts/${bica.id}`, actors.admin, { kind: 'BANK', reason, idempotencyKey: key() }, 403);
  const edit = { kind: 'BANK', reason, idempotencyKey: key() };
  const changed = await call('PATCH', `/accounts/${bica.id}`, actors.super, edit);
  assert.equal(changed.account.kind, 'BANK');
  assert.equal(changed.account.balance, '1234.56');
  assert.deepEqual(await call('PATCH', `/accounts/${bica.id}`, actors.super, edit), changed, 'Same request replays without extra audit or ledger writes');
  assert.deepEqual(await db.accountOpening.findUniqueOrThrow({ where: { id: opening.id } }), opening);
  assert.deepEqual(await db.accountMovement.findUniqueOrThrow({ where: { id: movement.id } }), movement);
  assert.equal(await db.accountOpening.count({ where: { accountId: BigInt(bica.id) } }), 1);
  const bank = await account('ABM_BANK', 'BANK', '0');
  await call('POST', '/cash/transfers', actors.super, { fromAccountId: bica.id, toAccountId: bank.id, amount: '10', reason, idempotencyKey: key() });
  await call('PATCH', `/accounts/${bica.id}`, actors.super, { kind: 'PROCESSOR_PENDING', reason, idempotencyKey: key() }, 409);
  await call('PATCH', `/accounts/${bica.id}`, actors.super, { active: false, reason, idempotencyKey: key() });
  await call('PATCH', `/accounts/${bica.id}`, actors.super, { active: true, name: 'BICA corrected', reason, idempotencyKey: key() });
  await call('DELETE', `/accounts/${bica.id}`, actors.super, { reason, idempotencyKey: key() });
  assert((await db.account.findUniqueOrThrow({ where: { id: BigInt(bica.id) } })).deletedAt);
  assert.equal(await db.transfer.count(), 1);
  assert.equal(await db.accountMovement.count({ where: { accountId: BigInt(bica.id) } }), 2);
  assert(!(await call('GET', '/accounts', actors.super)).accounts.some(a => a.id === bica.id));
  await call('PATCH', `/accounts/${bica.id}`, actors.super, { active: true, reason, idempotencyKey: key() }, 404);

  // F3.1 (`08` 4.2, D-19 (dudas)): la vendedora da de alta solo la ficha básica de un cliente y la recibe enmascarada.
  await call('POST', '/people', actors.seller, { name: 'Forbidden', isCustomer: false, isSupplier: true }, 403);
  const sellerCustomer = (await call('POST', '/people', actors.seller, { name: 'ABM seller customer', document: '20.111.333', email: 'seller.customer@example.invalid', isCustomer: true, isSupplier: false, messagingConsent: true }, 201)).person;
  assert.equal(sellerCustomer.document, null); assert.equal(sellerCustomer.email, null); assert.equal(sellerCustomer.documentHint, '•••333'); assert.equal(sellerCustomer.messagingConsent, true);
  assert.equal((await db.person.findUniqueOrThrow({ where: { id: BigInt(sellerCustomer.id) } })).documentKey, '20111333');
  await call('PATCH', `/people/${sellerCustomer.id}/customer-account`, actors.seller, { creditEnabled: true, reason }, 403);
  const creditAccount = (await call('PATCH', `/people/${sellerCustomer.id}/customer-account`, actors.admin, { creditEnabled: true, debtLimit: '1000', reason })).person;
  assert.equal(creditAccount.creditEnabled, true); assert.equal(creditAccount.debtLimit, '1000.00'); assert.equal(creditAccount.document, '20.111.333');
  const taken = await call('POST', '/people', actors.admin, { name: 'ABM duplicate', document: '20111333', isCustomer: true, isSupplier: false }, 409);
  assert.equal(taken.code, 'DOCUMENT_TAKEN');
  const person = (await call('POST', '/people', actors.admin, { name: 'ABM person', isCustomer: true, isSupplier: true, email: 'abm@example.invalid' }, 201)).person;
  const customer = await db.customer.findUniqueOrThrow({ where: { personId: BigInt(person.id) } });
  const debt = await db.customerOpening.create({ data: { customerId: customer.id, cutoff: new Date(), sourceKey: key(), amount: '25' } });
  await call('PATCH', `/people/${person.id}`, actors.admin, { name: 'ABM edited', document: 'ABM-123' });
  await call('PATCH', `/people/${person.id}/status`, actors.admin, { active: false, reason });
  assert(!(await call('GET', '/people?q=ABM', actors.seller)).people.some(p => p.id === person.id));
  await call('PATCH', `/people/${person.id}/status`, actors.admin, { active: true, reason });
  await call('DELETE', `/people/${person.id}`, actors.admin, { reason }, 204);
  assert((await db.person.findUniqueOrThrow({ where: { id: BigInt(person.id) } })).deletedAt);
  assert.equal((await db.customerOpening.findUniqueOrThrow({ where: { id: debt.id } })).customerId, customer.id);
  assert(!(await call('GET', '/people?q=ABM', actors.admin)).people.some(p => p.id === person.id));
  await call('PATCH', `/people/${person.id}/status`, actors.admin, { active: true, reason }, 404);

  await call('POST', '/products', actors.seller, { code: 'ABM_DENIED', name: 'Denied', unit: 'UNIT', price: '10', reason }, 403);
  const product = (await call('POST', '/products', actors.admin, { code: 'ABM_PRODUCT', name: 'ABM product', unit: 'UNIT', price: '10', barcode: 'ABM123', reason }, 201)).product;
  const warehouse = await db.warehouse.create({ data: { name: 'ABM warehouse' } });
  const stock = await db.stockOpening.create({ data: { skuId: BigInt(product.id), warehouseId: warehouse.id, cutoff: new Date(), sourceKey: key(), quantity: '5' } });
  await call('PATCH', `/products/${product.id}/details`, actors.admin, { name: 'ABM edited product', price: '12', reason });
  await call('PATCH', `/products/${product.id}/details`, actors.admin, { active: false, reason });
  assert(!(await call('GET', '/products?q=ABM_PRODUCT', actors.seller)).products.length);
  await call('PATCH', `/products/${product.id}/details`, actors.admin, { active: true, reason });
  await call('PATCH', `/products/${product.id}/details`, actors.admin, { unit: 'KG', reason }, 409);
  await call('DELETE', `/products/${product.id}`, actors.admin, { reason });
  assert((await db.sku.findUniqueOrThrow({ where: { id: BigInt(product.id) } })).deletedAt);
  assert.equal((await db.stockOpening.findUniqueOrThrow({ where: { id: stock.id } })).skuId, BigInt(product.id));
  assert.equal(await db.barcode.count({ where: { skuId: BigInt(product.id), code: 'ABM123' } }), 1);
  assert.equal(await db.basePrice.count({ where: { skuId: BigInt(product.id) } }), 2);
  await call('PATCH', `/products/${product.id}/details`, actors.admin, { active: true, reason }, 404);

  const user = (await call('POST', '/admin/users', actors.super, { login: 'abm_new', password, role: 'SELLER' }, 201)).user;
  const session = await login('abm_new');
  await call('PATCH', `/admin/users/${user.id}`, actors.super, { active: false, reason });
  await call('GET', '/auth/me', session, undefined, 401);
  await call('PATCH', `/admin/users/${user.id}`, actors.super, { active: true, login: 'abm_renamed', reason });
  const renamed = await login('abm_renamed');
  const beforeAudit = await db.auditEvent.count({ where: { actorId: BigInt(user.id) } });
  // F3.8 (PR B): ya no hay DELETE de usuarios (404); un usuario se desactiva y conserva su identidad y su auditoría.
  await call('DELETE', `/admin/users/${user.id}`, actors.super, { reason }, 404);
  await call('PATCH', `/admin/users/${user.id}`, actors.super, { active: false, reason });
  await call('GET', '/auth/me', renamed, undefined, 401);
  const disabledUser = await db.user.findUniqueOrThrow({ where: { id: BigInt(user.id) } });
  assert.equal(disabledUser.active, false); assert.equal(disabledUser.deletedAt, null);
  assert.equal(await db.auditEvent.count({ where: { actorId: BigInt(user.id) } }), beforeAudit, 'Disabling keeps audit actor foreign keys');
  assert((await call('GET', '/admin/users', actors.super)).users.some(u => u.id === user.id), 'El desactivado sigue en la lista');
  // Una baja vieja (deletedAt de antes de F3.8) sigue sin poder entrar ni editarse, y su login queda reservado.
  await db.user.update({ where: { id: BigInt(user.id) }, data: { deletedAt: new Date() } });
  const tombstoneLogin = await app.inject({ method: 'POST', url: '/auth/login', remoteAddress: '127.62.63.64', headers: { origin }, payload: { login: 'abm_renamed', password } });
  assert.equal(tombstoneLogin.statusCode, 401);
  await call('PATCH', `/admin/users/${user.id}`, actors.super, { active: true, reason }, 409);
  await call('POST', '/admin/users', actors.super, { login: 'abm_renamed', password, role: 'SELLER' }, 409);
  assert(!(await call('GET', '/admin/users', actors.super)).users.some(u => u.id === user.id));
  assert(await db.auditEvent.count({ where: { entity: 'Account', entityId: bica.id, reason } }) >= 4);
  // A closed financial period stays immutable: corrections post into a new open shift.
  const cash = await account('ABM_CASH', 'PETTY_CASH', '100');
  const shift1 = (await call('POST', '/cash/shifts', actors.super, await blindOpening(actors.super, cash.id, '100'))).shift;
  await db.warehouse.upsert({ where: { name: 'Depósito principal' }, create: { name: 'Depósito principal' }, update: {} });
  const correctionSku = (await call('POST', '/products', actors.admin, { code: 'ABM_CORRECT', name: 'ABM correction product', unit: 'UNIT', price: '10', reason }, 201)).product;
  const saleInput = { lines: [{ skuId: correctionSku.id, quantity: '1' }], payments: [{ method: 'CASH', accountId: cash.id, amount: '10' }] };
  const quote = await call('POST', '/sales/quote', actors.super, saleInput);
  const sold = await call('POST', '/sales', actors.super, { ...saleInput, shiftId: shift1.id, quoteHash: quote.quoteHash, idempotencyKey: key() });
  const saleId = sold.sale.id, paymentId = sold.payment.id;
  const originalLines = await db.saleLine.findMany({ where: { saleId: BigInt(saleId) } });
  await call('POST', `/cash/shifts/${shift1.id}/closing`, actors.super, { idempotencyKey: key() }); // F1.2: cierre en dos pasos
  await call('POST', `/cash/shifts/${shift1.id}/close`, actors.super, { countedCash: '110', retainedCash: '110', idempotencyKey: key() });
  // F3.8 (decisión 1): el cierre cerró la sesión de quien abrió, empezó y confirmó (super) y las de Vendedor: se vuelve a ingresar.
  for (const name of ['super', 'seller']) { await call('GET', '/auth/me', actors[name], undefined, 401); actors[name] = await login(`abm_${name}`); }
  const closedSnapshot = await db.shift.findUniqueOrThrow({ where: { id: BigInt(shift1.id) } });
  // F1.2 (decisión de Agus): sin turno abierto la administración ya puede devolver efectivo; acá se devuelve con el turno siguiente abierto.
  const shift2 = (await call('POST', '/cash/shifts', actors.super, await blindOpening(actors.super, cash.id, '110'))).shift;
  // F1.5 (M-13, D-6): el cobro de un consumidor final no se revierte solo; se anula la venta, que lo revierte en el mismo paso.
  const reversal = { reason, idempotencyKey: key(), shiftId: shift2.id };
  await call('POST', `/payments/${paymentId}/reverse`, actors.seller, reversal, 403);
  assert.equal((await call('POST', `/payments/${paymentId}/reverse`, actors.super, reversal, 409)).code, 'CONSUMER_PAYMENT_NEEDS_CANCEL');
  const cancel = { reason, idempotencyKey: key(), shiftId: shift2.id };
  await call('POST', `/sales/${saleId}/cancel`, actors.seller, cancel, 403);
  const cancelled = await call('POST', `/sales/${saleId}/cancel`, actors.super, cancel);
  assert.deepEqual(cancelled.reversedPayments.map(p => [p.id, p.total, p.cash]), [[paymentId, '10.00', '10.00']]);
  assert.deepEqual(await call('POST', `/sales/${saleId}/cancel`, actors.super, cancel), cancelled);
  assert((await db.paymentReceipt.findUniqueOrThrow({ where: { id: BigInt(paymentId) } })).reversedAt, 'El cobro quedó revertido en la misma operación');
  assert.equal((await call('GET', `/sales/${saleId}`, actors.super)).sale.pending, '0.00');
  const secondCancel = await call('POST', `/sales/${saleId}/cancel`, actors.super, { reason, idempotencyKey: key() }, 409);
  assert.equal(secondCancel.code, 'SALE_ALREADY_CANCELLED');
  const canceledDebt = await db.collectible.findUniqueOrThrow({ where: { saleId: BigInt(saleId) } });
  assert(!(await call('GET', '/collections?number=' + encodeURIComponent(sold.sale.number), actors.super)).collectibles.some(c => c.id === String(canceledDebt.id)), 'Cancelled sale is absent from collectible options');
  const unavailable = await call('POST', '/payments', actors.super, { shiftId: shift2.id, idempotencyKey: key(), components: [{ method: 'CASH', accountId: cash.id, amount: '10' }], allocations: [{ collectibleId: String(canceledDebt.id), amount: '10' }] }, 400);
  assert.equal(unavailable.code, 'COLLECTIBLE_UNAVAILABLE');
  assert.equal((await db.sale.findUniqueOrThrow({ where: { id: BigInt(saleId) } })).total.toFixed(2), '10.00');
  assert.deepEqual(await db.saleLine.findMany({ where: { saleId: BigInt(saleId) } }), originalLines);
  assert.equal((await db.stockMovement.aggregate({ where: { skuId: BigInt(correctionSku.id) }, _sum: { quantity: true } }))._sum.quantity.toString(), '0');
  const correction = { shiftId: shift2.id, amount: '5', reason, idempotencyKey: key() };
  await call('POST', `/cash/shifts/${shift1.id}/corrections`, actors.seller, correction, 403);
  const corrected = await call('POST', `/cash/shifts/${shift1.id}/corrections`, actors.super, correction);
  assert.deepEqual(await call('POST', `/cash/shifts/${shift1.id}/corrections`, actors.super, correction), corrected);
  assert.deepEqual(await db.shift.findUniqueOrThrow({ where: { id: BigInt(shift1.id) } }), closedSnapshot);
  assert.equal((await call('GET', '/cash/shifts/current', actors.super)).shift.expectedCash, '105.00');
  assert.equal(await db.auditEvent.count({ where: { action: { in: ['sale.cancelled', 'payment.reversed', 'cash.shift.corrected'] }, reason } }), 3);
  const processor = await account('ABM_QR', 'PROCESSOR_PENDING', '0');
  async function qrSale() {
    const input = { lines: [{ skuId: correctionSku.id, quantity: '1' }], payments: [{ method: 'QR', accountId: processor.id, amount: '10', reference: key() }] };
    const q = await call('POST', '/sales/quote', actors.super, input);
    return call('POST', '/sales', actors.super, { ...input, shiftId: shift2.id, quoteHash: q.quoteHash, idempotencyKey: key() });
  }
  const qr = await qrSale();
  const qrReceipt = await db.paymentReceipt.findUniqueOrThrow({ where: { id: BigInt(qr.payment.id) }, include: { paymentComponent_receipt: true, paymentAllocation_receipt: true } });
  const qrItem = await db.processorItem.findUniqueOrThrow({ where: { componentId: qrReceipt.paymentComponent_receipt[0].id } });
  const deleteWithReceipt = await call('DELETE', `/accounts/${processor.id}`, actors.super, { reason, idempotencyKey: key() }, 409);
  assert.equal(deleteWithReceipt.code, 'ACCOUNT_HAS_LIVE_PAYMENTS');
  assert.equal((await db.account.findUniqueOrThrow({ where: { id: BigInt(processor.id) } })).deletedAt, null);
  // F1.5: anular la venta pagada con QR compensa el pendiente de Payway en el mismo paso.
  await call('POST', `/sales/${qr.sale.id}/cancel`, actors.super, { reason, idempotencyKey: key() });
  assert.equal((await call('GET', `/sales/${qr.sale.id}`, actors.super)).sale.pending, '0.00');
  assert.equal((await call('GET', '/accounts', actors.super)).accounts.find(a => a.id === processor.id).balance, '0.00');
  assert.equal((await db.paymentReceipt.findUniqueOrThrow({ where: { id: qrReceipt.id } })).total.toFixed(2), qrReceipt.total.toFixed(2));
  assert.deepEqual(await db.paymentAllocation.findMany({ where: { receiptId: qrReceipt.id } }), qrReceipt.paymentAllocation_receipt);
  assert.deepEqual(await db.processorItem.findUniqueOrThrow({ where: { id: qrItem.id } }), qrItem);
  // A real settlement reference freezes reversal even when the ledger still has funds.
  const settled = await qrSale();
  const component = await db.paymentComponent.findFirstOrThrow({ where: { receiptId: BigInt(settled.payment.id) } });
  const item = await db.processorItem.findUniqueOrThrow({ where: { componentId: component.id } });
  const settlement = await db.settlement.create({ data: { externalKey: key(), presentedOn: new Date(), creditedOn: new Date(), gross: '10', net: '10', accountId: BigInt(bank.id), settlementAllocation_settlement: { create: { itemId: item.id, gross: '10' } } } });
  const beforeSettledLedger = await db.accountMovement.findMany({ where: { componentId: component.id } });
  const denied = await call('POST', `/sales/${settled.sale.id}/cancel`, actors.super, { reason, idempotencyKey: key() }, 409);
  assert.equal(denied.code, 'PAYMENT_ALREADY_SETTLED');
  assert.equal((await db.sale.findUniqueOrThrow({ where: { id: BigInt(settled.sale.id) } })).cancelledAt, null, 'Nada a medias: la venta sigue vigente');
  assert.equal((await db.paymentReceipt.findUniqueOrThrow({ where: { id: BigInt(settled.payment.id) } })).reversedAt, null);
  assert.deepEqual(await db.accountMovement.findMany({ where: { componentId: component.id } }), beforeSettledLedger);
  assert.equal(await db.settlementAllocation.count({ where: { settlementId: settlement.id } }), 1);
  console.log('PASS: F1.5 one-step cancellation of a QR sale preserves original receipt/item/allocation, settled processor reversal is blocked atomically, repeated sale cancellation and collecting cancelled sales are rejected.');
  console.log('PASS: payment reversal, sale cancellation and closed-shift correction append compensating entries, preserve originals, respect roles, and replay idempotently.');
  console.log('PASS: BICA kind correction preserves opening and ledger, idempotency, operational freeze, all four ABM lifecycles, logical deletion preserving history, permissions and revoked sessions.');
} finally {
  await app.close();
  await db.$disconnect();
}
