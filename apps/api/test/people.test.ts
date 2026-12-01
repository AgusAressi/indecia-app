import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { buildApp } from '../src/app.js';
import { registerPeople, DocumentTakenError, PersonAnonymizedError, type PeopleStore, type PeopleActor, type PersonRecord, type ContactPatch, type CustomerAccountPatch } from '../src/people.js';
import { normalizeDocumentKey } from '../src/imports/document-key.js';
import { isGenericCustomerName } from '../src/customers/anonymize.js';
import { Prisma } from '@prisma/client';
import type { AuthStore, AuthUser } from '../src/auth/store.js';

const origin = 'https://indecia.test';
const token = 'a'.repeat(64);
const csrf = 'b'.repeat(64);
const tokenHash = createHash('sha256').update(token).digest('hex');
function fixture(role: 'SUPERADMIN' | 'ADMIN' | 'SELLER') {
  const actor: PeopleActor = { id: 9n, role: { code: role } };
  const authUser: AuthUser = { ...actor, login: 'fixture', passwordHash: 'not-returned', active: true, mustChangePassword: false };
  const records: PersonRecord[] = [
    { id: 1n, name: 'Cliente de prueba', document: '12.345.678', email: 'cliente.ficticio@gmail.com', phone: '3564 400111', active: true, customer_person: { id: 1n, creditEnabled: true, creditSuspended: true, debtLimit: new Prisma.Decimal('30000'), messagingConsent: true, messagingConsentAt: new Date('2026-11-28T12:00:00Z') }, supplier_person: null },
    { id: 2n, name: 'Proveedor de prueba', document: null, email: 'shared@example.test', phone: null, active: true, customer_person: null, supplier_person: { id: 1n } },
    { id: 3n, name: 'Persona con ambos perfiles', document: null, email: 'shared@example.test', phone: null, active: true, customer_person: { id: 2n }, supplier_person: { id: 2n } },
  ];
  Object.assign(records[0]!, { rawImport: { private: true }, balance: 999, passwordHash: 'private' });
  let mutations = 0;
  const accountChanges: Array<{ id: bigint; changes: CustomerAccountPatch; reason: string }> = [];
  const anonymizations: Array<{ id: bigint; reason: string }> = [];
  // F3.1 PR B: como el store real, una persona anonimizada no se modifica (409 PERSON_ANONYMIZED en la ruta).
  const editable = (person: PersonRecord | undefined) => { if (person?.anonymizedAt) throw new PersonAnonymizedError(); return person; };
  // Como el índice único de `Person.documentKey` (RN-CLI-04): otro con el mismo documento normalizado.
  const taken = (document: string | null | undefined, except?: bigint) => { const key = normalizeDocumentKey(document); if (key && records.some(p => p.id !== except && normalizeDocumentKey(p.document) === key)) throw new DocumentTakenError(); };
  const store: PeopleStore = {
    async create(input, user) {
      if (user.role.code === 'SELLER' && (!input.isCustomer || input.isSupplier)) return { kind: 'forbidden' };
      taken(input.document);
      const row: PersonRecord = { id: 4n, name: input.name, document: input.document ?? null, email: input.email ?? null, phone: input.phone ?? null, active: true, customer_person: input.isCustomer ? { id: 4n, messagingConsent: input.messagingConsent === true } : null, supplier_person: input.isSupplier ? { id: 4n } : null };
      records.push(row); mutations++; return { kind: 'updated', person: row };
    },
    async updateCustomerAccount(id, changes, reason, user) {
      if (user.role.code === 'SELLER') return { kind: 'forbidden' };
      const person = editable(records.find(p => p.id === id)); if (!person?.customer_person) return { kind: 'not-found' };
      accountChanges.push({ id, changes, reason }); mutations++;
      Object.assign(person.customer_person, { ...changes, ...(changes.debtLimit !== undefined ? { debtLimit: changes.debtLimit === null ? null : new Prisma.Decimal(changes.debtLimit) } : {}) });
      return { kind: 'updated', person };
    },
    async setConsent(id, granted) {
      const person = editable(records.find(p => p.id === id)); if (!person?.customer_person) return { kind: 'not-found' };
      person.customer_person.messagingConsent = granted; mutations++; return { kind: 'updated', person };
    },
    async setActive(id, active) {
      const person = editable(records.find(p => p.id === id)); if (!person) return { kind: 'not-found' };
      person.active = active; mutations++; return { kind: 'updated', person };
    },
    async remove(id) {
      const person = editable(records.find(p => p.id === id)); if (!person) return { kind: 'not-found' };
      records.splice(records.indexOf(person), 1); mutations++; return { kind: 'updated', person };
    },
    async list(query, user) {
      const visible = records.filter(p => (user.role.code !== 'SELLER' || p.customer_person) && (query.kind !== 'customer' || p.customer_person) && (query.kind !== 'supplier' || p.supplier_person) && (!query.q || [p.name, p.document, p.email, p.phone].some(v => v?.toLowerCase().includes(query.q!.toLowerCase()))));
      return { total: visible.length, people: visible.slice((query.page - 1) * query.pageSize, query.page * query.pageSize) };
    },
    async anonymize(id, reason, user) {
      if (user.role.code === 'SELLER') return { kind: 'forbidden' };
      const person = records.find(p => p.id === id); if (!person?.customer_person) return { kind: 'not-found' };
      if (person.anonymizedAt) return { kind: 'anonymized', alreadyAnonymized: true, person };
      if (person.supplier_person) return { kind: 'rejected', code: 'PERSON_IS_SUPPLIER' };
      anonymizations.push({ id, reason }); mutations++;
      Object.assign(person, { name: `Cliente anonimizado #${id}`, document: null, email: null, phone: null, anonymizedAt: new Date() });
      return { kind: 'anonymized', alreadyAnonymized: false, person };
    },
    async patch(id, changes, user) {
      const row = editable(records.find(p => p.id === id && (user.role.code !== 'SELLER' || p.customer_person)));
      if (!row) return null;
      if (changes.document !== undefined) taken(changes.document, id);
      Object.assign(row, changes); mutations++; return row;
    },
  };
  const authStore = {
    async findSession(digest: string) { return digest === tokenHash ? { tokenHash, csrfToken: csrf, id: 1n, createdAt: new Date(), lastSeenAt: new Date(), expiresAt: new Date(Date.now() + 60000), revokedAt: null, user: authUser } : null; },
  } as AuthStore;
  const app = buildApp({ checkDatabase: async () => {}, auth: { store: authStore, publicOrigin: origin, secureCookies: true } });
  registerPeople(app, { store, currentUser: () => actor });
  const headers = { origin, cookie: `indecia_session=${token}`, 'x-csrf-token': csrf };
  return { app, headers, records, accountChanges, anonymizations, mutations: () => mutations };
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
    // F3.1 (D-19 (dudas)): la vendedora edita el correo, pero la respuesta se lo devuelve enmascarado.
    assert.equal(allowed.json().person.email, null); assert.equal(allowed.json().person.emailHint, 'c•••@e•••.test');
    // F3.1 (Agus, 01/12): la vendedora no borra contactos, ni con null ni con un texto vacío.
    for (const payload of [{ email: null }, { phone: null }, { email: '' }, { phone: '  ' }]) {
      const removal = await app.inject({ method: 'PATCH', url: '/people/1', headers, payload });
      assert.equal(removal.statusCode, 403, JSON.stringify(payload)); assert.equal(removal.json().code, 'CONTACT_REMOVAL_FORBIDDEN');
    }
  } finally { await app.close(); }
});

