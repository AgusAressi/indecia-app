import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash, randomUUID } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { buildApp } from '../src/app.js';
import type { AuthStore } from '../src/auth/store.js';
import type { ProcurementStore } from '../src/procurement/index.js';
import { assertLineExpiry, receiptDateRule, internalLotCode, sellerReceiptDto, createReceipt, setLineCost, myReceipts, supplierOptions } from '../src/procurement/receipts.js';
import { createDatabase } from '../src/database.js';
import { businessDate } from '../src/commerce/calculation.js';

const code = (value: string) => (error: unknown) => (error as { code?: string }).code === value;

test('RF-VTO-02: fecha obligatoria salvo "no vence" y nunca anterior a hoy (CA-VTO-02a/b/c)', () => {
  assert.throws(() => assertLineExpiry('SHORT', null, '2026-11-13', 0, 'Budín ficticio'), (e: { code?: string; message?: string }) => e.code === 'EXPIRY_REQUIRED' && /Renglón 1 \(Budín ficticio\)/.test(e.message ?? ''));
  assert.throws(() => assertLineExpiry('NORMAL', null, '2026-11-13', 2, 'Arroz ficticio'), code('EXPIRY_REQUIRED'));
  assert.doesNotThrow(() => assertLineExpiry('NONE', null, '2026-11-13', 0, 'Sal ficticia'));
  assert.throws(() => assertLineExpiry('SHORT', '2026-11-12', '2026-11-13', 0, 'Yogur ficticio'), code('EXPIRY_PAST'));
  assert.doesNotThrow(() => assertLineExpiry('SHORT', '2026-11-13', '2026-11-13', 0, 'Yogur ficticio'));
  // "No vence" con fecha: se guarda, pero tampoco puede ser pasada.
  assert.throws(() => assertLineExpiry('NONE', '2026-01-01', '2026-11-13', 0, 'Sal ficticia'), code('EXPIRY_PAST'));
});

test('CA-VTO-02c con la fecha del local: a las 23:59 de Córdoba todavía es hoy; a las 00:00 ya es mañana', () => {
  // 02:59:59 UTC del 14/11 = 23:59:59 del 13/11 en Córdoba (UTC-3).
  const lateNight = businessDate(new Date('2026-11-14T02:59:59Z')), midnight = businessDate(new Date('2026-11-14T03:00:00Z'));
  assert.equal(lateNight, '2026-11-13'); assert.equal(midnight, '2026-11-14');
  assert.doesNotThrow(() => assertLineExpiry('SHORT', '2026-11-13', lateNight, 0, 'Yogur ficticio'));
  assert.throws(() => assertLineExpiry('SHORT', '2026-11-13', midnight, 0, 'Yogur ficticio'), code('EXPIRY_PAST'));
});

test('D-95: fecha de recepción por rol (vendedora hoy o ayer con motivo; A y S cualquier pasada con motivo; nunca futura)', () => {
  const today = '2026-11-16';
  assert.deepEqual(receiptDateRule(today, 'SELLER', undefined, today), { backdated: false });
  assert.throws(() => receiptDateRule('2026-11-15', 'SELLER', undefined, today), code('RECEIPT_DATE_REASON_REQUIRED'));
  assert.deepEqual(receiptDateRule('2026-11-15', 'SELLER', 'Llegó ayer a la tarde', today), { backdated: true });
  assert.throws(() => receiptDateRule('2026-11-14', 'SELLER', 'Dos días atrás', today), (e: { statusCode?: number; code?: string }) => e.statusCode === 403 && e.code === 'RECEIPT_DATE_NOT_ALLOWED');
  assert.deepEqual(receiptDateRule('2020-01-01', 'ADMIN', 'Carga atrasada', today), { backdated: true });
  assert.throws(() => receiptDateRule('2026-10-01', 'SUPERADMIN', '', today), code('RECEIPT_DATE_REASON_REQUIRED'));
  for (const role of ['SELLER', 'ADMIN']) assert.throws(() => receiptDateRule('2026-11-17', role, 'Futura', today), code('FUTURE_RECEIPT'));
  // El 1 de un mes, "ayer" es el último día del mes anterior.
  assert.deepEqual(receiptDateRule('2026-11-30', 'SELLER', 'Fin de mes', '2026-12-01'), { backdated: true });
});

