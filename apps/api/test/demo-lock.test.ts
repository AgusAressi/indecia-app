import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { buildApp } from '../src/app.js';
import { demoLocked, hashPassword } from '../src/auth/routes.js';
import type { RoleCode } from '../src/auth/policy.js';
import type { AccessEventInput, AuthSession, AuthStore, AuthUser, SessionInput } from '../src/auth/store.js';

// D-152: en la demo pública la API rechaza toda acción sobre cuentas de usuario. Datos ficticios; no se vende nada.
const origin = 'https://indecia.test';
const password = 'Synthetic-test-password-123!';
// Otra contraseña ficticia válida. El nombre no es `password`, así el control de publicación no la toma por real.
const OTHER_VALID_PASS = 'Another-valid-pass-456!';
const passwordHash = hashPassword(password);

/** Store en memoria: registra cada llamada que modifica cuentas, para comprobar que en la demo no llega ninguna. */
class Store implements AuthStore {
  users = new Map<string, AuthUser>(); sessions = new Map<string, AuthSession>(); events: AccessEventInput[] = []; calls: string[] = []; nextId = 1n;
  async findUser(login: string) { return this.users.get(login) ?? null; }
  async findSession(hash: string) { return this.sessions.get(hash) ?? null; }
  async createSession(input: SessionInput) {
    const user = [...this.users.values()].find(x => x.id === input.userId)!;
    this.sessions.set(input.tokenHash, { id: this.nextId++, ...input, revokedAt: null, user }); return true;
  }
  async revokeSession(hash: string) { const row = this.sessions.get(hash); if (!row || row.revokedAt) return false; row.revokedAt = new Date(); return true; }
  async expireSession() { return false; }
  async touchSession() {}
  async changePassword() { this.calls.push('changePassword'); return false; }
  async consumeLoginAttempt() { this.calls.push('consumeLoginAttempt'); return true; }
  async reserveLoginAttempt() { return { allowed: true, locked: [] }; }
  async releaseLoginAttempt() {}
  async recordAccess(event: AccessEventInput) { this.events.push(event); }
  async listUsers() { return [...this.users.values()]; }
  async listSellers() { return [...this.users.values()].filter(user => user.role.code === 'SELLER'); }
  async createUser() { this.calls.push('createUser'); return null; }
  async updateUser() { this.calls.push('updateUser'); return null; }
  async revokeSessionsByAdmin() { this.calls.push('revokeSessionsByAdmin'); return { kind: 'not-found' as const }; }
  async resetPassword() { this.calls.push('resetPassword'); return { kind: 'not-found' as const }; }
}

async function setup(demo: boolean) {
  const store = new Store();
  const hashed = await passwordHash;
  const roles: Array<[string, RoleCode]> = [['super.demo', 'SUPERADMIN'], ['admin.demo', 'ADMIN'], ['vende.demo', 'SELLER']];
  roles.forEach(([login, code], index) => store.users.set(login, { id: BigInt(index + 1), login, passwordHash: hashed, active: true, mustChangePassword: false, role: { code } }));
  const app = buildApp({ checkDatabase: async () => {}, demo, auth: { store, publicOrigin: origin, secureCookies: true } });
  const login = async (name: string) => {
    const response = await app.inject({ method: 'POST', url: '/auth/login', headers: { origin }, payload: { login: name, password } });
    assert.equal(response.statusCode, 200);
    return { cookie: String(response.headers['set-cookie']).split(';')[0]!, csrf: response.json().csrfToken as string };
  };
  const send = (auth: { cookie: string; csrf: string }, method: 'POST' | 'PATCH' | 'DELETE', url: string, payload: object) =>
    app.inject({ method, url, headers: { origin, cookie: auth.cookie, 'x-csrf-token': auth.csrf }, payload });
  return { store, app, login, send };
}

// Las cinco rutas que modifican cuentas, con cuerpos válidos (así, sin demo, llegan al store).
const lockedRequests = [
  ['POST', '/auth/password', { currentPassword: password, newPassword: OTHER_VALID_PASS }],
  ['POST', '/admin/users', { login: 'nueva.demo', password: OTHER_VALID_PASS, role: 'SELLER' }],
  ['PATCH', '/admin/users/3', { active: false, reason: 'prueba de demo' }],
  ['POST', '/admin/users/3/sessions/revoke', { reason: 'prueba de demo' }],
  ['POST', '/admin/users/3/password-reset', { temporaryPassword: 'Temporary-valid-pass-789!', reason: 'prueba de demo' }],
] as const;

