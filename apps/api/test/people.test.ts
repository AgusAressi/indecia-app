import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { buildApp } from '../src/app.js';
import { registerPeople, type PeopleStore, type PeopleActor, type PersonRecord, type ContactPatch } from '../src/people.js';
import type { AuthStore, AuthUser } from '../src/auth/store.js';

const origin = 'https://indecia.test';
const token = 'a'.repeat(64);
const csrf = 'b'.repeat(64);
const tokenHash = createHash('sha256').update(token).digest('hex');
function fixture(role: 'SUPERADMIN' | 'ADMIN' | 'SELLER') {
  const actor: PeopleActor = { id: 9n, role: { code: role } };
  const authUser: AuthUser = { ...actor, login: 'fixture', passwordHash: 'not-returned', active: true, mustChangePassword: false };
  const records: PersonRecord[] = [
    { id: 1n, name: 'Cliente de prueba', document: '12345678', email: null, phone: '123', active: true, customer_person: { id: 1n }, supplier_person: null },
    { id: 2n, name: 'Proveedor de prueba', document: null, email: 'shared@example.test', phone: null, active: true, customer_person: null, supplier_person: { id: 1n } },
    { id: 3n, name: 'Persona con ambos perfiles', document: null, email: 'shared@example.test', phone: null, active: true, customer_person: { id: 2n }, supplier_person: { id: 2n } },
  ];
  Object.assign(records[0]!, { rawImport: { private: true }, balance: 999, passwordHash: 'private' });
  let mutations = 0;
  const store: PeopleStore = {
    async list(query, user) {
      const visible = records.filter(p => (user.role.code !== 'SELLER' || p.customer_person) && (query.kind !== 'customer' || p.customer_person) && (query.kind !== 'supplier' || p.supplier_person) && (!query.q || [p.name, p.document, p.email, p.phone].some(v => v?.toLowerCase().includes(query.q!.toLowerCase()))));
      return { total: visible.length, people: visible.slice((query.page - 1) * query.pageSize, query.page * query.pageSize) };
    },
    async patch(id, changes, user) {
      const row = records.find(p => p.id === id && (user.role.code !== 'SELLER' || p.customer_person));
      if (!row) return null;
      Object.assign(row, changes); mutations++; return row;
    },
  };
  const authStore = {
    async findSession(digest: string) { return digest === tokenHash ? { tokenHash, csrfToken: csrf, expiresAt: new Date(Date.now() + 60000), revokedAt: null, user: authUser } : null; },
  } as AuthStore;
  const app = buildApp({ checkDatabase: async () => {}, auth: { store: authStore, publicOrigin: origin, secureCookies: true } });
  registerPeople(app, { store, currentUser: () => actor });
  const headers = { origin, cookie: `indecia_session=${token}`, 'x-csrf-token': csrf };
  return { app, headers, records, mutations: () => mutations };
}

test('people endpoints require session and protect mutations with Origin and CSRF', async () => {
  const { app, headers, mutations } = fixture('ADMIN');
  try {
    assert.equal((await app.inject('/people')).statusCode, 401);
    assert.equal((await app.inject({ method: 'PATCH', url: '/people/1', headers: { cookie: headers.cookie, origin }, payload: { email: 'valid@example.test' } })).statusCode, 403);
    assert.equal((await app.inject({ method: 'PATCH', url: '/people/1', headers: { ...headers, origin: 'https://wrong.test' }, payload: { email: 'valid@example.test' } })).statusCode, 403);
    assert.equal(mutations(), 0);
  } finally { await app.close(); }
});

test('seller lists only customer profiles and cannot edit supplier-only people by ID', async () => {
  const { app, headers } = fixture('SELLER');
  try {
    const response = await app.inject({ url: '/people', headers });
    assert.equal(response.statusCode, 200);
    assert.equal(response.json().total, 2);
    assert.deepEqual(response.json().people.map((p: { id: string }) => p.id), ['1', '3']);
    const forgedFilter = await app.inject({ url: '/people?kind=supplier', headers });
    assert.deepEqual(forgedFilter.json().people.map((p: { id: string }) => p.id), ['3']);
    assert.equal((await app.inject({ method: 'PATCH', url: '/people/2', headers, payload: { email: 'supplier@example.test' } })).statusCode, 404);
    const allowed = await app.inject({ method: 'PATCH', url: '/people/1', headers, payload: { email: 'customer@example.test' } });
    assert.equal(allowed.statusCode, 200);
    assert.equal(allowed.json().person.email, 'customer@example.test');
  } finally { await app.close(); }
});

test('admin listing paginates/searches contacts without leaking balances, raw imports or authentication', async () => {
  const { app, headers } = fixture('ADMIN');
  try {
    const all = await app.inject({ url: '/people', headers });
    assert.equal(all.json().total, 3);
    assert.equal(all.headers['cache-control'], 'no-store');
    assert.deepEqual(Object.keys(all.json().people[0]).sort(), ['id', 'name', 'document', 'email', 'phone', 'active', 'isCustomer', 'isSupplier'].sort());
    assert.equal(all.body.includes('rawImport'), false); assert.equal(all.body.includes('passwordHash'), false); assert.equal(all.body.includes('balance'), false);
    const page = await app.inject({ url: '/people?page=2&pageSize=1', headers });
    assert.equal(page.json().total, 3); assert.equal(page.json().page, 2); assert.equal(page.json().people.length, 1);
    const search = await app.inject({ url: '/people?q=shared%40example.test', headers });
    assert.equal(search.json().total, 2);
    assert.equal((await app.inject({ url: '/people?pageSize=101', headers })).statusCode, 400);
  } finally { await app.close(); }
});

test('contact email accepts shared addresses and blank removal; rejects invalid or privileged fields', async () => {
  const { app, headers, mutations } = fixture('SUPERADMIN');
  const patch = (body: ContactPatch | Record<string, unknown>, id = '1') => app.inject({ method: 'PATCH', url: `/people/${id}`, headers, payload: body });
  try {
    const valid = await patch({ email: '  shared@example.test  ' });
    assert.equal(valid.statusCode, 200); assert.equal(valid.json().person.email, 'shared@example.test');
    const blank = await patch({ email: '   ' });
    assert.equal(blank.statusCode, 200); assert.equal(blank.json().person.email, null);
    assert.equal((await patch({ email: 'not-an-email' })).statusCode, 400);
    assert.equal((await patch({ email: 'has\nnewline@example.test' })).statusCode, 400);
    assert.equal((await patch({ email: 'valid@example.test', creditEnabled: true })).statusCode, 400);
    assert.equal((await patch({ role: 'SUPERADMIN' })).statusCode, 400);
    assert.equal((await patch({ name: '   ' })).statusCode, 400);
    assert.equal((await patch({ email: null }, '18446744073709551616')).statusCode, 400);
    assert.equal(mutations(), 2);
  } finally { await app.close(); }
});