test('lote interno: INT-AAAAMMDD-NNNNNN, sin cortar números largos', () => {
  assert.equal(internalLotCode('2026-11-13', 123n), 'INT-20261113-000123');
  assert.equal(internalLotCode('2026-11-13', 12345678n), 'INT-20261113-12345678');
});

test('RN-COM-04 / CP-SEG-01: el DTO de la vendedora no tiene costo, documento ni marca de costo pendiente', () => {
  const full = { id: '1', supplierId: '2', supplierName: 'Proveedor ficticio', reference: 'R-1', receivedAt: 'x', receivedOn: '2026-11-13', confirmed: true, cancelledAt: null,
    purchaseDocumentId: '9', purchaseDocumentReference: 'FC-9', pendingCost: true,
    lines: [{ id: '3', skuId: '4', code: 'C', name: 'Budín', unit: 'UNIT', quantity: '12', unitCost: '100', lotCode: null, internalLotCode: 'INT-20261113-000001', expiresOn: '2026-11-20', pendingCost: false }] };
  const seller = sellerReceiptDto(full as never);
  const json = JSON.stringify(seller);
  for (const forbidden of ['unitCost', 'purchaseDocument', 'pendingCost', '"100"', 'FC-9']) assert.equal(json.includes(forbidden), false, forbidden);
  assert.equal(seller.lines[0]!.internalLotCode, 'INT-20261113-000001');
});

function routes(role: 'ADMIN' | 'SELLER') {
  const token = 'e'.repeat(64), tokenHash = createHash('sha256').update(token).digest('hex'), csrf = 'f'.repeat(64);
  const user = { id: 1n, login: 'f22_fixture', active: true, passwordHash: 'unused', mustChangePassword: false, role: { code: role } };
  const auth = { findSession: async (h: string) => h === tokenHash ? { tokenHash, csrfToken: csrf, id: 1n, createdAt: new Date(), lastSeenAt: new Date(), expiresAt: new Date(Date.now() + 60000), revokedAt: null, user } : null } as unknown as AuthStore;
  const calls: string[] = [];
  const store = new Proxy({}, { get: (_t, name) => async () => { calls.push(String(name)); return { ok: true }; } }) as ProcurementStore;
  const app = buildApp({ checkDatabase: async () => {}, auth: { store: auth, publicOrigin: 'https://indecia.test', secureCookies: true }, procurement: store });
  return { app, calls, headers: { origin: 'https://indecia.test', cookie: `indecia_session=${token}`, 'x-csrf-token': csrf } };
}
const receipt = { supplierId: '1', reference: 'R-1', receivedOn: '2026-11-02', lines: [{ skuId: '1', quantity: '12', lotCode: 'L1', expiresOn: '2026-12-01' }], idempotencyKey: 'f22-receipt-0001' };

test('F2.2: la vendedora recibe, ve lo suyo y los proveedores (solo nombres); el resto de compras sigue cerrado', async () => {
  const seller = routes('SELLER');
  try {
    assert.equal((await seller.app.inject({ method: 'POST', url: '/procurement/receipts', headers: seller.headers, payload: receipt })).statusCode, 201);
    assert.equal((await seller.app.inject({ url: '/procurement/receipts/mine', headers: seller.headers })).statusCode, 200);
    assert.equal((await seller.app.inject({ url: '/procurement/suppliers/options', headers: seller.headers })).statusCode, 200);
    for (const url of ['/procurement/receipts', '/procurement/receipts?pendingCost=true', '/procurement/suppliers', '/procurement/documents']) assert.equal((await seller.app.inject({ url, headers: seller.headers })).statusCode, 403, url);
    assert.equal((await seller.app.inject({ method: 'PATCH', url: '/procurement/receipts/1/lines/1/cost', headers: seller.headers, payload: { unitCost: '10', reason: 'Costo', idempotencyKey: 'f22-cost-0001' } })).statusCode, 403);
    assert.equal((await seller.app.inject({ method: 'POST', url: '/procurement/receipts/1/cancel', headers: seller.headers, payload: { reason: 'Anular', idempotencyKey: 'f22-cancel-0001' } })).statusCode, 403);
    assert.deepEqual(seller.calls, ['createReceipt', 'myReceipts', 'supplierOptions']);
  } finally { await seller.app.close(); }
});