test('admin listing paginates/searches contacts without leaking balances, raw imports or authentication', async () => {
  const { app, headers } = fixture('ADMIN');
  try {
    const all = await app.inject({ url: '/people', headers });
    assert.equal(all.json().total, 3);
    assert.equal(all.headers['cache-control'], 'no-store');
    assert.deepEqual(Object.keys(all.json().people[0]).sort(), ['id', 'name', 'document', 'email', 'phone', 'active', 'anonymized', 'isCustomer', 'isSupplier', 'creditEnabled', 'creditSuspended', 'debtLimit', 'messagingConsent', 'messagingConsentAt'].sort());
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


test('people ABM permits administrators, validates reasons and rejects sellers', async () => {
  const { app, headers } = fixture('ADMIN');
  try {
    const created = await app.inject({ method: 'POST', url: '/people', headers, payload: { name: '  Nueva persona  ', email: 'valid@example.test', isCustomer: true, isSupplier: true } });
    assert.equal(created.statusCode, 201); assert.equal(created.json().person.name, 'Nueva persona'); assert.equal(created.json().person.isSupplier, true);
    const status = (active: boolean, reason: string) => app.inject({ method: 'PATCH', url: '/people/4/status', headers, payload: { active, reason } });
    assert.equal((await status(false, '   ')).statusCode, 400);
    assert.equal((await status(false, 'Prueba de baja')).json().person.active, false);
    assert.equal((await status(true, 'Prueba de alta')).json().person.active, true);
    assert.equal((await app.inject({ method: 'PATCH', url: '/people/4', headers, payload: { name: 'Otro nombre', document: '01234', phone: '123' } })).json().person.document, '01234');
    assert.equal((await app.inject({ method: 'DELETE', url: '/people/4', headers, payload: { reason: 'Duplicado confirmado' } })).statusCode, 204);
  } finally { await app.close(); }
  const seller = fixture('SELLER');
  try {
    // F3.1 (`08` 4.2, decisión 2): la vendedora no crea proveedores, ni cambia el estado ni borra.
    for (const [method, url, payload] of [ ['POST', '/people', { name: 'No permitido', isCustomer: false, isSupplier: true }], ['POST', '/people', { name: 'No permitido', isCustomer: true, isSupplier: true }], ['PATCH', '/people/1/status', { active: false, reason: 'Intento prohibido' }], ['DELETE', '/people/1', { reason: 'Intento prohibido' }] ] as const) {
      assert.equal((await seller.app.inject({ method, url, headers: seller.headers, payload })).statusCode, 403);
    }
    assert.equal(seller.mutations(), 0);
  } finally { await seller.app.close(); }
});

// ── F3.8 (decisión 4, D-20 de `dudas.md`): la auditoría de personas nunca guarda valores personales ──
import { changedContactFields, prismaPeopleStore } from '../src/people.js';
import type { PrismaClient } from '@prisma/client';

test('D-20: person.created y person.contacts.updated guardan solo qué cambió, nunca el nombre, el correo, el documento ni el teléfono', async () => {
  const values = { name: 'Persona Ficticia Ejemplo', document: '30111222', email: 'ficticia@ejemplo.test', phone: '3564000111' };
  const audits: Array<{ action: string; changes: unknown }> = [];
  let stored: PersonRecord = { id: 7n, name: values.name, document: values.document, email: values.email, phone: values.phone, active: true, customer_person: { id: 1n }, supplier_person: null };
  const tx = {
    $queryRaw: async () => [],
    user: { findUnique: async () => ({ id: 1n, active: true, mustChangePassword: false, role: { code: 'ADMIN' } }) },
    person: {
      create: async () => stored,
      findFirst: async () => stored,
      update: async ({ data }: { data: Partial<PersonRecord> }) => { stored = { ...stored, ...data }; return stored; },
    },
    auditEvent: { create: async ({ data }: { data: { action: string; changes: unknown } }) => { audits.push(data); } },
  };
  const store = prismaPeopleStore({ $transaction: async (work: (client: unknown) => unknown) => work(tx) } as unknown as PrismaClient);
  const actor: PeopleActor = { id: 1n, role: { code: 'ADMIN' } };
  await store.create!({ ...values, isCustomer: true, isSupplier: false }, actor);
  await store.patch(7n, { email: 'otra.ficticia@ejemplo.test', phone: '3564999888', name: values.name }, actor);
  await store.patch(7n, { document: null }, actor);
  assert.deepEqual(audits.map(a => [a.action, a.changes]), [
    ['person.created', { isCustomer: true, isSupplier: false }],
    ['person.contacts.updated', { fields: ['email', 'phone'], isCustomer: true, isSupplier: false }],
    ['person.contacts.updated', { fields: ['document'], isCustomer: true, isSupplier: false }],
  ]);
  const text = JSON.stringify(audits, (_k, v) => typeof v === 'bigint' ? String(v) : v);
  for (const value of [...Object.values(values), 'otra.ficticia@ejemplo.test', '3564999888', 'Ficticia', '30111222']) assert.equal(text.includes(value), false, value);
});

test('changedContactFields: ignora lo que no se mandó (undefined) y lo que no cambió (también null contra null); borrar un valor sí cuenta', () => {
  const before = { name: 'A', email: null, phone: '1', document: 'X' };
  assert.deepEqual(changedContactFields(before, { name: 'A', email: undefined, phone: '2' }), ['phone']);
  assert.deepEqual(changedContactFields(before, { email: null, document: null }), ['document']);
});

// ── F3.1 PR A: alta de la vendedora, enmascarado (D-19 (dudas)), cuenta corriente, consentimiento y DNI único ──
test('F3.1: la vendedora da de alta un cliente básico y en /people recibe documento, correo y teléfono enmascarados, sin cuenta corriente', async () => {
  const { app, headers } = fixture('SELLER');
  try {
    const created = await app.inject({ method: 'POST', url: '/people', headers, payload: { name: 'Cliente nuevo ficticio', document: '30.111.222', email: 'nuevo.ficticio@hotmail.com', phone: '3564 000999', isCustomer: true, isSupplier: false, messagingConsent: true } });
    assert.equal(created.statusCode, 201);
    assert.deepEqual(created.json().person, { id: '4', name: 'Cliente nuevo ficticio', active: true, anonymized: false, isCustomer: true, isSupplier: false, creditEnabled: false, messagingConsent: true, document: null, email: null, phone: null, documentHint: '•••222', emailHint: 'n•••@hotmail.com', phoneHint: '•••999' });
    const listed = await app.inject({ url: '/people?q=Cliente%20de%20prueba', headers });
    const person = listed.json().people[0];
    assert.deepEqual(person, { id: '1', name: 'Cliente de prueba', active: true, anonymized: false, isCustomer: true, isSupplier: false, creditEnabled: true, messagingConsent: true, document: null, email: null, phone: null, documentHint: '•••678', emailHint: 'c•••@gmail.com', phoneHint: '•••111' });
    // RN-COM-04: ni la suspensión, ni el límite, ni el documento, el correo o el teléfono completos.
    for (const value of ['12.345.678', '12345678', 'cliente.ficticio', '400111', '30000', 'creditSuspended', 'debtLimit']) assert.equal(listed.body.includes(value), false, value);
    // El consentimiento sin ser cliente no tiene sentido.
    assert.equal((await app.inject({ method: 'POST', url: '/people', headers, payload: { name: 'X', isCustomer: false, isSupplier: false, messagingConsent: true } })).statusCode, 403);
  } finally { await app.close(); }
});

test('F3.1: administración y Superadmin reciben los datos completos y la cuenta corriente', async () => {
  for (const role of ['ADMIN', 'SUPERADMIN'] as const) {
    const { app, headers } = fixture(role);
    try {
      const person = (await app.inject({ url: '/people?q=Cliente%20de%20prueba', headers })).json().people[0];
      assert.deepEqual(person, { id: '1', name: 'Cliente de prueba', active: true, anonymized: false, isCustomer: true, isSupplier: false, creditEnabled: true, messagingConsent: true, document: '12.345.678', email: 'cliente.ficticio@gmail.com', phone: '3564 400111', creditSuspended: true, debtLimit: '30000.00', messagingConsentAt: '2026-11-28T12:00:00.000Z' });
      assert.equal('documentHint' in person, false);
      assert.equal((await app.inject({ method: 'POST', url: '/people', headers, payload: { name: 'Proveedor ficticio', isCustomer: false, isSupplier: false, messagingConsent: false } })).statusCode, 400);
    } finally { await app.close(); }
  }
});

test('F3.1: cuenta corriente solo para A y S, con motivo, límite decimal o null y cuerpo estricto', async () => {
  const seller = fixture('SELLER');
  try {
    const denied = await seller.app.inject({ method: 'PATCH', url: '/people/1/customer-account', headers: seller.headers, payload: { creditSuspended: false, reason: 'Intento de la vendedora' } });
    assert.equal(denied.statusCode, 403); assert.equal(seller.mutations(), 0);
  } finally { await seller.app.close(); }
  const { app, headers, accountChanges, mutations } = fixture('ADMIN');
  const patch = (payload: Record<string, unknown>, id = '1') => app.inject({ method: 'PATCH', url: `/people/${id}/customer-account`, headers, payload });
  try {
    for (const payload of [
      { creditSuspended: true }, { creditSuspended: true, reason: 'no' }, { creditSuspended: true, reason: 'x'.repeat(256) },
      { reason: 'Sin cambios pedidos' }, { creditSuspended: 'true', reason: 'Motivo ficticio' }, { debtLimit: 30000, reason: 'Motivo ficticio' },
      { debtLimit: '-1', reason: 'Motivo ficticio' }, { debtLimit: '1.234', reason: 'Motivo ficticio' }, { debtLimit: '1e5', reason: 'Motivo ficticio' },
      { debtLimit: ' 100', reason: 'Motivo ficticio' }, { debtLimit: '', reason: 'Motivo ficticio' }, { creditEnabled: true, reason: 'Motivo ficticio', messagingConsent: true },
    ]) assert.equal((await patch(payload)).statusCode, 400, JSON.stringify(payload));
    assert.equal(mutations(), 0);
    const limited = await patch({ debtLimit: '30000.5', creditSuspended: false, reason: '  Límite acordado  ' });
    assert.equal(limited.statusCode, 200, limited.body); assert.equal(limited.json().person.debtLimit, '30000.50'); assert.equal(limited.json().person.creditSuspended, false);
    assert.equal(limited.headers['cache-control'], 'no-store');
    assert.deepEqual(accountChanges.at(-1), { id: 1n, changes: { debtLimit: '30000.5', creditSuspended: false }, reason: 'Límite acordado' });
    const unlimited = await patch({ debtLimit: null, reason: 'Sin límite' }); assert.equal(unlimited.statusCode, 200, unlimited.body); assert.equal(unlimited.json().person.debtLimit, null);
    assert.equal((await patch({ debtLimit: '0', reason: 'Límite cero' })).statusCode, 200);
    assert.equal((await patch({ creditEnabled: true, reason: 'Proveedor sin cuenta' }, '2')).statusCode, 404);
  } finally { await app.close(); }
});

test('F3.1: consentimiento de mensajes para A, S y V, con un booleano de verdad', async () => {
  const { app, headers } = fixture('SELLER');
  try {
    const revoked = await app.inject({ method: 'PATCH', url: '/people/1/consent', headers, payload: { granted: false } });
    assert.equal(revoked.statusCode, 200); assert.equal(revoked.json().person.messagingConsent, false); assert.equal(revoked.json().person.email, null);
    for (const payload of [{ granted: 'true' }, {}, { granted: true, email: 'x@example.test' }]) assert.equal((await app.inject({ method: 'PATCH', url: '/people/1/consent', headers, payload })).statusCode, 400);
    assert.equal((await app.inject({ method: 'PATCH', url: '/people/2/consent', headers, payload: { granted: true } })).statusCode, 404);
  } finally { await app.close(); }
});

test('F3.1 (RN-CLI-04): DNI repetido con y sin puntos, al crear y al editar, da 409 DOCUMENT_TAKEN sin decir de quién es', async () => {
  for (const role of ['ADMIN', 'SELLER'] as const) {
    const { app, headers } = fixture(role);
    try {
      for (const document of ['12345678', '12.345.678', ' 12-345-678 ']) {
        const response = await app.inject({ method: 'POST', url: '/people', headers, payload: { name: 'Otro ficticio', document, isCustomer: true, isSupplier: false } });
        assert.equal(response.statusCode, 409, document);
        assert.deepEqual(response.json(), { code: 'DOCUMENT_TAKEN', message: 'Ya hay una persona con ese documento.' });
      }
      // Un documento que normalizado queda vacío no choca con nada.
      assert.equal((await app.inject({ method: 'POST', url: '/people', headers, payload: { name: 'Sin documento útil', document: '--', isCustomer: true, isSupplier: false } })).statusCode, 201);
    } finally { await app.close(); }
  }
  const { app, headers } = fixture('ADMIN');
  try {
    const edited = await app.inject({ method: 'PATCH', url: '/people/3', headers, payload: { document: '12.345.678' } });
    assert.equal(edited.statusCode, 409); assert.equal(edited.json().code, 'DOCUMENT_TAKEN'); assert.equal(edited.body.includes('Cliente de prueba'), false);
    assert.equal((await app.inject({ method: 'PATCH', url: '/people/1', headers, payload: { document: '12345678' } })).statusCode, 200, 'El propio documento no choca');
  } finally { await app.close(); }
});

// ── F3.1 PR B (`06` 4.8): anonimización ──
test('F3.1 PR B: la vendedora no anonimiza (403 del permiso customers.manage) y el cuerpo es estricto', async () => {
  const seller = fixture('SELLER');
  try {
    const denied = await seller.app.inject({ method: 'POST', url: '/people/1/anonymize', headers: seller.headers, payload: { reason: 'Pedido de baja ficticio' } });
    assert.equal(denied.statusCode, 403); assert.equal(seller.mutations(), 0); assert.equal(seller.anonymizations.length, 0);
  } finally { await seller.app.close(); }
  const { app, headers, mutations } = fixture('ADMIN');
  try {
    const post = (payload: unknown, id = '1') => app.inject({ method: 'POST', url: `/people/${id}/anonymize`, headers, payload: payload as Record<string, unknown> });
    for (const payload of [{}, { reason: 'no' }, { reason: '   ab   ' }, { reason: 'x'.repeat(256) }, { reason: 12345 }, { reason: null }, { reason: 'Pedido ficticio', force: true }, []]) {
      assert.equal((await post(payload)).statusCode, 400, JSON.stringify(payload));
    }
    for (const id of ['0', 'abc', '18446744073709551616']) assert.equal((await post({ reason: 'Pedido ficticio' }, id)).statusCode, 400, id);
    assert.equal(mutations(), 0);
  } finally { await app.close(); }
});

test('F3.1 PR B: A y S anonimizan con motivo recortado; repetir responde alreadyAnonymized; después todo da 409 PERSON_ANONYMIZED', async () => {
  for (const role of ['ADMIN', 'SUPERADMIN'] as const) {
    const { app, headers, anonymizations, mutations } = fixture(role);
    try {
      const post = (id = '1') => app.inject({ method: 'POST', url: `/people/${id}/anonymize`, headers, payload: { reason: '  Pedido de baja ficticio  ' } });
      const done = await post();
      assert.equal(done.statusCode, 200, done.body); assert.equal(done.headers['cache-control'], 'no-store');
      assert.equal(done.json().alreadyAnonymized, false);
      assert.equal(done.json().person.anonymized, true); assert.equal(done.json().person.name, 'Cliente anonimizado #1');
      assert.equal(done.json().person.document, null); assert.equal(done.json().person.email, null);
      assert.deepEqual(anonymizations, [{ id: 1n, reason: 'Pedido de baja ficticio' }]);
      const again = await post();
      assert.equal(again.statusCode, 200); assert.equal(again.json().alreadyAnonymized, true); assert.equal(mutations(), 1);
      for (const [method, url, payload] of [
        ['PATCH', '/people/1', { name: 'Otro nombre ficticio' }], ['PATCH', '/people/1/status', { active: false, reason: 'Baja ficticia' }],
        ['PATCH', '/people/1/customer-account', { creditEnabled: true, reason: 'Cuenta ficticia' }], ['PATCH', '/people/1/consent', { granted: true }],
        ['DELETE', '/people/1', { reason: 'Borrado ficticio' }],
      ] as const) {
        const response = await app.inject({ method, url, headers, payload });
        assert.equal(response.statusCode, 409, url); assert.equal(response.json().code, 'PERSON_ANONYMIZED', url);
      }
      assert.equal(mutations(), 1);
      const listed = (await app.inject({ url: '/people', headers })).json().people;
      assert.deepEqual(listed.map((p: { id: string; anonymized: boolean }) => [p.id, p.anonymized]), [['1', true], ['2', false], ['3', false]]);
      // Proveedor (también cliente): 409; solo proveedor o inexistente: 404.
      const supplier = await post('3');
      assert.equal(supplier.statusCode, 409); assert.equal(supplier.json().code, 'PERSON_IS_SUPPLIER');
      assert.equal((await post('2')).statusCode, 404); assert.equal((await post('99')).statusCode, 404);
    } finally { await app.close(); }
  }
});

test('F3.1 PR B: la vendedora recibe `anonymized` en /people y 409 al editar o cambiar el consentimiento de una anonimizada', async () => {
  const { app, headers, records } = fixture('SELLER');
  try {
    const before = (await app.inject({ url: '/people', headers })).json().people;
    assert.deepEqual(before.map((p: { id: string; anonymized: boolean }) => [p.id, p.anonymized]), [['1', false], ['3', false]]);
    records[0]!.anonymizedAt = new Date();
    assert.equal((await app.inject({ url: '/people', headers })).json().people[0].anonymized, true);
    for (const [url, payload] of [['/people/1', { email: 'otro@example.test' }], ['/people/1/consent', { granted: false }]] as const) {
      const response = await app.inject({ method: 'PATCH', url, headers, payload });
      assert.equal(response.statusCode, 409, url); assert.equal(response.json().code, 'PERSON_ANONYMIZED');
    }
  } finally { await app.close(); }
});

test('D-143: el "Consumidor final" de Loguisoft se reconoce sin tildes, mayúsculas, signos ni espacios de más', () => {
  for (const name of ['Consumidor final', 'CONSUMIDOR FINAL', ' consumidor  final. ', 'Consumidor-Final', 'Consumidor final 2']) assert.equal(isGenericCustomerName(name), true, name);
  for (const name of ['Consumidor final Pérez', 'Final consumidor', 'Consumidora final', 'Lucía Demo']) assert.equal(isGenericCustomerName(name), false, name);
});
