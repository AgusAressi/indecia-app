import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { buildApp } from '../src/app.js';
import { registerExpiry, expiryChanges, type ExpiryStore, type ExpiryInput } from '../src/inventory/expiry-store.js';
import { productDto, type ProductSummary } from '../src/products.js';
import type { AuthStore, AuthUser } from '../src/auth/store.js';

const origin = 'https://indecia.test';
const token = 'c'.repeat(64); const csrf = 'd'.repeat(64);
const digest = createHash('sha256').update(token).digest('hex');
const effective = { type: 'NORMAL' as const, nearDays: 30, typeSource: 'CATEGORY' as const, daysSource: 'DEFAULT' as const };

function fixture(role: 'SUPERADMIN' | 'ADMIN' | 'SELLER') {
  const actor = { id: 9n, role: { code: role } };
  const user: AuthUser = { ...actor, login: 'expiry-fixture', passwordHash: 'private', active: true, mustChangePassword: false };
  const calls: { kind: string; id: string; input: ExpiryInput }[] = [];
  const store: ExpiryStore = {
    async categories() { return { categories: [{ id: '1', name: 'Rubro ficticio', parentId: null, expiryType: 'NORMAL', nearExpiryDays: null, effective }], generalNearDays: 30 }; },
    async setCategory(id, input) { calls.push({ kind: 'category', id, input }); return { category: { id, name: 'Rubro ficticio', parentId: null, expiryType: input.expiryType ?? 'NORMAL', nearExpiryDays: input.nearExpiryDays ?? null, effective } }; },
    async setProduct(id, input) { calls.push({ kind: 'product', id, input }); return { product: { id, expiryType: input.expiryType ?? null, nearExpiryDays: input.nearExpiryDays ?? null, effective } }; },
  };
  const authStore = { async findSession(hash: string) { return hash === digest ? { tokenHash: digest, csrfToken: csrf, id: 1n, createdAt: new Date(), lastSeenAt: new Date(), expiresAt: new Date(Date.now() + 60000), revokedAt: null, user } : null; } } as AuthStore;
  const app = buildApp({ checkDatabase: async () => {}, auth: { store: authStore, publicOrigin: origin, secureCookies: true } });
  registerExpiry(app, { store, currentUser: () => actor });
  const headers = { origin, cookie: `indecia_session=${token}`, 'x-csrf-token': csrf };
  return { app, headers, calls };
}
const body = { expiryType: 'SHORT', nearExpiryDays: 7, reason: 'Pedido de la dueña', idempotencyKey: 'expiry-key-0001' };

test('F2.1: la vendedora no ve ni cambia la configuración de vencimientos (403, sin tocar el store)', async () => {
  const { app, headers, calls } = fixture('SELLER');
  try {
    assert.equal((await app.inject({ url: '/catalog/categories', headers })).statusCode, 403);
    assert.equal((await app.inject({ method: 'PATCH', url: '/catalog/categories/1/expiry', headers, payload: body })).statusCode, 403);
    assert.equal((await app.inject({ method: 'PATCH', url: '/products/1/expiry', headers, payload: body })).statusCode, 403);
    assert.equal(calls.length, 0);
  } finally { await app.close(); }
});

test('F2.1: administración lee y cambia; sin sesión da 401; la respuesta no se guarda en caché', async () => {
  const { app, headers, calls } = fixture('ADMIN');
  try {
    assert.equal((await app.inject({ url: '/catalog/categories' })).statusCode, 401);
    const list = await app.inject({ url: '/catalog/categories', headers });
    assert.equal(list.statusCode, 200); assert.equal(list.headers['cache-control'], 'no-store');
    assert.equal(list.json().generalNearDays, 30);
    const category = await app.inject({ method: 'PATCH', url: '/catalog/categories/1/expiry', headers, payload: body });
    assert.equal(category.statusCode, 200); assert.equal(category.json().category.expiryType, 'SHORT');
    const product = await app.inject({ method: 'PATCH', url: '/products/5/expiry', headers, payload: { nearExpiryDays: null, reason: 'Vuelve a heredar', idempotencyKey: 'expiry-key-0002' } });
    assert.equal(product.statusCode, 200);
    assert.deepEqual(calls.map(c => [c.kind, c.id]), [['category', '1'], ['product', '5']]);
  } finally { await app.close(); }
});

test('F2.1: el cuerpo se valida estricto (campos de más, tipos, rango, motivo y clave)', async () => {
  const { app, headers, calls } = fixture('SUPERADMIN');
  try {
    const bad = [
      { ...body, extra: true },
      { ...body, expiryType: 'NUNCA' },
      { ...body, nearExpiryDays: 0 },
      { ...body, nearExpiryDays: 366 },
      { ...body, nearExpiryDays: 1.5 },
      { ...body, nearExpiryDays: '7' },
      { ...body, reason: 'no' },
      { expiryType: 'SHORT', reason: 'Motivo válido' },
      { reason: 'Motivo válido', idempotencyKey: 'expiry-key-0003' },
    ];
    for (const payload of bad) assert.equal((await app.inject({ method: 'PATCH', url: '/catalog/categories/1/expiry', headers, payload })).statusCode, 400, JSON.stringify(payload));
    assert.equal((await app.inject({ method: 'PATCH', url: '/catalog/categories/0/expiry', headers, payload: body })).statusCode, 400);
    assert.equal(calls.length, 0);
  } finally { await app.close(); }
});

test('F2.1: expiryChanges valida igual que el esquema, por si el store se llama desde otro lado', () => {
  assert.deepEqual(expiryChanges({ expiryType: null, reason: '  Hereda  ', idempotencyKey: 'x' }), { reason: 'Hereda', data: { expiryType: null } });
  assert.throws(() => expiryChanges({ reason: 'Sin cambios', idempotencyKey: 'x' }), /Indicá qué cambia/);
  assert.throws(() => expiryChanges({ nearExpiryDays: 400, reason: 'Fuera de rango', idempotencyKey: 'x' }), /de 1 a 365/);
  assert.throws(() => expiryChanges({ expiryType: 'NONE', reason: 'x', idempotencyKey: 'x' }), /motivo/);
});

test('F2.1: el producto lleva el vencimiento efectivo también para la vendedora, sin costo', () => {
  const row: ProductSummary = { id: '1', code: '001', name: 'Budín ficticio', barcodes: [], brandName: null, category: 'Panificados / Budines', unit: 'UNIT', sourceStock: '1', price: '10', cost: '5',
    expiry: { type: 'SHORT', nearDays: 7, typeSource: 'CATEGORY', daysSource: 'SUBCATEGORY', productType: null, productNearDays: null } };
  const seller = productDto(row, { id: 1n, role: { code: 'SELLER' } });
  assert.equal('cost' in seller, false);
  assert.deepEqual(seller.expiry, row.expiry);
});