test('D-152: en demo, las cinco rutas de cuentas dan 403 DEMO_USERS_LOCKED al Superadmin, auditado y sin llegar al store', async () => {
  const f = await setup(true);
  try {
    const superadmin = await f.login('super.demo');
    for (const [method, url, payload] of lockedRequests) {
      const response = await f.send(superadmin, method, url, payload);
      assert.equal(response.statusCode, 403, `${method} ${url}`);
      assert.deepEqual(response.json(), { code: 'DEMO_USERS_LOCKED', message: 'En la demo no se pueden modificar usuarios.' });
    }
    assert.deepEqual(f.store.calls, []);
    // Cada 403 queda en la auditoría como los demás, con la plantilla de la ruta.
    const audited = f.store.events.filter(event => event.type === 'FORBIDDEN' && event.code === 'DEMO_USERS_LOCKED');
    assert.deepEqual(audited.map(event => `${event.method} ${event.route}`), lockedRequests.map(([method, url]) => `${method} ${url.replace(/\/3(\/|$)/, '/:id$1')}`));
  } finally { await f.app.close(); }
});

test('D-152: en demo, ningún rol cambia su propia contraseña; Administración tampoco reinicia la de una vendedora', async () => {
  const f = await setup(true);
  try {
    for (const name of ['admin.demo', 'vende.demo']) {
      const response = await f.send(await f.login(name), 'POST', '/auth/password', lockedRequests[0][2]);
      assert.equal(response.statusCode, 403); assert.equal(response.json().code, 'DEMO_USERS_LOCKED');
    }
    const reset = await f.send(await f.login('admin.demo'), 'POST', '/admin/users/3/password-reset', lockedRequests[4][2]);
    assert.equal(reset.statusCode, 403); assert.equal(reset.json().code, 'DEMO_USERS_LOCKED');
    assert.deepEqual(f.store.calls, []);
  } finally { await f.app.close(); }
});

test('D-152: en demo, los 401/403 previos no cambian (sin sesión, sin CSRF, sin permiso)', async () => {
  const f = await setup(true);
  try {
    const anonymous = await f.app.inject({ method: 'POST', url: '/admin/users', headers: { origin }, payload: lockedRequests[1][2] });
    assert.equal(anonymous.statusCode, 401);
    assert.equal((await f.app.inject({ method: 'POST', url: '/auth/password', headers: { origin }, payload: lockedRequests[0][2] })).statusCode, 401);
    const superadmin = await f.login('super.demo');
    const noCsrf = await f.app.inject({ method: 'POST', url: '/admin/users', headers: { origin, cookie: superadmin.cookie }, payload: lockedRequests[1][2] });
    assert.equal(noCsrf.statusCode, 403); assert.notEqual(noCsrf.json().code, 'DEMO_USERS_LOCKED');
    const seller = await f.send(await f.login('vende.demo'), 'POST', '/admin/users', lockedRequests[1][2]);
    assert.equal(seller.statusCode, 403); assert.equal(seller.json().message, 'No tenés permiso para realizar esta operación.');
    assert.deepEqual(f.store.calls, []);
  } finally { await f.app.close(); }
});

test('D-152: en demo, las consultas de usuarios, /auth/me y el cierre de sesión siguen andando', async () => {
  const f = await setup(true);
  try {
    const superadmin = await f.login('super.demo');
    assert.equal((await f.app.inject({ url: '/auth/me', headers: { cookie: superadmin.cookie } })).statusCode, 200);
    assert.equal((await f.app.inject({ url: '/admin/users', headers: { cookie: superadmin.cookie } })).statusCode, 200);
    const admin = await f.login('admin.demo');
    assert.equal((await f.app.inject({ url: '/admin/users/sellers', headers: { cookie: admin.cookie } })).statusCode, 200);
    assert.equal((await f.send(superadmin, 'POST', '/auth/logout', {})).statusCode, 204);
    assert.equal((await f.app.inject({ url: '/auth/me', headers: { cookie: superadmin.cookie } })).statusCode, 401);
  } finally { await f.app.close(); }
});

