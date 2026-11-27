import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { Prisma, type PrismaClient } from '@prisma/client';
import { buildApp } from '../src/app.js';
import { registerProducts, prismaProductsStore, type ProductsStore, type ProductsActor, type ProductSummary } from '../src/products.js';
import type { AuthStore, AuthUser } from '../src/auth/store.js';

const origin = 'https://indecia.test';
const token = 'a'.repeat(64); const csrf = 'b'.repeat(64);
const digest = createHash('sha256').update(token).digest('hex');
// F2.1: el listado y las escrituras leen el umbral general de vencimiento (`Parameter`); sin fila, vale 30.
const noParameter = { findUnique: async () => null };
// F2.3: el stock sale de stockOf, que mira si ya hay una apertura (`StockOpening`); en estos dobles, todavía no.
const noOpening = { findFirst: async () => null };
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
    async write(id, changes, _actor, remove) {
      const row = id === null ? { ...rows[0]!, id: String(rows.length + 1), barcodes: [], active: true } : rows.find(r => r.id === String(id));
      if (!row) return { kind: 'not-found' };
      if (changes.code && rows.some(r => r.id !== row.id && r.code === changes.code)) return { kind: 'conflict' };
      Object.assign(row, changes, remove ? { active: false } : {});
      if (id === null) rows.push(row);
      mutations++; return { kind: 'updated', product: row };
    },
    async list(query) {
      const selected = rows.filter(r => (!query.q || [r.name, r.code, ...r.barcodes].some(v => v.includes(query.q!))) && (!query.barcode || r.barcodes.includes(query.barcode)));
      return { products: selected.slice((query.page - 1) * query.pageSize, query.page * query.pageSize), total: selected.length };
    },
    async lots(id) {
      if (id !== 1n) return null;
      const lot = { id: '7', code: 'L-1', internal: false, origin: 'RECEIPT', expiresOn: '2026-12-01', receivedOn: '2026-11-01', balance: '3', state: 'ACTIVE', dateStatus: 'VALID' as const };
      return { lots: [Object.assign(lot, { unitCost: '850', sourceCost: 'private' })] };
    },
    async replaceBarcode(id, barcode) {
      const row = rows.find(r => r.id === String(id)); if (!row) return { kind: 'not-found' };
      if (barcode && rows.some(r => r.id !== String(id) && r.barcodes.includes(barcode))) return { kind: 'conflict' };
      row.barcodes = barcode ? [barcode] : []; mutations++; return { kind: 'updated', product: row };
    },
  };
  const authStore = { async findSession(hash: string) { return hash === digest ? { tokenHash: digest, csrfToken: csrf, id: 1n, createdAt: new Date(), lastSeenAt: new Date(), expiresAt: new Date(Date.now() + 60000), revokedAt: null, user } : null; } } as AuthStore;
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
    parameter: noParameter, stockOpening: noOpening, $transaction: (promises: Promise<unknown>[]) => Promise.all(promises),
  } as unknown as PrismaClient;
  const store = prismaProductsStore(database);
  await store.list({ page: 1, pageSize: 25 }, { id: 1n, role: { code: 'SELLER' } });
  await store.list({ page: 1, pageSize: 25 }, { id: 2n, role: { code: 'ADMIN' } });
  assert.equal('sourceCost' in selects[0]!, false); assert.equal(selects[1]!.sourceCost, true);
});

test('barcode lookup is exact, authenticated and never exposes seller cost', async () => {
  const { app, headers } = fixture('SELLER');
  try {
    assert.equal((await app.inject('/products?barcode=ABC-123')).statusCode, 401);
    const result = await app.inject({ url: '/products?barcode=ABC-123', headers });
    assert.equal(result.statusCode, 200);
    assert.equal(result.json().total, 1);
    assert.equal(result.json().products[0].id, '2');
    assert.equal('cost' in result.json().products[0], false);
    assert.equal((await app.inject({ url: '/products?barcode=ABC', headers })).json().total, 0);
    for (const barcode of ['has%20space', '%00', '', 'A'.repeat(101)]) assert.equal((await app.inject({ url: `/products?barcode=${barcode}`, headers })).statusCode, 400);
  } finally { await app.close(); }
});

