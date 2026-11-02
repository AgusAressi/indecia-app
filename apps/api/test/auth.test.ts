import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { buildApp } from '../src/app.js';
import { hashPassword, verifyPassword } from '../src/auth/routes.js';
import { permissionsByRole, type RoleCode } from '../src/auth/policy.js';
import type { AuthSession, AuthStore, AuthUser, SessionInput } from '../src/auth/store.js';

class MemoryStore implements AuthStore {
  users = new Map<string, AuthUser>(); sessions = new Map<string, AuthSession>(); attempts = 0;
  async findUser(login: string) { return this.users.get(login) ?? null; }
  async findSession(hash: string) { return this.sessions.get(hash) ?? null; }
  async createSession(input: SessionInput, expectedHash: string) {
    const user = [...this.users.values()].find(x => x.id === input.userId);
    if (!user?.active || user.passwordHash !== expectedHash) return false;
    this.sessions.set(input.tokenHash, { ...input, revokedAt: null, user }); return true;
  }
  async revokeSession(hash: string) { const row = this.sessions.get(hash); if (row) row.revokedAt = new Date(); }
  async changePassword(id: bigint, expected: string, passwordHash: string, session: SessionInput) {
    const user = [...this.users.values()].find(x => x.id === id);
    if (!user || user.passwordHash !== expected) return false;
    user.passwordHash = passwordHash; user.mustChangePassword = false;
    for (const row of this.sessions.values()) if (row.user.id === id) row.revokedAt = new Date();
    return this.createSession(session, passwordHash);
  }
  async consumeLoginAttempt() { return ++this.attempts <= 100; }
  async listUsers() { return [...this.users.values()].filter(user => !user.deletedAt); }
  async deleteUser(id: bigint, _reason: string, actorId: bigint) {
    const user = [...this.users.values()].find(x => x.id === id); if (!user || user.deletedAt || id === actorId) return false;
    user.active = false; user.deletedAt = new Date();
    for (const row of this.sessions.values()) if (row.user.id === id) row.revokedAt = new Date();
    return true;
  }
  async createUser(login: string, role: RoleCode, passwordHash: string) {
    if (this.users.has(login)) return null;
    const user = { id: BigInt(this.users.size + 1), login, role: { code: role }, passwordHash, active: true, mustChangePassword: true }; this.users.set(login, user); return user;
  }
  async updateUser(id: bigint, patch: {active?: boolean; role?: RoleCode; login?: string; reason?: string}, actorId: bigint) {
    const user = [...this.users.values()].find(x => x.id === id); if (!user || user.deletedAt || id === actorId) return null;
    if (patch.login) { if (this.users.has(patch.login) && this.users.get(patch.login) !== user) return null; this.users.delete(user.login); user.login = patch.login; this.users.set(user.login, user); }
    if (patch.active !== undefined) user.active = patch.active;
    if (patch.role) user.role.code = patch.role;
    for (const row of this.sessions.values()) if (row.user.id === id) row.revokedAt = new Date();
    return user;
  }
}
const origin = 'https://indecia.test';
const password = 'Synthetic-test-password-123!';
const digest = (s: string) => createHash('sha256').update(s).digest('hex');

