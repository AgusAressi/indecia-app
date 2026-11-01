import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { buildApp } from '../src/app.js';
import { registerProducts, prismaProductsStore, type ProductsStore, type ProductsActor, type ProductSummary } from '../src/products.js';
import type { AuthStore, AuthUser } from '../src/auth/store.js';

const origin = 'https://indecia.test';
const token = 'a'.repeat(64); const csrf = 'b'.repeat(64);
const digest = createHash('sha256').update(token).digest('hex');
function fixture(role: 'SUPERADMIN' | 'ADMIN' | 'SELLER') {
  const actor: ProductsActor = { id: 8n, role: { code: role } };
  const user: AuthUser = { ...actor, login: 'product-fixture', passwordHash: 'private', active: true, mustChangePassword: false };
  const rows: ProductSummary[] = [
    { id: '1', code: '001', name: 'Producto con nombre repetido', barcodes: [], brandName: null, category: 'Rubro / Subrubro', unit: 'PENDING', sourceStock: '-0.1234', price: '100.123456', cost: '50.5' },
    { id: '2', code: '002', name: 'Producto con nombre repetido', barcodes: ['ABC-123'], brandName: 'Marca de ejemplo', category: null, unit: 'PENDING', sourceStock: '2', price: '0', cost: '0' },
  ];
  Object.assign(rows[0]!, { rawImport: { private: true }, sourceCost: 'private', passwordHash: 'private' });
  let mutations = 0;
  const store: ProductsStore = {
    async list(query) {
      const selected = rows.filter(r => !query.q || [r.name, r.code, ...r.barcodes].some(v => v.includes(query.q!)));
      return { products: selected.slice((query.page - 1) * query.pageSize, query.page * query.pageSize), total: selected.length };
    },
    async replaceBarcode(id, barcode) {
      const row = rows.find(r => r.id === String(id)); if (!row) return { kind: 'not-found' };
      if (barcode && rows.some(r => r.id !== String(id) && r.barcodes.includes(barcode))) return { kind: 'conflict' };
      row.barcodes = barcode ? [barcode] : []; mutations++; return { kind: 'updated', product: row };
    },
  };
  const authStore = { async findSession(hash: string) { return hash === digest ? { tokenHash: digest, csrfToken: csrf, expiresAt: new Date(Date.now() + 60000), revokedAt: null, user } : null; } } as AuthStore;
  const app = buildApp({ checkDatabase: async () => {}, auth: { store: authStore, publicOrigin: origin, secureCookies: true } });
  registerProducts(app, { store, currentUser: () => actor });
  const headers = { origin, cookie: `indecia_session=${token}`, 'x-csrf-token': csrf };
  return { app, rows, headers, mutations: () => mutations };
}

test('product reads require authentication and seller responses omit all cost and raw fields', async () => {
  const { app, headers } = fixture('SELLER');
  try {
    assert.equal((await app.inject('/products')).statusCode, 401);
    const response = await app.inject({ url: '/products', headers });
    assert.equal(response.statusCode, 200); assert.equal(response.json().total, 2);
    assert.equal(response.headers['cache-control'], 'no-store');
    const first = response.json().products[0];
    assert.equal('cost' in first, false); assert.equal('sourceCost' in first, false);
    assert.equal(response.body.includes('rawImport'), false); assert.equal(response.body.includes('passwordHash'), false);
    assert.equal(first.unit, 'PENDING'); assert.equal(first.sourceStock, '-0.1234'); assert.equal(first.price, '100.123456');
    assert.equal(response.json().products[1].price, '0');
    assert.equal((await app.inject({ method: 'PATCH', url: '/products/1', headers, payload: { barcode: 'NEW' } })).statusCode, 403);
  } finally { await app.close(); }
});

test('admin catalog search/pagination includes costs without merging repeated descriptions', async () => {
  const { app, headers } = fixture('ADMIN');
  try {
    const all = await app.inject({ url: '/products', headers });
    assert.equal(all.json().total, 2); assert.equal(all.json().products[0].cost, '50.5');
    const page = await app.inject({ url: '/products?page=2&pageSize=1', headers });
    assert.equal(page.json().products[0].id, '2'); assert.equal(page.json().total, 2);
    const search = await app.inject({ url: '/products?q=ABC-123', headers });
    assert.equal(search.json().total, 1);
    assert.equal((await app.inject({ url: '/products?pageSize=101', headers })).statusCode, 400);
  } finally { await app.close(); }
});