test('exact barcode adds an equality predicate while keeping seller activity and deletion guards', async () => {
  let selection: Record<string, any> = {};
  const db = { sku: { findMany: async (options: Record<string, any>) => { selection = options; return []; }, count: async () => 0 }, parameter: noParameter, stockOpening: noOpening, $transaction: (promises: Promise<unknown>[]) => Promise.all(promises) } as unknown as PrismaClient;
  await prismaProductsStore(db).list({ page: 1, pageSize: 2, barcode: '00123' }, { id: 1n, role: { code: 'SELLER' } });
  assert.deepEqual(selection.where.barcode_sku, { some: { code: '00123' } });
  assert.equal(selection.where.deletedAt, null);
  assert.equal(selection.where.active, true);
  assert.deepEqual(selection.where.product, { active: true });
  assert.equal('sourceCost' in selection.select, false);
});

test('current inventory adds operational movements without changing precise imported stock', async () => {
  const row = { id: 1n, code: 'SYNTHETIC', unit: 'KG', sourceStock: { toString: () => '10.0005' }, product: { name: 'Synthetic stock', brandName: null, category: null }, barcode_sku: [], basePrice_sku: [{ amount: { toString: () => '100' } }] };
  const database = {
    sku: { findMany: async () => [row], count: async () => 1 },
    stockMovement: { groupBy: async () => [{ skuId: 1n, _sum: { quantity: { toString: () => '-0.125' } } }] },
    parameter: noParameter, stockOpening: noOpening, $transaction: (promises: Promise<unknown>[]) => Promise.all(promises),
  } as unknown as PrismaClient;
  const result = await prismaProductsStore(database).list({ page: 1, pageSize: 25 }, { id: 1n, role: { code: 'SELLER' } });
  assert.equal(result.products[0]?.sourceStock, '10.0005');
  assert.equal(result.products[0]?.stockAvailable, '9.8755');
  assert.equal('cost' in result.products[0]!, false);
});


test('product ABM requires manager permissions, typed data and audit reason', async () => {
  const manager = fixture('ADMIN'); const seller = fixture('SELLER');
  const create = { code: 'NEW', name: 'Producto nuevo', unit: 'KG', price: '123.456789', reason: 'Alta manual' };
  try {
    const call = (method: 'POST' | 'PATCH' | 'DELETE', url: string, payload: unknown) => manager.app.inject({ method, url, headers: manager.headers, payload });
    assert.equal((await seller.app.inject({ method: 'POST', url: '/products', headers: seller.headers, payload: create })).statusCode, 403);
    assert.equal((await seller.app.inject({ method: 'DELETE', url: '/products/1', headers: seller.headers, payload: { reason: 'Intento vendedor' } })).statusCode, 403);
    assert.equal((await call('POST', '/products', { ...create, sourceStock: '10' })).statusCode, 400);
    assert.equal((await call('POST', '/products', { ...create, price: 123 })).statusCode, 400);
    assert.equal((await call('POST', '/products', { ...create, reason: '   ' })).statusCode, 400);
    assert.equal((await call('POST', '/products', create)).statusCode, 201);
    assert.equal((await call('POST', '/products', create)).statusCode, 409);
    assert.equal((await call('PATCH', '/products/3/details', { name: 'Nombre corregido', reason: 'Corrección manual' })).json().product.name, 'Nombre corregido');
    assert.equal((await call('PATCH', '/products/3/details', { active: 'false', reason: 'Deshabilitar' })).statusCode, 400);
    assert.equal((await call('PATCH', '/products/3/details', { active: false, reason: 'Deshabilitar' })).json().product.active, false);
    assert.equal((await call('PATCH', '/products/3/details', { active: true, reason: 'Reactivar' })).json().product.active, true);
    assert.equal((await call('DELETE', '/products/3', { reason: 'Alta duplicada' })).statusCode, 200);
    assert.equal((await call('DELETE', '/products/999', { reason: 'No existe' })).statusCode, 404);
  } finally { await manager.app.close(); await seller.app.close(); }
});

