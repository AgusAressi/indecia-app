// Local integration check: creates isolated synthetic users, then removes its own rows.
// Run with: node --env-file=apps/api/.env --import tsx scripts/verify-auth.mjs
import assert from 'node:assert/strict';
import { randomBytes, createHash } from 'node:crypto';
import { buildApp } from '../apps/api/src/app.ts';
import { createDatabase } from '../apps/api/src/database.ts';
import { prismaAuthStore } from '../apps/api/src/auth/store.ts';
import { hashPassword } from '../apps/api/src/auth/routes.ts';
const url = new URL(process.env.DATABASE_URL ?? '');
if (!['127.0.0.1', 'localhost'].includes(url.hostname) || !url.pathname.endsWith('_dev')) throw new Error('This check is restricted to the local *_dev database.');
const db = createDatabase();
const prefix = `authcheck_${randomBytes(5).toString('hex')}`;
const password = randomBytes(24).toString('hex');
const ids = [];
const originalRoleIds = [];
const remoteAddress = `127.${randomBytes(1)[0] || 1}.${randomBytes(1)[0] || 1}.${randomBytes(1)[0] || 1}`;
const throttleKeys = new Set(['ip:', 'password-ip:'].map(label => createHash('sha256').update(label + remoteAddress).digest('hex')));
const origin = 'http://127.0.0.1:5173';
const app = buildApp({ checkDatabase: async () => { await db.role.count(); }, auth: { store: prismaAuthStore(db), publicOrigin: origin, secureCookies: false } });
// These routes exist only inside this integration check, never in the application server.
app.get('/test/finance', { config: { permission: 'finance.read' } }, async () => ({ allowed: true }));
app.get('/test/config', { config: { permission: 'config.manage' } }, async () => ({ allowed: true }));
app.get('/test/default-deny', async () => ({ unreachable: true }));
function call(method, path, session, body, headers = {}) {
  return app.inject({ method, url: path, remoteAddress, headers: { origin, ...(session ? { cookie: session.cookie, 'x-csrf-token': session.csrfToken } : {}), ...headers }, ...(body === undefined ? {} : { payload: body }) });
}
function fromResponse(r) {
  const raw = r.headers['set-cookie'];
  assert.equal(typeof raw, 'string');
  assert(raw.includes('HttpOnly')); assert(raw.includes('SameSite=Strict'));
  return { ...r.json(), cookie: raw.split(';')[0] };
}
async function login(name, pass = password) {
  throttleKeys.add(createHash('sha256').update(`login:${name}`).digest('hex'));
  const r = await call('POST', '/auth/login', null, { login: name, password: pass });
  assert.equal(r.statusCode, 200, 'Synthetic account should authenticate');
  return fromResponse(r);
}
try {
  const hash = await hashPassword(password);
  for (const roleCode of ['SUPERADMIN', 'ADMIN', 'SELLER']) {
    let role = await db.role.findUnique({ where: { code: roleCode } });
    if (!role) { role = await db.role.create({ data: { code: roleCode } }); originalRoleIds.push(role.id); }
    const user = await db.user.create({ data: { login: `${prefix}_${roleCode.toLowerCase()}`, passwordHash: hash, roleId: role.id, mustChangePassword: false } });
    ids.push(user.id);
  }
  assert.equal((await call('GET', '/auth/me')).statusCode, 401);
  assert.equal((await call('POST', '/auth/login', null, { login: `${prefix}_seller`, password }, { origin: 'https://wrong.invalid' })).statusCode, 403);
  const superadmin = await login(`${prefix}_superadmin`);
  const admin = await login(`${prefix}_admin`);
  const seller = await login(`${prefix}_seller`);
  assert(!seller.permissions.includes('finance.read')); assert(!admin.permissions.includes('config.manage'));
  assert.equal((await call('GET', '/admin/users', seller)).statusCode, 403);
  assert.equal((await call('GET', '/admin/users', admin)).statusCode, 403);
  assert.equal((await call('GET', '/admin/users', superadmin)).statusCode, 200);
  assert.equal((await call('GET', '/test/finance', seller)).statusCode, 403);
  assert.equal((await call('GET', '/test/finance', admin)).statusCode, 200);
  assert.equal((await call('GET', '/test/config', admin)).statusCode, 403);
  assert.equal((await call('GET', '/test/config', superadmin)).statusCode, 200);
  assert.equal((await call('GET', '/test/default-deny', superadmin)).statusCode, 403);
  assert.equal((await call('POST', '/auth/logout', seller, undefined, { 'x-csrf-token': 'invalid' })).statusCode, 403);
  const token = seller.cookie.split('=')[1];
  const stored = await db.session.findUnique({ where: { tokenHash: createHash('sha256').update(token).digest('hex') } });
  assert(stored); assert.notEqual(stored.tokenHash, token);
  const created = await call('POST', '/admin/users', superadmin, { login: `${prefix}_new`, password, role: 'SELLER' });
  assert.equal(created.statusCode, 201);
  ids.push(BigInt(created.json().user.id));
  const forced = await login(`${prefix}_new`);
  assert.equal(forced.user.mustChangePassword, true);
  assert.equal((await call('GET', '/test/finance', forced)).statusCode, 403);
  const second = await login(`${prefix}_new`);
  const changed = await call('POST', '/auth/password', forced, { currentPassword: password, newPassword: randomBytes(24).toString('hex') });
  assert.equal(changed.statusCode, 200);
  const refreshed = fromResponse(changed);
  assert.equal(refreshed.user.mustChangePassword, false);
  assert.equal((await call('GET', '/auth/me', second)).statusCode, 401);
  assert.equal((await call('GET', '/auth/me', forced)).statusCode, 401);
  assert.equal((await call('POST', '/auth/logout', refreshed)).statusCode, 204);
  assert.equal((await call('GET', '/auth/me', refreshed)).statusCode, 401);
  const disabled = await call('PATCH', `/admin/users/${seller.user.id}`, superadmin, { active: false });
  assert.equal(disabled.statusCode, 200);
  assert.equal((await call('GET', '/auth/me', seller)).statusCode, 401);
  assert.equal((await call('PATCH', `/admin/users/${superadmin.user.id}`, superadmin, { active: false })).statusCode, 409);
  const downgraded = await call('PATCH', `/admin/users/${admin.user.id}`, superadmin, { role: 'SELLER' });
  assert.equal(downgraded.statusCode, 200);
  assert.equal((await call('GET', '/auth/me', admin)).statusCode, 401);
  const again = await login(`${prefix}_admin`);
  assert.equal(again.user.role, 'SELLER'); assert(!again.permissions.includes('finance.read'));
  await db.session.updateMany({ where: { userId: BigInt(again.user.id) }, data: { expiresAt: new Date(Date.now() - 1000) } });
  assert.equal((await call('GET', '/auth/me', again)).statusCode, 401);
  const unknown = `${prefix}_absent`;
  throttleKeys.add(createHash('sha256').update(`login:${unknown}`).digest('hex'));
  for (let i = 0; i < 5; i++) assert.equal((await call('POST', '/auth/login', null, { login: unknown, password })).statusCode, 401);
  assert.equal((await call('POST', '/auth/login', null, { login: unknown, password })).statusCode, 429);
  console.log('Auth integration passed: real MySQL, three roles, Origin/CSRF, hashed session, password rotation, revocation, expiry and throttling.');
} finally {
  await app.close();
  await db.session.deleteMany({ where: { userId: { in: ids } } });
  await db.auditEvent.deleteMany({ where: { actorId: { in: ids } } });
  await db.user.deleteMany({ where: { id: { in: ids } } });
  for (const id of ids) throttleKeys.add(createHash('sha256').update(`password-user:${id}`).digest('hex'));
  await db.loginThrottle.deleteMany({ where: { keyHash: { in: [...throttleKeys] } } });
  for (const id of originalRoleIds) { if (!await db.user.count({ where: { roleId: id } })) await db.role.delete({ where: { id } }); }
  await db.$disconnect();
  console.log('Synthetic integration accounts and their sessions/audit/throttle rows removed.');
}