test('manual barcode edits enforce Origin/CSRF, uniqueness and strict mutation scope', async () => {
  const { app, headers, rows, mutations } = fixture('SUPERADMIN');
  const patch = (body: unknown, id = '1', extra = {}) => app.inject({ method: 'PATCH', url: `/products/${id}`, headers: { ...headers, ...extra }, payload: body });
  try {
    assert.equal((await patch({ barcode: 'NEW' }, '1', { origin: 'https://wrong.test' })).statusCode, 403);
    assert.equal((await patch({ barcode: 'NEW' }, '1', { 'x-csrf-token': '' })).statusCode, 403);
    assert.equal((await patch({ barcode: 'ABC-123' })).statusCode, 409);
    assert.deepEqual(rows[0]!.barcodes, []); assert.deepEqual(rows[1]!.barcodes, ['ABC-123']);
    assert.equal((await patch({ barcode: 'new', unit: 'KG' })).statusCode, 400);
    assert.equal((await patch({ cost: '1' })).statusCode, 400);
    assert.equal((await patch({ barcode: 123 })).statusCode, 400);
    assert.equal((await patch({ barcode: 'has space' })).statusCode, 400);
    assert.equal((await patch({ barcode: 'has\u0000control' })).statusCode, 400);
    assert.equal((await patch({ barcode: 'A'.repeat(101) })).statusCode, 400);
    assert.equal((await patch({ barcode: 'new' }, '18446744073709551616')).statusCode, 400);
    const saved = await patch({ barcode: '  INTERNAL-42  ' });
    assert.equal(saved.statusCode, 200); assert.deepEqual(saved.json().product.barcodes, ['INTERNAL-42']);
    assert.equal((await patch({ barcode: '   ' })).statusCode, 200); assert.deepEqual(rows[0]!.barcodes, []);
    assert.equal((await patch({ barcode: 'new' }, '999')).statusCode, 404);
    assert.equal(mutations(), 2);
  } finally { await app.close(); }
});

test('seller ORM selection excludes sourceCost instead of merely hiding it in JSON', async () => {
  const selects: Record<string, unknown>[] = [];
  const database = {
    sku: {
      findMany: async (options: { select: Record<string, unknown> }) => { selects.push(options.select); return []; },
      count: async () => 0,
    },
    $transaction: (promises: Promise<unknown>[]) => Promise.all(promises),
  } as unknown as PrismaClient;
  const store = prismaProductsStore(database);
  await store.list({ page: 1, pageSize: 25 }, { id: 1n, role: { code: 'SELLER' } });
  await store.list({ page: 1, pageSize: 25 }, { id: 2n, role: { code: 'ADMIN' } });
  assert.equal('sourceCost' in selects[0]!, false); assert.equal(selects[1]!.sourceCost, true);
});

test('current inventory adds operational movements without changing precise imported stock', async () => {
  const row = { id: 1n, code: 'SYNTHETIC', unit: 'KG', sourceStock: { toString: () => '10.0005' }, product: { name: 'Synthetic stock', brandName: null, category: null }, barcode_sku: [], basePrice_sku: [{ amount: { toString: () => '100' } }] };
  const database = {
    sku: { findMany: async () => [row], count: async () => 1 },
    stockMovement: { groupBy: async () => [{ skuId: 1n, _sum: { quantity: { toString: () => '-0.125' } } }] },
    $transaction: (promises: Promise<unknown>[]) => Promise.all(promises),
  } as unknown as PrismaClient;
  const result = await prismaProductsStore(database).list({ page: 1, pageSize: 25 }, { id: 1n, role: { code: 'SELLER' } });
  assert.equal(result.products[0]?.sourceStock, '10.0005');
  assert.equal(result.products[0]?.stockAvailable, '9.8755');
  assert.equal('cost' in result.products[0]!, false);
});