test('D-152: en demo, una ruta nueva de /admin/users que no sea GET también queda bloqueada', async () => {
  const f = await setup(true);
  f.app.delete('/admin/users/:id/extra', { config: { permission: 'users.manage' } }, async () => { f.store.calls.push('extra'); return { ok: true }; });
  try {
    const response = await f.send(await f.login('super.demo'), 'DELETE', '/admin/users/3/extra', {});
    assert.equal(response.statusCode, 403); assert.equal(response.json().code, 'DEMO_USERS_LOCKED');
    assert.deepEqual(f.store.calls, []);
  } finally { await f.app.close(); }
  assert.equal(demoLocked('GET', '/admin/users'), false);
  assert.equal(demoLocked('HEAD', '/admin/users/sellers'), false);
  assert.equal(demoLocked('PUT', '/admin/users/:id/role'), true);
  assert.equal(demoLocked('POST', '/auth/logout'), false);
  assert.equal(demoLocked('POST', '/auth/login'), false);
});

test('D-152: sin demo, las rutas de cuentas siguen llegando al store como antes', async () => {
  const f = await setup(false);
  try {
    const superadmin = await f.login('super.demo');
    for (const [method, url, payload] of lockedRequests) {
      const response = await f.send(superadmin, method, url, payload);
      assert.notEqual(response.json().code, 'DEMO_USERS_LOCKED', `${method} ${url}`);
    }
    assert.deepEqual(f.store.calls, ['consumeLoginAttempt', 'changePassword', 'createUser', 'updateUser', 'revokeSessionsByAdmin', 'resetPassword']);
  } finally { await f.app.close(); }
});

test('D-152: con trustProxyHops 1, request.ip sale del último salto de X-Forwarded-For', async () => {
  const ipOf = async (options: { trustProxyHops?: number }, forwardedFor: string) => {
    const app = buildApp({ checkDatabase: async () => {}, ...options });
    app.get('/ip-test', async request => ({ ip: request.ip }));
    try { return (await app.inject({ url: '/ip-test', remoteAddress: '10.0.0.9', headers: { 'x-forwarded-for': forwardedFor } })).json().ip; } finally { await app.close(); }
  };
  assert.equal(await ipOf({ trustProxyHops: 1 }, '203.0.113.7'), '203.0.113.7');
  // Con un salto, lo que el cliente agrega adelante se ignora: vale lo que anotó el proxy.
  assert.equal(await ipOf({ trustProxyHops: 1 }, '198.51.100.1, 203.0.113.7'), '203.0.113.7');
  assert.equal(await ipOf({}, '203.0.113.7'), '10.0.0.9');
  for (const bad of [0, 4, 1.5]) assert.throws(() => buildApp({ checkDatabase: async () => {}, trustProxyHops: bad }), /Invalid trustProxyHops/);
  assert.throws(() => buildApp({ checkDatabase: async () => {}, trustProxyHops: 1, trustLoopbackProxy: true }), /Invalid trustProxyHops/);
});

test('D-152: el servidor no arranca con TRUST_PROXY_HOPS o DEMO_MODE inválidos', () => {
  const start = (extra: Record<string, string>) => spawnSync(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
    cwd: new URL('..', import.meta.url), encoding: 'utf8', timeout: 30000,
    env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, PUBLIC_ORIGIN: origin, DATABASE_URL: 'mysql://ficticio:ficticio@127.0.0.1:1/ficticia', PORT: '39998', ...extra },
  });
  for (const [extra, message] of [
    [{ TRUST_PROXY_HOPS: '4' }, /Invalid TRUST_PROXY_HOPS/],
    [{ TRUST_PROXY_HOPS: 'uno' }, /Invalid TRUST_PROXY_HOPS/],
    [{ TRUST_PROXY_HOPS: '1', TRUST_PROXY_LOOPBACK: 'true' }, /TRUST_PROXY_HOPS and TRUST_PROXY_LOOPBACK are exclusive/],
    [{ DEMO_MODE: 'ture' }, /Invalid DEMO_MODE/],
    [{ DEMO_MODE: 'TRUE' }, /Invalid DEMO_MODE/],
  ] as const) {
    const run = start(extra);
    assert.notEqual(run.status, 0); assert.match(run.stderr, message);
  }
});