test('F2.2: el cuerpo de la recepción y del costo se valida estricto', async () => {
  const admin = routes('ADMIN');
  try {
    const bad: [string, string, unknown][] = [
      ['POST', '/procurement/receipts', { ...receipt, noReference: 'true' }],
      ['POST', '/procurement/receipts', { ...receipt, lines: [{ ...receipt.lines[0], unitCost: 10 }] }],
      ['POST', '/procurement/receipts', { ...receipt, lines: [{ ...receipt.lines[0], internalCode: 'INT-X' }] }],
      ['POST', '/procurement/receipts', { ...receipt, authorId: '2' }],
      ['PATCH', '/procurement/receipts/1/lines/1/cost', { unitCost: 10, reason: 'Costo', idempotencyKey: 'f22-cost-0002' }],
      ['PATCH', '/procurement/receipts/1/lines/1/cost', { unitCost: '10', reason: 'Costo', idempotencyKey: 'f22-cost-0003', receiptId: '2' }],
    ];
    for (const [method, url, payload] of bad) assert.equal((await admin.app.inject({ method: method as 'POST', url, headers: admin.headers, payload: payload as object })).statusCode, 400, JSON.stringify(payload));
    assert.equal(admin.calls.length, 0);
    assert.equal((await admin.app.inject({ method: 'POST', url: '/procurement/receipts', headers: admin.headers, payload: { ...receipt, reference: null, noReference: true } })).statusCode, 201);
  } finally { await admin.app.close(); }
});

