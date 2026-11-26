import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { buildApp, requestLogFields } from '../src/app.js';
import { FORBIDDEN_AUDIT_PER_MINUTE, hashPassword, SESSION_IDLE_MS, SESSION_MAX_MS, sessionEnding, verifyPassword } from '../src/auth/routes.js';
import { permissionsByRole, type RoleCode } from '../src/auth/policy.js';
import { decideLoginReservation, LOGIN_WINDOW_MS, type AccessEventInput, type AuthSession, type AuthStore, type AuthUser, type LoginLimit, type SessionInput } from '../src/auth/store.js';
import { DomainError } from '../src/treasury/money.js';

// Datos ficticios. El store en memoria usa la MISMA regla de reserva que el de Prisma (decideLoginReservation); la
// atomicidad contra MySQL la prueba scripts/verify-auth.mjs.
class MemoryStore implements AuthStore {
  users = new Map<string, AuthUser>(); sessions = new Map<string, AuthSession>();
  events: AccessEventInput[] = []; failAccess = false; touches = 0; nextId = 1n;
  throttle = new Map<string, { windowStart: number; attempts: number }>();
  passwordAttempts = new Map<string, number>();
  async findUser(login: string) { return this.users.get(login) ?? null; }
  async findSession(hash: string) { return this.sessions.get(hash) ?? null; }
  async createSession(input: SessionInput, expectedHash: string) {
    const user = [...this.users.values()].find(x => x.id === input.userId);
    if (!user?.active || user.passwordHash !== expectedHash) return false;
    this.sessions.set(input.tokenHash, { id: this.nextId++, ...input, revokedAt: null, user }); return true;
  }
  async revokeSession(hash: string) { const row = this.sessions.get(hash); if (!row || row.revokedAt) return false; row.revokedAt = new Date(); return true; }
  async expireSession(hash: string, now: Date) { const row = this.sessions.get(hash); if (!row || row.revokedAt) return false; row.revokedAt = now; return true; }
  async touchSession(id: bigint, now: Date) {
    for (const row of this.sessions.values()) if (row.id === id && !row.revokedAt && row.lastSeenAt.getTime() < now.getTime() - 60_000) { row.lastSeenAt = now; this.touches++; }
  }
  async changePassword(id: bigint, expected: string, passwordHash: string, session: SessionInput) {
    const user = [...this.users.values()].find(x => x.id === id);
    if (!user || user.passwordHash !== expected) return false;
    user.passwordHash = passwordHash; user.mustChangePassword = false;
    for (const row of this.sessions.values()) if (row.user.id === id) row.revokedAt = new Date();
    return this.createSession(session, passwordHash);
  }
  // El límite del cambio de contraseña (sin cambios): 30 por IP y 5 por usuario, contando todos los intentos.
  async consumeLoginAttempt(keys: string[]) {
    const counts = keys.map(key => { const next = (this.passwordAttempts.get(key) ?? 0) + 1; this.passwordAttempts.set(key, next); return next; });
    return counts.every((count, index) => count <= (index === 0 ? 30 : 5));
  }
  async reserveLoginAttempt(limits: LoginLimit[], now: Date) {
    const rows = limits.map(limit => {
      let row = this.throttle.get(limit.keyHash);
      if (!row || row.windowStart < now.getTime() - LOGIN_WINDOW_MS) { row = { windowStart: now.getTime(), attempts: 0 }; this.throttle.set(limit.keyHash, row); }
      return row;
    });
    const decision = decideLoginReservation(limits, rows.map(row => row.attempts));
    for (const index of decision.increment) rows[index]!.attempts++;
    return { allowed: decision.allowed, locked: decision.locked };
  }
  async releaseLoginAttempt(keys: string[], reservedAt: Date) {
    for (const key of keys) { const row = this.throttle.get(key); if (row && row.windowStart <= reservedAt.getTime()) row.attempts = Math.max(0, row.attempts - 1); }
  }
  async recordAccess(event: AccessEventInput) { if (this.failAccess) throw new Error('access store down'); this.events.push(event); }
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
const cookieOf = (response: { headers: Record<string, unknown> }) => String(response.headers['set-cookie']).split(';')[0]!;
const json = (value: unknown) => JSON.stringify(value, (_key, item) => typeof item === 'bigint' ? String(item) : item);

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
    // F3.8: un `expiresAt` vencido da 401 SESSION_EXPIRED y la sesión queda revocada (no revive al corregir la fecha).
    store.sessions.get(digest(rawToken))!.expiresAt = new Date(0);
    const expired = await app.inject({url:'/auth/me',headers:{cookie}});
    assert.equal(expired.statusCode,401); assert.equal(expired.json().code,'SESSION_EXPIRED');
    store.sessions.get(digest(rawToken))!.expiresAt = new Date(Date.now()+100000);
    assert.equal((await app.inject({url:'/auth/me',headers:{cookie}})).statusCode,401);
    const again = await app.inject({method:'POST',url:'/auth/login',headers:{origin},payload:{login:'seller',password}});
    const againCookie = cookieOf(again);
    assert.equal((await app.inject({method:'POST',url:'/auth/logout',headers:{origin,cookie:againCookie,'x-csrf-token':again.json().csrfToken}})).statusCode,204);
    assert.equal((await app.inject({url:'/auth/me',headers:{cookie:againCookie}})).statusCode,401);
    assert.equal(store.events.filter(e => e.type === 'SESSION_REVOKED' && e.detail === 'LOGOUT').length, 1);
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

// ── F3.8 ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
const T0 = new Date('2026-11-26T12:00:00.000Z');
const minutes = (n: number) => new Date(T0.getTime() + n * 60_000);
async function fixture(users: Array<[string, RoleCode]> = [['vendedora.ficticia', 'SELLER'], ['duena.ficticia', 'ADMIN']]) {
  const store = new MemoryStore(); const encoded = await hashPassword(password);
  users.forEach(([login, role], index) => store.users.set(login, { id: BigInt(index + 1), login, role: { code: role }, active: true, passwordHash: encoded, mustChangePassword: false }));
  let now = T0;
  const app = buildApp({ checkDatabase: async () => {}, auth: { store, publicOrigin: origin, secureCookies: true, now: () => now } });
  app.get('/finance-test', { config: { permission: 'finance.read' } }, async () => ({ secret: true }));
  app.post('/domain-test', { config: { permission: 'sales.write' } }, async () => { throw new DomainError(403, 'OPERATION_PERMISSION_REQUIRED', 'No tenés permiso para esta operación.'); });
  const login = (name: string, pass = password, remoteAddress = '127.0.0.9') => app.inject({ method: 'POST', url: '/auth/login', remoteAddress, headers: { origin }, payload: { login: name, password: pass } });
  return { store, app, login, setNow: (value: Date) => { now = value; } };
}

test('CP-SEG-05: la sesión vence a los 30 min sin uso (29 entra, 31 no) y queda revocada con un solo SESSION_IDLE', async () => {
  assert.equal(SESSION_IDLE_MS, 30 * 60_000); assert.equal(SESSION_MAX_MS, 12 * 60 * 60_000);
  const f = await fixture();
  try {
    const login = await f.login('vendedora.ficticia'); assert.equal(login.statusCode, 200);
    const cookie = cookieOf(login);
    // La cookie dura 12 h y expiresAt queda en createdAt + 12 h.
    assert.match(String(login.headers['set-cookie']), /Max-Age=43200/);
    const row = [...f.store.sessions.values()][0]!;
    assert.equal(row.createdAt.toISOString(), T0.toISOString()); assert.equal(row.expiresAt.getTime() - row.createdAt.getTime(), SESSION_MAX_MS);
    f.setNow(minutes(29));
    assert.equal((await f.app.inject({ url: '/auth/me', headers: { cookie } })).statusCode, 200);
    f.setNow(minutes(29 + 31));
    const idle = await f.app.inject({ url: '/auth/me', headers: { cookie } });
    assert.equal(idle.statusCode, 401); assert.equal(idle.json().code, 'SESSION_IDLE');
    assert.match(String(idle.headers['set-cookie']), /indecia_session=;/, 'borra la cookie');
    assert(row.revokedAt, 'la sesión queda revocada');
    const after = await f.app.inject({ url: '/auth/me', headers: { cookie } });
    assert.equal(after.statusCode, 401); assert.equal(after.json().code, 'SESSION_REVOKED', 'M-4: la sesión revocada responde con su código');
    assert.deepEqual(f.store.events.filter(e => e.type === 'SESSION_IDLE').map(e => [e.userId, e.route, e.status]), [[1n, '/auth/me', 401]]);
  } finally { await f.app.close(); }
});

test('CP-SEG-05: con actividad cada 10 min, a las 12 h + 1 s da 401 SESSION_EXPIRED (se recalcula en el servidor)', async () => {
  const f = await fixture();
  try {
    const cookie = cookieOf(await f.login('duena.ficticia'));
    for (let m = 10; m < 12 * 60; m += 10) { f.setNow(minutes(m)); assert.equal((await f.app.inject({ url: '/auth/me', headers: { cookie } })).statusCode, 200, `a los ${m} min`); }
    f.setNow(new Date(T0.getTime() + SESSION_MAX_MS - 1000));
    assert.equal((await f.app.inject({ url: '/auth/me', headers: { cookie } })).statusCode, 200);
    // Aunque alguien corriera `expiresAt` en la base, el tope de 12 h se calcula contra createdAt.
    [...f.store.sessions.values()][0]!.expiresAt = new Date(T0.getTime() + 48 * 60 * 60_000);
    f.setNow(new Date(T0.getTime() + SESSION_MAX_MS + 1000));
    const expired = await f.app.inject({ url: '/auth/me', headers: { cookie } });
    assert.equal(expired.statusCode, 401); assert.equal(expired.json().code, 'SESSION_EXPIRED');
    assert.equal(f.store.events.filter(e => e.type === 'SESSION_EXPIRED').length, 1);
  } finally { await f.app.close(); }
});

test('CP-SEG-05: dos pedidos dentro del mismo minuto escriben lastSeenAt una sola vez', async () => {
  const f = await fixture();
  try {
    const cookie = cookieOf(await f.login('vendedora.ficticia'));
    f.setNow(new Date(T0.getTime() + 61_000)); await f.app.inject({ url: '/auth/me', headers: { cookie } });
    f.setNow(new Date(T0.getTime() + 90_000)); await f.app.inject({ url: '/auth/me', headers: { cookie } });
    assert.equal(f.store.touches, 1);
    f.setNow(new Date(T0.getTime() + 125_000)); await f.app.inject({ url: '/auth/me', headers: { cookie } });
    assert.equal(f.store.touches, 2);
    // Si la escritura de lastSeenAt falla, el pedido sigue igual.
    f.store.touchSession = async () => { throw new Error('db down'); };
    f.setNow(new Date(T0.getTime() + 300_000));
    assert.equal((await f.app.inject({ url: '/auth/me', headers: { cookie } })).statusCode, 200);
  } finally { await f.app.close(); }
});

test('sessionEnding: gana el vencimiento que pasó primero; sin fechas, nunca deja pasar', () => {
  const base = { createdAt: T0, lastSeenAt: T0, expiresAt: new Date(T0.getTime() + SESSION_MAX_MS) };
  assert.equal(sessionEnding(base, minutes(29)), null);
  assert.equal(sessionEnding(base, minutes(30)), 'SESSION_IDLE');
  assert.equal(sessionEnding({ ...base, lastSeenAt: minutes(12 * 60 - 1) }, minutes(12 * 60 + 40)), 'SESSION_EXPIRED');
  assert.equal(sessionEnding({ ...base, lastSeenAt: minutes(60) }, minutes(12 * 60 + 1)), 'SESSION_IDLE');
  assert.equal(sessionEnding({ ...base, lastSeenAt: undefined as unknown as Date }, minutes(1)), 'INVALID');
});

test('CP-SEG-06: 5 fallidos y el sexto da 429 aun con la contraseña correcta, con un solo LOGIN_LOCKED; vence con la ventana', async () => {
  const f = await fixture();
  try {
    for (let i = 0; i < 5; i++) assert.equal((await f.login('duena.ficticia', 'contraseña-mala-ficticia')).statusCode, 401);
    for (let i = 0; i < 3; i++) {
      const locked = await f.login('duena.ficticia');
      assert.equal(locked.statusCode, 429); assert.equal(locked.headers['retry-after'], '900');
    }
    assert.deepEqual(f.store.events.filter(e => e.type === 'LOGIN_LOCKED').map(e => [e.userId, e.detail, e.status]), [[2n, 'LOGIN_IP', 429]]);
    assert.equal(f.store.events.filter(e => e.type === 'LOGIN_FAILED').length, 5);
    // El bloqueo de un usuario no afecta a otro (desde el mismo equipo).
    assert.equal((await f.login('vendedora.ficticia')).statusCode, 200);
    // Desde otro equipo, la dueña entra (el tope por login + IP es por equipo).
    assert.equal((await f.login('duena.ficticia', password, '127.0.0.77')).statusCode, 200);
    // Pasada la ventana, vuelve a entrar desde el mismo equipo.
    f.setNow(minutes(16));
    assert.equal((await f.login('duena.ficticia')).statusCode, 200);
  } finally { await f.app.close(); }
});

test('CP-SEG-06: 4 fallidos, un acierto y un fallido no bloquean (el acierto descuenta su reserva)', async () => {
  const f = await fixture();
  try {
    for (let i = 0; i < 4; i++) assert.equal((await f.login('duena.ficticia', 'contraseña-mala-ficticia')).statusCode, 401);
    assert.equal((await f.login('duena.ficticia')).statusCode, 200);
    assert.equal((await f.login('duena.ficticia', 'contraseña-mala-ficticia')).statusCode, 401, 'el quinto fallido todavía no bloquea');
    assert.equal((await f.login('duena.ficticia')).statusCode, 429, 'con 5 fallidos, el siguiente sí');
    assert.equal(f.store.events.filter(e => e.type === 'LOGIN_OK').length, 1);
  } finally { await f.app.close(); }
});

test('CP-SEG-06: 20 fallidos por login desde cualquier equipo y 30 por IP', async () => {
  const f = await fixture();
  try {
    for (let i = 0; i < 20; i++) assert.equal((await f.login('duena.ficticia', 'contraseña-mala-ficticia', `127.0.1.${Math.floor(i / 4) + 1}`)).statusCode, 401);
    assert.equal((await f.login('duena.ficticia', password, '127.0.9.9')).statusCode, 429, 'desde un equipo nuevo, bloqueada por login');
    assert.deepEqual(f.store.events.filter(e => e.type === 'LOGIN_LOCKED').map(e => e.detail), ['LOGIN']);
    for (let i = 0; i < 30; i++) assert.equal((await f.login(`nadie${i}.ficticio`, 'x', '127.0.5.5')).statusCode, 401);
    assert.equal((await f.login('vendedora.ficticia', password, '127.0.5.5')).statusCode, 429, 'la IP con 30 fallidos queda bloqueada');
    assert.deepEqual(f.store.events.filter(e => e.type === 'LOGIN_LOCKED').map(e => e.detail), ['LOGIN', 'IP']);
  } finally { await f.app.close(); }
});

test('CP-SEG-06: carrera de 20 logins erróneos en paralelo: como máximo 5 llegan a verificar la contraseña', async () => {
  const f = await fixture();
  try {
    const responses = await Promise.all(Array.from({ length: 20 }, () => f.login('duena.ficticia', 'contraseña-mala-ficticia')));
    assert.equal(responses.filter(r => r.statusCode === 401).length, 5);
    assert.equal(responses.filter(r => r.statusCode === 429).length, 15);
  } finally { await f.app.close(); }
});

test('CP-SEG-06: un login inexistente y uno existente dan exactamente las mismas respuestas', async () => {
  const f = await fixture();
  try {
    const shape = (r: Awaited<ReturnType<typeof f.login>>) => [r.statusCode, r.body, r.headers['retry-after'] ?? null, r.headers['set-cookie'] ?? null];
    const known = [], unknown = [];
    for (let i = 0; i < 7; i++) known.push(shape(await f.login('duena.ficticia', 'contraseña-mala-ficticia', '127.0.3.1')));
    for (let i = 0; i < 7; i++) unknown.push(shape(await f.login('inexistente.ficticia', 'contraseña-mala-ficticia', '127.0.3.2')));
    assert.deepEqual(unknown, known);
    const failed = f.store.events.filter(e => e.type === 'LOGIN_FAILED');
    assert.deepEqual(failed.filter(e => e.userId === null).map(e => e.detail), Array(5).fill('UNKNOWN_LOGIN'));
  } finally { await f.app.close(); }
});

test('CP-SEG-06: el texto del login y la contraseña ficticios no aparecen en ninguna fila de AccessEvent', async () => {
  const f = await fixture();
  try {
    const typed = 'Clave.Escrita.En.El.Usuario';
    await f.login(typed, 'contraseña-secreta-ficticia');
    await f.login('duena.ficticia', 'contraseña-secreta-ficticia');
    const ok = await f.login('duena.ficticia');
    await f.app.inject({ url: '/finance-test?buscar=Persona+Ficticia', headers: { cookie: cookieOf(ok) } });
    const rows = json(f.store.events);
    for (const secret of [typed, typed.toLowerCase(), 'duena.ficticia', 'contraseña-secreta-ficticia', password, 'Persona', cookieOf(ok).split('=')[1]!, ok.json().csrfToken]) assert.equal(rows.includes(secret), false, secret);
    assert.deepEqual(Object.keys(f.store.events[0]!).sort(), ['detail', 'ip', 'method', 'route', 'status', 'type', 'userId']);
  } finally { await f.app.close(); }
});

test('CP-SEG-06: el cambio de contraseña conserva su límite (5 por usuario)', async () => {
  const f = await fixture();
  try {
    const login = await f.login('duena.ficticia');
    const headers = { origin, cookie: cookieOf(login), 'x-csrf-token': login.json().csrfToken };
    for (let i = 0; i < 5; i++) assert.equal((await f.app.inject({ method: 'POST', url: '/auth/password', headers, payload: { currentPassword: 'incorrecta', newPassword: 'Otra-clave-ficticia-456!' } })).statusCode, 400);
    assert.equal((await f.app.inject({ method: 'POST', url: '/auth/password', headers, payload: { currentPassword: password, newPassword: 'Otra-clave-ficticia-456!' } })).statusCode, 429);
  } finally { await f.app.close(); }
});

test('CP-SEG-02: un 403 de permiso queda en AccessEvent con la ruta plantilla, sin la query; y los del dominio con su código', async () => {
  const f = await fixture();
  try {
    const login = await f.login('vendedora.ficticia');
    const headers = { origin, cookie: cookieOf(login), 'x-csrf-token': login.json().csrfToken };
    assert.equal((await f.app.inject({ url: '/finance-test?documento=30111222&nombre=Persona', headers })).statusCode, 403);
    assert.equal((await f.app.inject({ method: 'POST', url: '/domain-test?x=1', headers, payload: {} })).statusCode, 403);
    const forbidden = f.store.events.filter(e => e.type === 'FORBIDDEN');
    assert.deepEqual(forbidden.map(e => [e.userId, e.method, e.route, e.status, e.code]), [
      [1n, 'GET', '/finance-test', 403, 'PERMISSION_REQUIRED'],
      [1n, 'POST', '/domain-test', 403, 'OPERATION_PERMISSION_REQUIRED'],
    ]);
    assert.equal(json(forbidden).includes('30111222'), false);
  } finally { await f.app.close(); }
});

test('CP-SEG-02: un 403 de origen o de CSRF queda auditado; sin sesión, con userId null', async () => {
  const f = await fixture();
  try {
    assert.equal((await f.app.inject({ method: 'POST', url: '/auth/login', remoteAddress: '127.0.4.4', headers: { origin: 'https://evil.test' }, payload: { login: 'duena.ficticia', password } })).statusCode, 403);
    const login = await f.login('vendedora.ficticia');
    assert.equal((await f.app.inject({ method: 'POST', url: '/auth/logout', headers: { origin, cookie: cookieOf(login), 'x-csrf-token': 'f'.repeat(64) } })).statusCode, 403);
    const forbidden = f.store.events.filter(e => e.type === 'FORBIDDEN');
    assert.deepEqual(forbidden.map(e => [e.userId, e.route, e.code, e.ip]), [[null, '/auth/login', 'ORIGIN_NOT_ALLOWED', '127.0.4.4'], [1n, '/auth/logout', 'CSRF_INVALID', '127.0.0.1']]);
  } finally { await f.app.close(); }
});

test('CP-SEG-02: los 403 auditados tienen un tope por usuario por minuto, y una falla de la auditoría nunca cambia la respuesta', async () => {
  const f = await fixture();
  try {
    const login = await f.login('vendedora.ficticia');
    const headers = { cookie: cookieOf(login) };
    for (let i = 0; i < FORBIDDEN_AUDIT_PER_MINUTE + 10; i++) assert.equal((await f.app.inject({ url: '/finance-test', headers })).statusCode, 403);
    assert.equal(f.store.events.filter(e => e.type === 'FORBIDDEN').length, FORBIDDEN_AUDIT_PER_MINUTE);
    f.setNow(new Date(T0.getTime() + 61_000));
    await f.app.inject({ url: '/finance-test', headers });
    assert.equal(f.store.events.filter(e => e.type === 'FORBIDDEN').length, FORBIDDEN_AUDIT_PER_MINUTE + 1);
    f.store.failAccess = true;
    assert.equal((await f.app.inject({ url: '/finance-test', headers })).statusCode, 403);
    assert.equal((await f.login('duena.ficticia', 'contraseña-mala-ficticia')).statusCode, 401);
    assert.equal((await f.login('duena.ficticia')).statusCode, 200);
  } finally { await f.app.close(); }
});

test('M-5: el log de cada pedido lleva el método y la plantilla de la ruta, nunca la URL real ni la query', async () => {
  const app = buildApp({ checkDatabase: async () => {} });
  const seen: unknown[] = [];
  app.get('/people/:id', async request => { seen.push(requestLogFields(request)); return {}; });
  try {
    await app.inject({ url: '/people/42?nombre=Persona+Ficticia&documento=30111222' });
    assert.deepEqual(seen, [{ method: 'GET', route: '/people/:id' }]);
    assert.equal(JSON.stringify(seen).includes('Persona'), false);
  } finally { await app.close(); }
});