test('Argon2id hashes differ by salt and verify only the correct password', async () => {
  const a = await hashPassword(password); const b = await hashPassword(password);
  assert.match(a, /^\$argon2id\$/); assert.notEqual(a, b);
  assert(await verifyPassword(a, password)); assert.equal(await verifyPassword(a, 'wrong'), false);
});
test('session auth enforces origin, CSRF, role changes, expiry and revocation', async () => {
  const store = new MemoryStore(); const encoded = await hashPassword(password);
  store.users.set('seller', { id: 1n, login: 'seller', passwordHash: encoded, active: true, mustChangePassword: false, role: { code: 'SELLER' } });
  const app = buildApp({ checkDatabase: async () => {}, auth: { store, publicOrigin: origin, secureCookies: true } });
  app.get('/finance-test', { config: { permission: 'finance.read' } }, async () => ({ secret: true }));
  app.get('/unguarded-test', async () => ({ secret: true }));
  try {
    assert.equal((await app.inject('/auth/me')).statusCode, 401);
    assert.equal((await app.inject({method:'POST',url:'/auth/login',payload:{login:'seller',password}})).statusCode,403);
    const bad = await app.inject({method:'POST',url:'/auth/login',headers:{origin},payload:{login:'seller',password:'wrong'}});
    assert.equal(bad.statusCode,401); assert.equal(bad.body.includes('passwordHash'),false);
    const login = await app.inject({method:'POST',url:'/auth/login',headers:{origin},payload:{login:'SELLER',password}});
    assert.equal(login.statusCode,200); const session = login.json(); const setCookie = String(login.headers['set-cookie']);
    assert.match(setCookie,/HttpOnly/); assert.match(setCookie,/Secure/); assert.match(setCookie,/SameSite=Strict/);
    assert.equal(session.permissions.includes('finance.read'),false);
    const cookie = setCookie.split(';')[0]!; const rawToken = cookie.split('=')[1]!;
    assert(store.sessions.has(digest(rawToken))); assert.equal(store.sessions.has(rawToken),false);
    assert.equal((await app.inject({url:'/auth/me',headers:{cookie}})).statusCode,200);
    assert.equal((await app.inject({url:'/admin/users',headers:{cookie}})).statusCode,403);
    assert.equal((await app.inject({url:'/finance-test',headers:{cookie}})).statusCode,403);
    assert.equal((await app.inject({url:'/unguarded-test',headers:{cookie}})).statusCode,403);
    assert.equal((await app.inject({method:'POST',url:'/auth/logout',headers:{origin,cookie}})).statusCode,403);
    assert.equal((await app.inject({method:'POST',url:'/auth/logout',headers:{origin:'https://evil.test',cookie,'x-csrf-token':session.csrfToken}})).statusCode,403);
    store.users.get('seller')!.role.code='ADMIN';
    assert.equal((await app.inject({url:'/finance-test',headers:{cookie}})).statusCode,200);
    store.sessions.get(digest(rawToken))!.expiresAt = new Date(0);
    assert.equal((await app.inject({url:'/auth/me',headers:{cookie}})).statusCode,401);
    store.sessions.get(digest(rawToken))!.expiresAt = new Date(Date.now()+100000);
    assert.equal((await app.inject({method:'POST',url:'/auth/logout',headers:{origin,cookie,'x-csrf-token':session.csrfToken}})).statusCode,204);
    assert.equal((await app.inject({url:'/auth/me',headers:{cookie}})).statusCode,401);
  } finally { await app.close(); }
});
test('temporary password restricts access; password rotation revokes sessions and grants current role only', async () => {
  const store = new MemoryStore();
  store.users.set('admin', {id:1n,login:'admin',passwordHash:await hashPassword(password),active:true,mustChangePassword:true,role:{code:'SUPERADMIN'}});
  const app=buildApp({checkDatabase:async()=>{},auth:{store,publicOrigin:origin,secureCookies:true}});
  try {
    const login=await app.inject({method:'POST',url:'/auth/login',headers:{origin},payload:{login:'admin',password}});
    const cookie=String(login.headers['set-cookie']).split(';')[0]!; const csrf=login.json().csrfToken;
    assert.equal((await app.inject({url:'/admin/users',headers:{cookie}})).statusCode,403);
    const wrong=await app.inject({method:'POST',url:'/auth/password',headers:{origin,cookie,'x-csrf-token':csrf},payload:{currentPassword:'incorrect',newPassword:'Another-valid-password-456!'}});
    assert.equal(wrong.statusCode,400);
    const changed=await app.inject({method:'POST',url:'/auth/password',headers:{origin,cookie,'x-csrf-token':csrf},payload:{currentPassword:password,newPassword:'Another-valid-password-456!'}});
    assert.equal(changed.statusCode,200); assert.equal(changed.json().user.mustChangePassword,false);
    assert.equal((await app.inject({url:'/auth/me',headers:{cookie}})).statusCode,401);
    const newCookie=String(changed.headers['set-cookie']).split(';')[0]!;
    const users=await app.inject({url:'/admin/users',headers:{cookie:newCookie}});
    assert.equal(users.statusCode,200);assert.equal(users.body.includes('passwordHash'),false);
    store.users.get('admin')!.active=false;
    assert.equal((await app.inject({url:'/auth/me',headers:{cookie:newCookie}})).statusCode,401);
  }finally{await app.close();}
});
test('role matrix excludes sensitive capabilities and user administration from administrator and seller',()=>{
  assert(permissionsByRole.SUPERADMIN.includes('config.manage'));
  assert.equal(permissionsByRole.ADMIN.includes('users.manage'),false);
  assert.equal(permissionsByRole.ADMIN.includes('config.manage'),false);
  assert.equal(permissionsByRole.SELLER.includes('finance.read'),false);
  assert(permissionsByRole.SELLER.includes('sales.read.own.today'));
  assert.equal(permissionsByRole.SELLER.includes('sales.read.all'),false);
});

