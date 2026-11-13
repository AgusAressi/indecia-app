import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { createDatabase } from '../src/database.js';
import { prismaExpiryStore, NEAR_DAYS_PARAMETER } from '../src/inventory/expiry-store.js';
import { prismaProductsStore } from '../src/products.js';

// F2.1 contra MySQL de prueba (datos ficticios, todo dentro de una transacción que se revierte al final).
// Correr con EXPIRY_DB_TEST=1 y DATABASE_URL a una base local *_dev migrada.
test('MySQL: tipo y umbral por rubro, subrubro y producto, con herencia, auditoría, idempotencia y rubro obligatorio', { skip: process.env.EXPIRY_DB_TEST !== '1' }, async () => {
  const url = new URL(process.env.DATABASE_URL ?? '');
  assert.ok(['localhost', '127.0.0.1'].includes(url.hostname) && url.pathname.endsWith('_dev'), 'Solo base local *_dev');
  const db = createDatabase(), marker = `expiry-${randomUUID().slice(0, 12)}`, rollback = new Error('ROLLBACK_EXPIRY_FIXTURE');
  try {
    // La migración siembra el umbral general en 30 (D-86).
    assert.equal((await db.parameter.findUniqueOrThrow({ where: { key: NEAR_DAYS_PARAMETER } })).value, '30');
    await assert.rejects(db.$transaction(async tx => {
      const role = await tx.role.upsert({ where: { code: 'ADMIN' }, create: { code: 'ADMIN' }, update: {} });
      const user = await tx.user.create({ data: { login: marker, passwordHash: 'not-an-authentication-credential', roleId: role.id, mustChangePassword: false } });
      const actor = { id: user.id, role: { code: 'ADMIN' as const } };
      const rubro = await tx.category.create({ data: { name: `${marker} rubro`, expiryType: 'NORMAL' } });
      const subrubro = await tx.category.create({ data: { name: `${marker} subrubro`, parentId: rubro.id } });
      const sku = await tx.sku.create({ data: { code: marker, unit: 'UNIT', tracksStock: false, sourceStock: '0', product: { create: { name: 'Budín ficticio', categoryId: subrubro.id } }, basePrice_sku: { create: { amount: '100', validFrom: new Date(Date.now() - 60000) } } } });
      const scoped = new Proxy(tx, { get: (target, key) => key === '$transaction' ? (fn: ((client: typeof tx) => unknown) | Promise<unknown>[]) => Array.isArray(fn) ? Promise.all(fn) : fn(tx) : (target as never)[key] }) as unknown as PrismaClient;
      const store = prismaExpiryStore(scoped), products = prismaProductsStore(scoped);
      const productExpiry = async () => (await products.list({ page: 1, pageSize: 5, q: marker }, actor)).products[0]!.expiry!;

      // Sin nada propio: hereda el NORMAL del rubro y el general de 30 días.
      assert.deepEqual(await productExpiry(), { type: 'NORMAL', nearDays: 30, typeSource: 'CATEGORY', daysSource: 'DEFAULT', productType: null, productNearDays: null });

      // El rubro pasa a corto con 7 días: el producto lo hereda a través del subrubro.
      const input = { expiryType: 'SHORT' as const, nearExpiryDays: 7, reason: 'D-9 ficticia', idempotencyKey: `${marker}-a` };
      const first = await store.setCategory(String(rubro.id), input, actor);
      assert.equal(first.category.effective.type, 'SHORT'); assert.equal(first.category.effective.nearDays, 7);
      assert.deepEqual(await productExpiry(), { type: 'SHORT', nearDays: 7, typeSource: 'CATEGORY', daysSource: 'CATEGORY', productType: null, productNearDays: null });
      // Repetir con la misma clave no duplica; la misma clave con otro cuerpo da 409.
      assert.deepEqual(await store.setCategory(String(rubro.id), input, actor), JSON.parse(JSON.stringify(first)));
      await assert.rejects(store.setCategory(String(rubro.id), { ...input, nearExpiryDays: 8 }, actor), (e: { statusCode?: number; code?: string }) => e.statusCode === 409 && e.code === 'IDEMPOTENCY_CONFLICT');
      const audits = await tx.auditEvent.findMany({ where: { entity: 'Category', entityId: String(rubro.id) } });
      assert.equal(audits.length, 1);
      assert.equal(audits[0]!.reason, 'D-9 ficticia');
      assert.deepEqual(audits[0]!.changes, { from: { expiryType: 'NORMAL', nearExpiryDays: null }, to: { expiryType: 'SHORT', nearExpiryDays: 7 } });

      // D-85: el rubro no puede quedar sin tipo; el subrubro sí puede volver a heredar.
      await assert.rejects(store.setCategory(String(rubro.id), { expiryType: null, reason: 'Probar', idempotencyKey: `${marker}-b` }, actor), (e: { code?: string }) => e.code === 'EXPIRY_TYPE_REQUIRED');
      await store.setCategory(String(subrubro.id), { nearExpiryDays: 3, reason: 'Subrubro más corto', idempotencyKey: `${marker}-c` }, actor);
      assert.equal((await productExpiry()).daysSource, 'SUBCATEGORY');
      await store.setCategory(String(subrubro.id), { nearExpiryDays: null, reason: 'Vuelve a heredar', idempotencyKey: `${marker}-d` }, actor);
      assert.equal((await productExpiry()).nearDays, 7);

      // Excepción del producto (el id es el del SKU) y vuelta a heredar.
      const own = await store.setProduct(String(sku.id), { expiryType: 'NONE', nearExpiryDays: 5, reason: 'Este no vence', idempotencyKey: `${marker}-e` }, actor);
      // D-87: "no vence" ignora el umbral, aunque esté cargado.
      assert.deepEqual(own.product.effective, { type: 'NONE', nearDays: null, typeSource: 'PRODUCT', daysSource: null });
      assert.equal((await productExpiry()).productNearDays, 5);
      await store.setProduct(String(sku.id), { expiryType: null, nearExpiryDays: null, reason: 'Hereda de nuevo', idempotencyKey: `${marker}-f` }, actor);
      assert.equal((await productExpiry()).type, 'SHORT');
      assert.equal(await tx.auditEvent.count({ where: { action: 'product.expiry.updated', entityId: String(sku.id) } }), 2);
      await assert.rejects(store.setProduct('999999999999', { nearExpiryDays: 2, reason: 'No existe', idempotencyKey: `${marker}-g` }, actor), (e: { statusCode?: number }) => e.statusCode === 404);

      // La vendedora no pasa runOperation (inventory.manage), aunque llame al store directo.
      const sellerRole = await tx.role.upsert({ where: { code: 'SELLER' }, create: { code: 'SELLER' }, update: {} });
      const seller = await tx.user.create({ data: { login: `${marker}-v`, passwordHash: 'not-an-authentication-credential', roleId: sellerRole.id, mustChangePassword: false } });
      await assert.rejects(store.setCategory(String(rubro.id), { nearExpiryDays: 2, reason: 'Sin permiso', idempotencyKey: `${marker}-h` }, { id: seller.id, role: { code: 'SELLER' } }), (e: { statusCode?: number }) => e.statusCode === 403);

      // El listado de categorías incluye las dos, con lo propio y lo efectivo.
      const listed = (await store.categories()).categories.filter(c => c.name.startsWith(marker));
      assert.deepEqual(listed.map(c => [c.parentId === null, c.expiryType, c.effective.type]), [[true, 'SHORT', 'SHORT'], [false, null, 'SHORT']]);
      throw rollback;
    }, { timeout: 60000 }), error => error === rollback);
  } finally { await db.$disconnect(); }
});