// MySQL de prueba (datos ficticios, todo dentro de una transacción que se revierte). RECEIPT_DB_TEST=1 y una base local *_dev.
test('MySQL: CA-COM-08, costo pendiente, lote interno, fecha obligatoria, sin remito, idempotencia y nada a medias', { skip: process.env.RECEIPT_DB_TEST !== '1' }, async () => {
  const url = new URL(process.env.DATABASE_URL ?? '');
  assert.ok(['localhost', '127.0.0.1'].includes(url.hostname) && url.pathname.endsWith('_dev'), 'Solo base local *_dev');
  const db = createDatabase(), marker = `f22-${randomUUID().slice(0, 12)}`, rollback = new Error('ROLLBACK_F22');
  try {
    await assert.rejects(db.$transaction(async tx => {
      const role = (code: string) => tx.role.upsert({ where: { code }, create: { code }, update: {} });
      const admin = await tx.user.create({ data: { login: `${marker}-a`, passwordHash: 'not-an-authentication-credential', roleId: (await role('ADMIN')).id, mustChangePassword: false } });
      const vend = await tx.user.create({ data: { login: `${marker}-v`, passwordHash: 'not-an-authentication-credential', roleId: (await role('SELLER')).id, mustChangePassword: false } });
      const A = { id: admin.id, role: { code: 'ADMIN' as const } }, V = { id: vend.id, role: { code: 'SELLER' as const } };
      const supplier = await tx.supplier.create({ data: { person: { create: { name: `${marker} proveedor` } } } });
      const corto = await tx.category.create({ data: { name: `${marker} panificados`, expiryType: 'SHORT' } });
      const noVence = await tx.category.create({ data: { name: `${marker} sal`, expiryType: 'NONE' } });
      const budin = await tx.sku.create({ data: { code: `${marker}-b`, unit: 'UNIT', tracksStock: true, sourceStock: '0', product: { create: { name: 'Budín ficticio', categoryId: corto.id } } } });
      const sal = await tx.sku.create({ data: { code: `${marker}-s`, unit: 'UNIT', tracksStock: true, sourceStock: '0', product: { create: { name: 'Sal ficticia', categoryId: noVence.id } } } });
      const scoped = new Proxy(tx, { get: (target, key) => key === '$transaction' ? (fn: ((client: typeof tx) => unknown) | Promise<unknown>[]) => Array.isArray(fn) ? Promise.all(fn) : fn(tx) : (target as never)[key] }) as unknown as PrismaClient;
      const today = businessDate();
      const base = { supplierId: String(supplier.id), receivedOn: today, reason: 'Recepción ficticia' };

      // CA-VTO-02a: corto sin fecha no se confirma, y no queda nada a medias.
      const lotsBefore = await tx.lot.count();
      await assert.rejects(createReceipt(scoped, { ...base, reference: `${marker}-R0`, idempotencyKey: `${marker}-0`, lines: [{ skuId: String(sal.id), quantity: '1' }, { skuId: String(budin.id), quantity: '10' }] }, V), code('EXPIRY_REQUIRED'));
      assert.equal(await tx.lot.count(), lotsBefore);

      // CA-COM-08: la vendedora recibe 12 u. con lote y fecha; queda sin costo y pendiente; la respuesta no trae costo.
      const input = { ...base, reference: `${marker}-R1`, idempotencyKey: `${marker}-1`, lines: [{ skuId: String(budin.id), quantity: '12', lotCode: 'L-123', expiresOn: today }, { skuId: String(sal.id), quantity: '5' }] };
      const first: any = await createReceipt(scoped, input, V);
      assert.equal(JSON.stringify(first).includes('unitCost'), false);
      assert.deepEqual(await createReceipt(scoped, input, V), JSON.parse(JSON.stringify(first)));
      const receiptId = BigInt(first.receipt.id);
      const lines = await tx.receiptLine.findMany({ where: { receiptId }, include: { lot: true }, orderBy: { position: 'asc' } });
      assert.equal(lines.length, 2); assert.ok(lines.every(line => line.unitCost === null));
      assert.equal(lines[0]!.lot!.supplierCode, 'L-123'); assert.equal(lines[0]!.lot!.internalCode, null);
      assert.equal(lines[1]!.lot!.internalCode, internalLotCode(today, lines[1]!.lotId!));
      assert.equal(lines[1]!.lot!.expiresOn, null);
      assert.equal(await tx.stockMovement.count({ where: { receiptLine: { receiptId } } }), 2);
      // D-95: la vendedora no puede ir más atrás que ayer; ayer, solo con motivo. D-97: hoy, sin motivo.
      const twoDaysAgo = new Date(new Date(`${today}T12:00:00Z`).getTime() - 2 * 86_400_000).toISOString().slice(0, 10);
      const dayBefore = new Date(new Date(`${today}T12:00:00Z`).getTime() - 86_400_000).toISOString().slice(0, 10);
      await assert.rejects(createReceipt(scoped, { supplierId: String(supplier.id), reference: `${marker}-D2`, receivedOn: twoDaysAgo, reason: 'Muy atrás', idempotencyKey: `${marker}-d2`, lines: [{ skuId: String(sal.id), quantity: '1' }] }, V), code('RECEIPT_DATE_NOT_ALLOWED'));
      await assert.rejects(createReceipt(scoped, { supplierId: String(supplier.id), reference: `${marker}-D1`, receivedOn: dayBefore, idempotencyKey: `${marker}-d1`, lines: [{ skuId: String(sal.id), quantity: '1' }] }, V), code('RECEIPT_DATE_REASON_REQUIRED'));
      await createReceipt(scoped, { supplierId: String(supplier.id), reference: `${marker}-D0`, receivedOn: today, idempotencyKey: `${marker}-d0`, lines: [{ skuId: String(sal.id), quantity: '1' }] }, V);
      const noReason = await tx.auditEvent.findFirstOrThrow({ where: { action: 'receipt.created', changes: { path: '$.reference', equals: `${marker}-D0` } } });
      assert.equal(noReason.reason, null);
      // `seguridad` H-1: confirmada hoy sin motivo y reintentada después de medianoche con la misma clave, devuelve lo
      // mismo y no duplica (la regla de fecha corre solo la primera vez, dentro de la operación).
      const lateInput = { supplierId: String(supplier.id), reference: null, noReference: true, receivedOn: today, idempotencyKey: `${marker}-late`, lines: [{ skuId: String(sal.id), quantity: '2' }] };
      const late: any = await createReceipt(scoped, lateInput, V, today);
      const tomorrow = new Date(new Date(`${today}T12:00:00Z`).getTime() + 86_400_000).toISOString().slice(0, 10);
      const dayAfter = new Date(new Date(`${today}T12:00:00Z`).getTime() + 2 * 86_400_000).toISOString().slice(0, 10);
      assert.deepEqual(await createReceipt(scoped, lateInput, V, tomorrow), JSON.parse(JSON.stringify(late)));
      assert.deepEqual(await createReceipt(scoped, lateInput, V, dayAfter), JSON.parse(JSON.stringify(late)));
      assert.equal(await tx.receipt.count({ where: { id: BigInt(late.receipt.id) } }), 1);
      assert.equal(await tx.auditEvent.count({ where: { action: 'receipt.created', entityId: late.receipt.id } }), 1);
      // La vendedora no manda costo ni factura.
      await assert.rejects(createReceipt(scoped, { ...input, idempotencyKey: `${marker}-2`, reference: `${marker}-R2`, lines: [{ skuId: String(sal.id), quantity: '1', unitCost: '5' }] }, V), code('COST_NOT_ALLOWED'));
      // Lo de hoy de la vendedora, sin costos; los proveedores, solo id y nombre.
      const mine = await myReceipts(scoped, V);
      assert.equal(mine.receipts.length, 3); assert.equal(JSON.stringify(mine).includes('unitCost'), false);
      const options = (await supplierOptions(scoped)).suppliers.find(s => s.id === String(supplier.id));
      assert.deepEqual(options, { id: String(supplier.id), name: `${marker} proveedor` });

      // D-93: sin remito, dos veces el mismo día; cada una con su clave.
      for (const n of [3, 4]) await createReceipt(scoped, { ...base, reference: null, noReference: true, idempotencyKey: `${marker}-${n}`, lines: [{ skuId: String(sal.id), quantity: '1' }] }, A);
      assert.equal(await tx.receipt.count({ where: { supplierId: supplier.id, reference: null } }), 3); // las dos de A y la del reintento de medianoche
      await assert.rejects(createReceipt(scoped, { ...base, idempotencyKey: `${marker}-5`, lines: [{ skuId: String(sal.id), quantity: '1' }] }, A), code('INVALID_RECEIPT'));
      // CA-VTO-02c: fecha de ayer.
      const yesterday = new Date(new Date(`${today}T12:00:00Z`).getTime() - 86_400_000).toISOString().slice(0, 10);
      await assert.rejects(createReceipt(scoped, { ...base, reference: `${marker}-R6`, idempotencyKey: `${marker}-6`, lines: [{ skuId: String(budin.id), quantity: '1', expiresOn: yesterday }] }, A), code('EXPIRY_PAST'));

      // D-14: administración carga el costo pendiente; auditado, idempotente, una sola vez; la vendedora no puede.
      const cost = { unitCost: '850.5', reason: 'Factura recibida', idempotencyKey: `${marker}-c1` };
      await assert.rejects(setLineCost(scoped, String(receiptId), String(lines[0]!.id), { ...cost, idempotencyKey: `${marker}-cv` }, V), (e: { statusCode?: number }) => e.statusCode === 403);
      const withCost: any = await setLineCost(scoped, String(receiptId), String(lines[0]!.id), cost, A);
      assert.equal(withCost.receipt.lines[0].unitCost, '850.5'); assert.equal(withCost.receipt.pendingCost, true);
      assert.deepEqual(await setLineCost(scoped, String(receiptId), String(lines[0]!.id), cost, A), JSON.parse(JSON.stringify(withCost)));
      await assert.rejects(setLineCost(scoped, String(receiptId), String(lines[0]!.id), { ...cost, idempotencyKey: `${marker}-c2` }, A), code('COST_ALREADY_SET'));
      await assert.rejects(setLineCost(scoped, String(receiptId), String(lines[0]!.id + 999n), { ...cost, idempotencyKey: `${marker}-c3` }, A), code('RECEIPT_LINE_NOT_FOUND'));
      assert.equal(await tx.auditEvent.count({ where: { action: 'receipt.cost.set', entityId: String(lines[0]!.id) } }), 1);
      // La auditoría del alta no guarda costos.
      const created = await tx.auditEvent.findFirstOrThrow({ where: { action: 'receipt.created', entityId: String(receiptId) } });
      assert.equal((created.changes as { pendingCostLines: number }).pendingCostLines, 2);
      throw rollback;
    }, { timeout: 60000 }), error => error === rollback);
  } finally { await db.$disconnect(); }
});