test('user ABM edits login, disables/reactivates, and tombstones without losing identity', async () => {
  const store = new MemoryStore(); const encoded = await hashPassword(password);
  for (const [login, role, id] of [['super', 'SUPERADMIN', 1n], ['member', 'SELLER', 2n]] as const) store.users.set(login, { id, login, role: { code: role }, active: true, passwordHash: encoded, mustChangePassword: false });
  const app = buildApp({ checkDatabase: async () => {}, auth: { store, publicOrigin: origin, secureCookies: true } });
  try {
    const login = await app.inject({ method: 'POST', url: '/auth/login', headers: { origin }, payload: { login: 'super', password } });
    const headers = { origin, cookie: String(login.headers['set-cookie']).split(';')[0]!, 'x-csrf-token': login.json().csrfToken };
    const memberSession = await app.inject({ method: 'POST', url: '/auth/login', headers: { origin }, payload: { login: 'member', password } });
    const memberCookie = String(memberSession.headers['set-cookie']).split(';')[0]!;
    const update = await app.inject({ method: 'PATCH', url: '/admin/users/2', headers, payload: { login: 'Member.Renamed', active: false, reason: 'Cambio de acceso' } });
    assert.equal(update.statusCode, 200); assert.equal(update.json().user.login, 'member.renamed');
    assert.equal((await app.inject({ url: '/auth/me', headers: { cookie: memberCookie } })).statusCode, 401);
    assert.equal((await app.inject({ method: 'PATCH', url: '/admin/users/2', headers, payload: { active: true } })).statusCode, 200);
    assert.equal((await app.inject({ method: 'DELETE', url: '/admin/users/1', headers, payload: { reason: 'Borrar mi acceso' } })).statusCode, 409);
    assert.equal((await app.inject({ method: 'DELETE', url: '/admin/users/2', headers, payload: { reason: '   ' } })).statusCode, 400);
    assert.equal((await app.inject({ method: 'DELETE', url: '/admin/users/2', headers: { ...headers, 'x-csrf-token': '' }, payload: { reason: 'Baja definitiva' } })).statusCode, 403);
    assert.equal((await app.inject({ method: 'DELETE', url: '/admin/users/2', headers, payload: { reason: 'Baja definitiva' } })).statusCode, 204);
    assert.equal(store.users.get('member.renamed')!.id, 2n); assert(store.users.get('member.renamed')!.deletedAt);
    assert.equal((await app.inject({ url: '/admin/users', headers })).json().users.length, 1);
    assert.equal((await app.inject({ method: 'PATCH', url: '/admin/users/2', headers, payload: { active: true } })).statusCode, 409);
    assert.equal((await app.inject({ method: 'POST', url: '/auth/login', headers: { origin }, payload: { login: 'member.renamed', password } })).statusCode, 401);
    assert.equal((await app.inject({ method: 'POST', url: '/admin/users', headers, payload: { login: 'member.renamed', role: 'SELLER', password } })).statusCode, 409);
  } finally { await app.close(); }
});