test('product deletion keeps rows, prices and references while preventing reactivation', async () => {
  const original = { id: 1n, code: 'HIST', unit: 'UNIT', active: true, deletedAt: null as Date | null, productId: 2n, sourceStock: new Prisma.Decimal(0), product: { name: 'Histórico', brandName: null, category: null }, barcode_sku: [{ code: '001' }], basePrice_sku: [{ amount: new Prisma.Decimal('100') }] };
  const updates: unknown[] = []; const audits: { action: string }[] = [];
  const tx = {
    $queryRaw: async () => [], user: { findUnique: async () => ({ active: true, mustChangePassword: false, role: { code: 'ADMIN' } }) },
    sku: { findUnique: async () => original, update: async ({ data }: { data: Record<string, unknown> }) => { updates.push(data); Object.assign(original, data); }, findUniqueOrThrow: async () => original },
    auditEvent: { create: async ({ data }: { data: { action: string } }) => { audits.push(data); } },
    parameter: noParameter,
  };
  const db = { $transaction: async (work: (tx: unknown) => unknown) => work(tx) } as unknown as PrismaClient;
  const store = prismaProductsStore(db); const actor: ProductsActor = { id: 9n, role: { code: 'ADMIN' } };
  assert.equal((await store.write!(1n, { reason: 'Alta duplicada' }, actor, true)).kind, 'updated');
  assert.equal(original.active, false); assert(original.deletedAt instanceof Date); assert.equal(updates.length, 1); assert.equal(audits[0]?.action, 'product.deleted');
  assert.equal(original.basePrice_sku[0]?.amount.toString(), '100'); assert.equal(original.barcode_sku[0]?.code, '001');
  assert.equal((await store.write!(1n, { active: true, reason: 'No corresponde' }, actor)).kind, 'not-found');
});

test('unit changes with operational history are rejected before touching the product', async () => {
  let writes = 0;
  const before = { id: 1n, unit: 'KG', active: true, deletedAt: null, sourceStock: new Prisma.Decimal(0), productId: 2n, product: { name: 'Histórico' } };
  const tx = {
    $queryRaw: async () => [], user: { findUnique: async () => ({ active: true, mustChangePassword: false, role: { code: 'SUPERADMIN' } }) },
    sku: { findUnique: async () => before, update: async () => { writes++; } },
    stockMovement: { count: async () => 1 }, saleLine: { count: async () => 1 }, receiptLine: { count: async () => 0 }, stockOpening: { count: async () => 0 }, stockAdjustment: { count: async () => 0 }, lot: { count: async () => 0 },
  };
  const db = { $transaction: async (work: (tx: unknown) => unknown) => work(tx) } as unknown as PrismaClient;
  const result = await prismaProductsStore(db).write!(1n, { unit: 'UNIT', reason: 'Reclasificar' }, { id: 9n, role: { code: 'SUPERADMIN' } });
  assert.equal(result.kind, 'conflict'); assert.equal(writes, 0); assert.equal(before.unit, 'KG');
});

test('F2.3: GET /products/:id/lots pide sesión, valida el id, da 404 si no existe y nunca devuelve costos (RN-COM-04)', async () => {
  const { app, headers } = fixture('SELLER');
  try {
    assert.equal((await app.inject('/products/1/lots')).statusCode, 401);
    const response = await app.inject({ url: '/products/1/lots', headers });
    assert.equal(response.statusCode, 200); assert.equal(response.headers['cache-control'], 'no-store');
    assert.equal(response.json().lots[0].code, 'L-1');
    for (const forbidden of ['unitCost', 'sourceCost', 'cost', '850', 'private']) assert.equal(response.body.includes(forbidden), false, forbidden);
    assert.equal((await app.inject({ url: '/products/2/lots', headers })).statusCode, 404);
    assert.equal((await app.inject({ url: '/products/99999999999999999999/lots', headers })).statusCode, 400);
    assert.equal((await app.inject({ url: '/products/abc/lots', headers })).statusCode, 400);
  } finally { await app.close(); }
});
