import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { buildApp, requestLogFields } from '../src/app.js';
import { FORBIDDEN_AUDIT_PER_MINUTE, hashPassword, SESSION_IDLE_MS, SESSION_MAX_MS, sessionEnding, verifyPassword } from '../src/auth/routes.js';
import { permissionsByRole, type RoleCode } from '../src/auth/policy.js';
import { decideLoginReservation, LOGIN_WINDOW_MS, passwordResetDecision, sessionRevokeDecision, type AccessEventInput, type AuthSession, type AuthStore, type AuthUser, type LoginLimit, type SessionInput } from '../src/auth/store.js';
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
  audits: Array<{ action: string; actorId: bigint; entityId: string; reason: string; changes: unknown }> = [];
  private byId(id: bigint) { return [...this.users.values()].find(x => x.id === id); }
  private revokeAll(id: bigint, detail: string) {
    let revoked = 0;
    for (const row of this.sessions.values()) if (row.user.id === id && !row.revokedAt) { row.revokedAt = new Date(); revoked++; this.events.push({ type: 'SESSION_REVOKED', userId: id, detail }); }
    return revoked;
  }
  // Las mismas reglas que el store de Prisma (sessionRevokeDecision y passwordResetDecision).
  private target(id: bigint, actorId: bigint, decide: (actorRole: string, targetRole: string | null) => string) {
    if (id === actorId) return { kind: 'self' as const };
    const actor = this.byId(actorId), found = this.byId(id), target = found && !found.deletedAt ? found : null;
    if (!actor?.active || actor.mustChangePassword) return { kind: 'forbidden' as const };
    const decision = decide(actor.role.code, target ? target.role.code : null);
    return decision === 'ok' && target ? { kind: 'ok' as const, target } : { kind: (decision === 'ok' ? 'not-found' : decision) as 'not-found' | 'forbidden' | 'target-not-seller' };
  }
  async revokeSessionsByAdmin(id: bigint, reason: string, actorId: bigint) {
    const locked = this.target(id, actorId, sessionRevokeDecision); if (locked.kind !== 'ok') return locked;
    const revoked = this.revokeAll(id, 'ADMIN');
    this.audits.push({ action: 'user.sessions.revoked', actorId, entityId: String(id), reason, changes: { revoked } });
    return { kind: 'ok' as const, revoked };
  }
  async resetPassword(id: bigint, passwordHash: string, reason: string, actorId: bigint) {
    const locked = this.target(id, actorId, passwordResetDecision); if (locked.kind !== 'ok') return locked;
    const target = locked.target;
    target.passwordHash = passwordHash; target.mustChangePassword = true;
    const revoked = this.revokeAll(id, 'PASSWORD_RESET');
    this.audits.push({ action: 'user.password.reset', actorId, entityId: String(id), reason, changes: { mustChangePassword: true, revokedSessions: revoked, byRole: this.byId(actorId)!.role.code } });
    return { kind: 'ok' as const, user: target };
  }
  async listSellers() { return [...this.users.values()].filter(user => !user.deletedAt && user.role.code === 'SELLER'); }
  async createUser(login: string, role: RoleCode, passwordHash: string) {
    if (this.users.has(login)) return null;
    const user = { id: BigInt(this.users.size + 1), login, role: { code: role }, passwordHash, active: true, mustChangePassword: true }; this.users.set(login, user); return user;
  }
  async updateUser(id: bigint, patch: {active?: boolean; role?: RoleCode; login?: string; reason?: string}, actorId: bigint) {
    const user = [...this.users.values()].find(x => x.id === id); if (!user || user.deletedAt || id === actorId) return null;
    const lastReset = [...this.audits].reverse().find(a => a.action === 'user.password.reset' && a.entityId === String(id));
    if (user.mustChangePassword && patch.role && patch.role !== 'SELLER' && patch.role !== user.role.code && lastReset && (lastReset.changes as { byRole?: string }).byRole !== 'SUPERADMIN') return 'TEMPORARY_PASSWORD_PENDING' as const;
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

test('user ABM edits login and disables/reactivates; there is no DELETE, and old tombstones stay locked out', async () => {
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
    // F3.8 (PR B): ya no se borra: DELETE /admin/users/:id no existe (404) y el usuario sigue igual.
    assert.equal((await app.inject({ method: 'DELETE', url: '/admin/users/2', headers, payload: { reason: 'Baja definitiva' } })).statusCode, 404);
    assert.equal(store.users.get('member.renamed')!.deletedAt, undefined);
    // Una baja vieja (deletedAt de antes de F3.8) sigue sin poder entrar ni editarse, y su login queda reservado.
    store.users.get('member.renamed')!.active = false; store.users.get('member.renamed')!.deletedAt = new Date();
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

// ── F3.8 PR B: cerrar sesiones y reiniciar contraseña (decisiones 7 y 8, D-140; CP-SEG-07) ──────────────────────────────
async function usersFixture() {
  const store = new MemoryStore(); const encoded = await hashPassword(password);
  for (const [login, role, id] of [['super', 'SUPERADMIN', 1n], ['duena', 'ADMIN', 2n], ['socia', 'ADMIN', 3n], ['vendedora', 'SELLER', 4n], ['baja', 'SELLER', 5n], ['super2', 'SUPERADMIN', 6n]] as const) store.users.set(login, { id, login, role: { code: role }, active: true, passwordHash: encoded, mustChangePassword: false, ...(login === 'baja' ? { deletedAt: new Date() } : {}) });
  const app = buildApp({ checkDatabase: async () => {}, auth: { store, publicOrigin: origin, secureCookies: true } });
  const signIn = async (login: string, pass = password) => { const r = await app.inject({ method: 'POST', url: '/auth/login', headers: { origin }, payload: { login, password: pass } }); return { response: r, headers: { origin, cookie: cookieOf(r), 'x-csrf-token': r.json().csrfToken as string } }; };
  return { store, app, signIn };
}

test('CP-SEG-07: Superadmin cierra las sesiones de un usuario sin desactivarlo; con motivo, auditado y nunca sobre sí mismo', async () => {
  const f = await usersFixture();
  try {
    const sup = await f.signIn('super'), v1 = await f.signIn('vendedora'), v2 = await f.signIn('vendedora');
    const ok = await f.app.inject({ method: 'POST', url: '/admin/users/4/sessions/revoke', headers: sup.headers, payload: { reason: '  Celular perdido  ' } });
    assert.equal(ok.statusCode, 200); assert.deepEqual(ok.json(), { revoked: 2 });
    for (const v of [v1, v2]) { const me = await f.app.inject({ url: '/auth/me', headers: { cookie: v.headers.cookie } }); assert.equal(me.statusCode, 401); assert.equal(me.json().code, 'SESSION_REVOKED'); }
    // CP-SEG-07: una operación de escritura desde un equipo con la sesión cerrada también da 401.
    const write = await f.app.inject({ method: 'POST', url: '/auth/password', headers: v1.headers, payload: { currentPassword: password, newPassword: 'Otra-clave-ficticia-456!' } });
    assert.equal(write.statusCode, 401); assert.equal(write.json().code, 'SESSION_REVOKED');
    assert.equal(f.store.users.get('vendedora')!.active, true, 'sin desactivar');
    assert.equal((await f.signIn('vendedora')).response.statusCode, 200, 'puede volver a entrar');
    assert.deepEqual(f.store.events.filter(e => e.type === 'SESSION_REVOKED' && e.detail === 'ADMIN').map(e => e.userId), [4n, 4n]);
    assert.deepEqual(f.store.audits.map(a => [a.action, a.actorId, a.entityId, a.reason]), [['user.sessions.revoked', 1n, '4', 'Celular perdido']]);
    const self = await f.app.inject({ method: 'POST', url: '/admin/users/1/sessions/revoke', headers: sup.headers, payload: { reason: 'Mi propia cuenta' } });
    assert.equal(self.statusCode, 409); assert.equal(self.json().code, 'SELF_NOT_ALLOWED');
    for (const reason of ['  ab  ', 'x'.repeat(256)]) assert.equal((await f.app.inject({ method: 'POST', url: '/admin/users/4/sessions/revoke', headers: sup.headers, payload: { reason } })).statusCode, 400, reason);
    // Los campos de más se descartan (como en el resto de las rutas de auth) y no cambian nada.
    assert.deepEqual((await f.app.inject({ method: 'POST', url: '/admin/users/4/sessions/revoke', headers: sup.headers, payload: { reason: 'Motivo válido', active: false } })).json(), { revoked: 1 });
    assert.equal(f.store.users.get('vendedora')!.active, true);
    const missing = await f.app.inject({ method: 'POST', url: '/admin/users/5/sessions/revoke', headers: sup.headers, payload: { reason: 'Baja vieja' } });
    assert.equal(missing.statusCode, 404); assert.equal(missing.json().code, 'USER_NOT_FOUND');
    // Administración no puede (es solo de Superadmin): 403 del permiso.
    const duena = await f.signIn('duena');
    assert.equal((await f.app.inject({ method: 'POST', url: '/admin/users/4/sessions/revoke', headers: duena.headers, payload: { reason: 'No corresponde' } })).statusCode, 403);
  } finally { await f.app.close(); }
});

test('D-140: reiniciar contraseña: Superadmin con cualquiera; Administración solo con una Vendedora; nunca consigo mismo', async () => {
  const f = await usersFixture();
  const temporary = 'Temporal-ficticia-123!';
  try {
    const sup = await f.signIn('super'), duena = await f.signIn('duena'), seller = await f.signIn('vendedora');
    // /auth/me de Administración trae el permiso nuevo; el de la vendedora, no.
    assert(duena.response.json().permissions.includes('users.reset_seller_password'));
    assert.equal(seller.response.json().permissions.includes('users.reset_seller_password'), false);
    const reset = await f.app.inject({ method: 'POST', url: '/admin/users/4/password-reset', headers: duena.headers, payload: { temporaryPassword: temporary, reason: 'Se olvidó la clave' } });
    assert.equal(reset.statusCode, 200); assert.deepEqual(reset.json().user, { id: '4', login: 'vendedora', role: 'SELLER', active: true, mustChangePassword: true });
    assert.equal(reset.body.includes(temporary), false); assert.equal(reset.body.includes('passwordHash'), false);
    const old = await f.app.inject({ url: '/auth/me', headers: { cookie: seller.headers.cookie } });
    assert.equal(old.statusCode, 401); assert.equal(old.json().code, 'SESSION_REVOKED');
    assert.equal((await f.signIn('vendedora')).response.statusCode, 401, 'la contraseña anterior ya no sirve');
    const fresh = await f.signIn('vendedora', temporary);
    assert.equal(fresh.response.statusCode, 200); assert.equal(fresh.response.json().user.mustChangePassword, true);
    // Con la contraseña temporal solo puede cambiarla (mustChangePassword).
    const pending = await f.app.inject({ url: '/admin/users/sellers', headers: fresh.headers });
    assert.equal(pending.statusCode, 403); assert.equal(pending.json().code, 'PASSWORD_CHANGE_REQUIRED');
    assert.deepEqual(f.store.events.filter(e => e.detail === 'PASSWORD_RESET').map(e => e.userId), [4n]);
    assert.equal(JSON.stringify(f.store.audits, (_k, v) => typeof v === 'bigint' ? String(v) : v).includes(temporary), false, 'la auditoría no guarda la contraseña');
    assert.deepEqual(f.store.audits.map(a => [a.action, a.actorId, a.entityId, a.reason]), [['user.password.reset', 2n, '4', 'Se olvidó la clave']]);
    // Administración: ni otro Administrador, ni un Superadmin, ni consigo misma.
    // `revisor` (M4 y M5): un id inexistente o dado de baja responde igual que "no es vendedora"; sobre sí misma, 409.
    for (const [id, status, code] of [['3', 403, 'TARGET_NOT_SELLER'], ['1', 403, 'TARGET_NOT_SELLER'], ['999', 403, 'TARGET_NOT_SELLER'], ['5', 403, 'TARGET_NOT_SELLER'], ['2', 409, 'SELF_NOT_ALLOWED']] as const) {
      const r = await f.app.inject({ method: 'POST', url: `/admin/users/${id}/password-reset`, headers: duena.headers, payload: { temporaryPassword: temporary, reason: 'No corresponde' } });
      assert.equal(r.statusCode, status, id); assert.equal(r.json().code, code, id);
    }
    // Superadmin: con otro Superadmin o con Administración sí; consigo mismo no.
    assert.equal((await f.app.inject({ method: 'POST', url: '/admin/users/6/password-reset', headers: sup.headers, payload: { temporaryPassword: temporary, reason: 'Reinicio de prueba' } })).statusCode, 200);
    assert.equal((await f.app.inject({ method: 'POST', url: '/admin/users/3/password-reset', headers: sup.headers, payload: { temporaryPassword: temporary, reason: 'Reinicio de prueba' } })).statusCode, 200);
    const self = await f.app.inject({ method: 'POST', url: '/admin/users/1/password-reset', headers: sup.headers, payload: { temporaryPassword: temporary, reason: 'Mi propia cuenta' } });
    assert.equal(self.statusCode, 409); assert.equal(self.json().code, 'SELF_NOT_ALLOWED');
    // Superadmin sí distingue un id inexistente.
    const missing = await f.app.inject({ method: 'POST', url: '/admin/users/999/password-reset', headers: sup.headers, payload: { temporaryPassword: temporary, reason: 'No existe' } });
    assert.equal(missing.statusCode, 404); assert.equal(missing.json().code, 'USER_NOT_FOUND');
    // `revisor` (M3): sin CSRF, 403.
    assert.equal((await f.app.inject({ method: 'POST', url: '/admin/users/4/password-reset', headers: { origin, cookie: sup.headers.cookie }, payload: { temporaryPassword: temporary, reason: 'Sin CSRF' } })).statusCode, 403);
    // Validación: contraseña de 12 a 128, motivo de 3 a 255 recortado, sin campos de más.
    for (const payload of [{ temporaryPassword: 'corta', reason: 'Motivo válido' }, { temporaryPassword: temporary, reason: '  a ' }, { temporaryPassword: 'x'.repeat(129), reason: 'Motivo válido' }])
      assert.equal((await f.app.inject({ method: 'POST', url: '/admin/users/4/password-reset', headers: sup.headers, payload })).statusCode, 400, JSON.stringify(payload));
    // Un campo de más (mustChangePassword: false) se descarta: el cambio obligatorio se mantiene.
    const extra = await f.app.inject({ method: 'POST', url: '/admin/users/4/password-reset', headers: sup.headers, payload: { temporaryPassword: temporary, reason: 'Motivo válido', mustChangePassword: false } });
    assert.equal(extra.statusCode, 200); assert.equal(extra.json().user.mustChangePassword, true);
    // La vendedora no puede (ni con otra vendedora).
    const v = await f.signIn('vendedora', temporary);
    assert.equal((await f.app.inject({ method: 'POST', url: '/admin/users/4/password-reset', headers: v.headers, payload: { temporaryPassword: temporary, reason: 'No corresponde' } })).statusCode, 403);
  } finally { await f.app.close(); }
});

test('D-140: GET /admin/users/sellers: solo vendedoras sin baja, solo con users.reset_seller_password', async () => {
  const f = await usersFixture();
  try {
    const duena = await f.signIn('duena');
    const list = await f.app.inject({ url: '/admin/users/sellers', headers: duena.headers });
    assert.equal(list.statusCode, 200);
    assert.deepEqual(list.json(), { users: [{ id: '4', login: 'vendedora', role: 'SELLER', active: true, mustChangePassword: false }] });
    assert.equal((await f.app.inject({ url: '/admin/users', headers: duena.headers })).statusCode, 403, 'Administración no ve la lista completa');
    const seller = await f.signIn('vendedora');
    assert.equal((await f.app.inject({ url: '/admin/users/sellers', headers: seller.headers })).statusCode, 403);
  } finally { await f.app.close(); }
});

test('passwordResetDecision: la regla del destino, aparte de la ruta', () => {
  assert.equal(passwordResetDecision('SUPERADMIN', 'SUPERADMIN'), 'ok');
  assert.equal(passwordResetDecision('ADMIN', 'SELLER'), 'ok');
  assert.equal(passwordResetDecision('ADMIN', 'ADMIN'), 'target-not-seller');
  assert.equal(passwordResetDecision('ADMIN', 'SUPERADMIN'), 'target-not-seller');
  assert.equal(passwordResetDecision('SELLER', 'SELLER'), 'forbidden');
  assert.equal(passwordResetDecision('ADMIN', null), 'target-not-seller', 'inexistente: igual que no vendedora');
  assert.equal(passwordResetDecision('SUPERADMIN', null), 'not-found');
  assert.equal(sessionRevokeDecision('ADMIN', 'SELLER'), 'forbidden');
  assert.equal(sessionRevokeDecision('SUPERADMIN', null), 'not-found');
});

test('M-1 de `seguridad`: una cuenta con contraseña temporal pendiente no se asciende hasta que Superadmin la reinicie', async () => {
  const f = await usersFixture();
  const temporary = 'Temporal-ficticia-123!';
  try {
    const sup = await f.signIn('super'), duena = await f.signIn('duena');
    assert.equal((await f.app.inject({ method: 'POST', url: '/admin/users/4/password-reset', headers: duena.headers, payload: { temporaryPassword: temporary, reason: 'Se olvidó la clave' } })).statusCode, 200);
    const promote = await f.app.inject({ method: 'PATCH', url: '/admin/users/4', headers: sup.headers, payload: { role: 'ADMIN', reason: 'Ascenso ficticio' } });
    assert.equal(promote.statusCode, 409); assert.equal(promote.json().code, 'TEMPORARY_PASSWORD_PENDING');
    assert.equal(f.store.users.get('vendedora')!.role.code, 'SELLER');
    // Superadmin la reinicia (la contraseña temporal ahora la conoce solo Superadmin) y el ascenso pasa.
    assert.equal((await f.app.inject({ method: 'POST', url: '/admin/users/4/password-reset', headers: sup.headers, payload: { temporaryPassword: 'Otra-temporal-456!', reason: 'Reinicio de Superadmin' } })).statusCode, 200);
    assert.equal((await f.app.inject({ method: 'PATCH', url: '/admin/users/4', headers: sup.headers, payload: { role: 'ADMIN', reason: 'Ascenso ficticio' } })).statusCode, 200);
  } finally { await f.app.close(); }
});
