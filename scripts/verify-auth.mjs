// Local integration check: creates isolated synthetic users, then removes its own rows.
// Correr solo contra una base de prueba descartable, con DATABASE_URL en la línea de comandos (nunca el .env):
//   DATABASE_URL=mysql://indecia:...@127.0.0.1:3317/indecia_auth_test_dev node --import tsx scripts/verify-auth.mjs
// (en CI, la base es indecia_flow_ci_dev).
// F3.8: también CP-SEG-02 (403 auditados, el del dominio con rollback), CP-SEG-05 (lastSeenAt e inactividad, con reloj
// inyectado), CP-SEG-06 (bloqueo del login, carrera, respuestas iguales, sin el login ni la contraseña en AccessEvent) y
// la purga de retención. F3.8 PR B: cerrar sesiones y reiniciar contraseña (CP-SEG-07, D-140), sin DELETE de usuarios,
// y la purga de `raw` de las importaciones a los 90 días. Datos ficticios.
import assert from 'node:assert/strict';
import { Prisma } from '@prisma/client';
import { randomBytes, createHash } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { buildApp } from '../apps/api/src/app.ts';
import { createDatabase } from '../apps/api/src/database.ts';
import { prismaAuthStore, purgeAccessData } from '../apps/api/src/auth/store.ts';
import { hashPassword } from '../apps/api/src/auth/routes.ts';
import { runOperation } from '../apps/api/src/treasury/operation.ts';
import { DomainError } from '../apps/api/src/treasury/money.ts';
import { retentionCutoff, runRetentionPurge, RETENTION_PURGE_JOB } from '../apps/api/src/retention.ts';
import { businessDate } from '../apps/api/src/commerce/calculation.ts';
import { purgeImportRaw } from '../apps/api/src/imports/raw-purge.ts';
import { applyPreparedPersons, PERSON_IMPORT_BATCH } from '../apps/api/src/imports/personas.ts';
import { applyPreparedProducts, PRODUCT_IMPORT_BATCH } from '../apps/api/src/imports/products.ts';
const url = new URL(process.env.DATABASE_URL ?? '');
// Lista cerrada de bases (`revisor`, M2): la de prueba local fija y la de CI. La purga de este script es global.
const allowedDatabases = ['indecia_auth_test_dev', 'indecia_flow_ci_dev'];
if (!['127.0.0.1', 'localhost'].includes(url.hostname) || !allowedDatabases.includes(decodeURIComponent(url.pathname.slice(1)))) throw new Error(`This check only runs against ${allowedDatabases.join(' or ')} on localhost.`);
const db = createDatabase();
// Solo en esta verificación (nunca en apps/api/src): para forzar el orden de la carrera reinicio/ascenso sin depender del
// tiempo de argon2, se sabe qué método del store abrió cada transacción y, mientras `txGate` está puesto, su `tx` pasa por
// un envoltorio. Con `txGate` en null, el envoltorio no cambia nada.
const storeMethod = new AsyncLocalStorage();
let txGate = null;
const realTransaction = db.$transaction.bind(db);
db.$transaction = (...args) => {
  const gate = txGate, method = storeMethod.getStore();
  if (gate && method && typeof args[0] === 'function') { const work = args[0]; args = [tx => work(gate(tx, method)), ...args.slice(1)]; }
  return realTransaction(...args);
};
const authStore = new Proxy(prismaAuthStore(db), { get: (target, prop) => typeof target[prop] === 'function' ? (...args) => storeMethod.run(String(prop), () => target[prop](...args)) : target[prop] });
const prefix = `authcheck_${randomBytes(5).toString('hex')}`;
const password = randomBytes(24).toString('hex');
const wrongPassword = `ficticia-mala-${randomBytes(6).toString('hex')}`;
const ids = [];
const rawBatchIds = [], rawProductBatchIds = [], rawPersonIds = [];
const originalRoleIds = [];
const randomIp = () => `127.${randomBytes(1)[0] || 1}.${randomBytes(1)[0] || 1}.${randomBytes(1)[0] || 1}`;
const remoteAddress = randomIp();
const ips = new Set([remoteAddress]);
const sha = value => createHash('sha256').update(value).digest('hex');
const throttleKeys = new Set(['ip:', 'password-ip:'].map(label => sha(label + remoteAddress)));
const track = (name, ip = remoteAddress) => { ips.add(ip); for (const key of [`login:${name}`, `login-ip:${name}\n${ip}`, `ip:${ip}`, `password-ip:${ip}`]) throttleKeys.add(sha(key)); };
const origin = 'http://127.0.0.1:5173';
// Reloj de la API: el real más un corrimiento que solo se mueve al final (CP-SEG-05), así no se esperan minutos reales.
let offset = 0;
const app = buildApp({ checkDatabase: async () => { await db.role.count(); }, auth: { store: authStore, publicOrigin: origin, secureCookies: false, now: () => new Date(Date.now() + offset) } });
// These routes exist only inside this integration check, never in the application server.
app.get('/test/finance', { config: { permission: 'finance.read' } }, async () => ({ allowed: true }));
app.get('/test/config', { config: { permission: 'config.manage' } }, async () => ({ allowed: true }));
app.get('/test/default-deny', async () => ({ unreachable: true }));
// CP-SEG-02 (B2): un 403 del dominio DENTRO de runOperation, después de escribir: la transacción se revierte y el 403
// igual queda en AccessEvent. El actor sale del usuario de la vendedora ficticia (solo en esta prueba).
let domainActor = null; const domainMarker = `${prefix}-rollback`;
app.post('/test/domain-forbidden', { config: { permission: 'shifts.close.own' } }, async request => runOperation(db, domainActor, 'shift.close', request.body.idempotencyKey, {}, async (tx, ctx) => {
  await tx.auditEvent.create({ data: { actorId: ctx.actor.id, action: 'verify.rollback', entity: 'Verify', entityId: domainMarker } });
  throw new DomainError(403, 'DIFFERENCE_ADMIN_REQUIRED', 'Administración debe registrar esta diferencia.');
}));
function call(method, path, session, body, headers = {}, ip = remoteAddress) {
  return app.inject({ method, url: path, remoteAddress: ip, headers: { origin, ...(session ? { cookie: session.cookie, 'x-csrf-token': session.csrfToken } : {}), ...headers }, ...(body === undefined ? {} : { payload: body }) });
}
function fromResponse(r) {
  const raw = r.headers['set-cookie'];
  assert.equal(typeof raw, 'string');
  assert(raw.includes('HttpOnly')); assert(raw.includes('SameSite=Strict'));
  return { ...r.json(), cookie: raw.split(';')[0] };
}
async function login(name, pass = password, ip = remoteAddress) {
  track(name, ip);
  const r = await call('POST', '/auth/login', null, { login: name, password: pass }, {}, ip);
  assert.equal(r.statusCode, 200, 'Synthetic account should authenticate');
  return fromResponse(r);
}
const attempt = (name, pass, ip) => { track(name, ip); return call('POST', '/auth/login', null, { login: name, password: pass }, {}, ip); };
// onResponse escribe después de enviar la respuesta: se espera la fila (como mucho 3 s).
async function eventually(read, check, message) {
  for (let i = 0; i < 60; i++) { const value = await read(); if (check(value)) return value; await new Promise(resolve => setTimeout(resolve, 50)); }
  assert.fail(message);
}
async function createUser(suffix, roleCode, hash) {
  let role = await db.role.findUnique({ where: { code: roleCode } });
  if (!role) { role = await db.role.create({ data: { code: roleCode } }); originalRoleIds.push(role.id); }
  const user = await db.user.create({ data: { login: `${prefix}_${suffix}`, passwordHash: hash, roleId: role.id, mustChangePassword: false } });
  ids.push(user.id); return user;
}
try {
  const hash = await hashPassword(password);
  for (const roleCode of ['SUPERADMIN', 'ADMIN', 'SELLER']) await createUser(roleCode.toLowerCase(), roleCode, hash);
  assert.equal((await call('GET', '/auth/me')).statusCode, 401);
  assert.equal((await call('POST', '/auth/login', null, { login: `${prefix}_seller`, password }, { origin: 'https://wrong.invalid' })).statusCode, 403);
  const superadmin = await login(`${prefix}_superadmin`);
  const admin = await login(`${prefix}_admin`);
  const seller = await login(`${prefix}_seller`);
  // F3.8: el ingreso va a AccessEvent (LOGIN_OK), ya no a AuditEvent (`auth.login`).
  assert.equal(await db.auditEvent.count({ where: { action: 'auth.login', actorId: { in: ids } } }), 0);
  assert.equal(await db.accessEvent.count({ where: { type: 'LOGIN_OK', userId: { in: ids } } }), 3);
  const storedSession = await db.session.findFirstOrThrow({ where: { userId: BigInt(seller.user.id) } });
  assert.equal(storedSession.expiresAt.getTime() - storedSession.createdAt.getTime(), 12 * 60 * 60_000, 'expiresAt = createdAt + 12 h');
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

  // ── CP-SEG-02: todo 403 queda en AccessEvent, con la ruta plantilla y sin la query ──
  const sellerId = BigInt(seller.user.id);
  assert.equal((await call('GET', '/test/finance?nombre=Persona%20Ficticia&documento=30111222', seller)).statusCode, 403);
  const permissionEvents = await eventually(() => db.accessEvent.findMany({ where: { type: 'FORBIDDEN', userId: sellerId, route: '/test/finance' } }), rows => rows.length === 2, 'Los dos 403 de permiso de la vendedora quedan auditados');
  assert(permissionEvents.every(row => row.code === 'PERMISSION_REQUIRED' && row.method === 'GET' && row.status === 403 && row.ip === remoteAddress));
  await eventually(() => db.accessEvent.count({ where: { type: 'FORBIDDEN', userId: sellerId, route: '/auth/logout', code: 'CSRF_INVALID' } }), count => count === 1, 'El 403 por CSRF queda con su usuario');
  await eventually(() => db.accessEvent.count({ where: { type: 'FORBIDDEN', userId: null, route: '/auth/login', code: 'ORIGIN_NOT_ALLOWED', ip: remoteAddress } }), count => count === 1, 'El 403 de origen sin sesión queda con userId null');
  domainActor = { id: sellerId, role: { code: 'SELLER' } };
  const domainKey = `verify-domain-${randomBytes(8).toString('hex')}`;
  const domain = await call('POST', '/test/domain-forbidden?x=1', seller, { idempotencyKey: domainKey });
  assert.equal(domain.statusCode, 403); assert.equal(domain.json().code, 'DIFFERENCE_ADMIN_REQUIRED');
  await eventually(() => db.accessEvent.count({ where: { type: 'FORBIDDEN', userId: sellerId, route: '/test/domain-forbidden', code: 'DIFFERENCE_ADMIN_REQUIRED' } }), count => count === 1, 'El 403 del dominio queda auditado');
  assert.equal(await db.auditEvent.count({ where: { entityId: domainMarker } }), 0, 'La transacción del dominio se revirtió');
  assert.equal(await db.operationRequest.count({ where: { requestKey: domainKey } }), 0, 'Sin operación guardada');
  const forbiddenRows = JSON.stringify(await db.accessEvent.findMany({ where: { type: 'FORBIDDEN' } }), (_k, v) => typeof v === 'bigint' ? String(v) : v);
  for (const secret of ['Persona', '30111222', '?']) assert.equal(forbiddenRows.includes(secret), false, `sin la query: ${secret}`);

  const token = seller.cookie.split('=')[1];
  const stored = await db.session.findUnique({ where: { tokenHash: sha(token) } });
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
  assert.equal(await db.accessEvent.count({ where: { type: 'SESSION_REVOKED', userId: BigInt(forced.user.id), detail: 'PASSWORD_CHANGED' } }), 2);
  assert.equal((await call('POST', '/auth/logout', refreshed)).statusCode, 204);
  assert.equal((await call('GET', '/auth/me', refreshed)).statusCode, 401);
  assert.equal(await db.accessEvent.count({ where: { type: 'SESSION_REVOKED', userId: BigInt(forced.user.id), detail: 'LOGOUT' } }), 1);
  const disabled = await call('PATCH', `/admin/users/${seller.user.id}`, superadmin, { active: false });
  assert.equal(disabled.statusCode, 200);
  assert.equal((await call('GET', '/auth/me', seller)).statusCode, 401);
  assert.equal(await db.accessEvent.count({ where: { type: 'SESSION_REVOKED', userId: sellerId, detail: 'DEACTIVATED' } }), 1);
  assert.equal((await call('PATCH', `/admin/users/${superadmin.user.id}`, superadmin, { active: false })).statusCode, 409);
  const downgraded = await call('PATCH', `/admin/users/${admin.user.id}`, superadmin, { role: 'SELLER' });
  assert.equal(downgraded.statusCode, 200);
  assert.equal((await call('GET', '/auth/me', admin)).statusCode, 401);
  const again = await login(`${prefix}_admin`);
  assert.equal(again.user.role, 'SELLER'); assert(!again.permissions.includes('finance.read'));
  await db.session.updateMany({ where: { userId: BigInt(again.user.id) }, data: { expiresAt: new Date(Date.now() - 1000) } });
  const expired = await call('GET', '/auth/me', again);
  assert.equal(expired.statusCode, 401); assert.equal(expired.json().code, 'SESSION_EXPIRED');
  assert.equal(await db.session.count({ where: { userId: BigInt(again.user.id), revokedAt: null } }), 0, 'La sesión vencida queda revocada');
  const unknown = `${prefix}_absent`;
  for (let i = 0; i < 5; i++) assert.equal((await attempt(unknown, password, remoteAddress)).statusCode, 401);
  assert.equal((await attempt(unknown, password, remoteAddress)).statusCode, 429);

  // ── F3.8 PR B: sin DELETE de usuarios; cerrar sesiones (Superadmin) y reiniciar contraseña (D-140) contra MySQL ──
  assert.equal((await call('DELETE', `/admin/users/${created.json().user.id}`, superadmin, { reason: 'Baja definitiva' })).statusCode, 404, 'No hay DELETE de usuarios');
  const resetAdmin = await createUser('resetadmin', 'ADMIN', hash), otherAdmin = await createUser('resetadmin2', 'ADMIN', hash), resetSeller = await createUser('resetseller', 'SELLER', hash);
  const owner = await login(resetAdmin.login), counter1 = await login(resetSeller.login), counter2 = await login(resetSeller.login);
  assert(owner.permissions.includes('users.reset_seller_password'));
  const sellersList = await call('GET', '/admin/users/sellers', owner);
  assert.equal(sellersList.statusCode, 200);
  assert(sellersList.json().users.every(user => user.role === 'SELLER') && sellersList.json().users.some(user => user.id === String(resetSeller.id)));
  assert.equal(sellersList.json().users.some(user => user.id === String(sellerId)), true, 'la vendedora desactivada (sin baja) sigue en la lista');
  assert.equal((await call('GET', '/admin/users/sellers', superadmin)).statusCode, 403, 'Superadmin usa la lista completa');
  // Cerrar sesiones: solo Superadmin, sin desactivar, con un SESSION_REVOKED (ADMIN) por sesión y la auditoría con motivo.
  assert.equal((await call('POST', `/admin/users/${resetSeller.id}/sessions/revoke`, owner, { reason: 'No corresponde' })).statusCode, 403);
  const selfRevoke = await call('POST', `/admin/users/${superadmin.user.id}/sessions/revoke`, superadmin, { reason: 'Mi propia cuenta' });
  assert.equal(selfRevoke.statusCode, 409); assert.equal(selfRevoke.json().code, 'SELF_NOT_ALLOWED');
  const revokedNow = await call('POST', `/admin/users/${resetSeller.id}/sessions/revoke`, superadmin, { reason: '  Celular perdido (ficticio)  ' });
  assert.equal(revokedNow.statusCode, 200); assert.deepEqual(revokedNow.json(), { revoked: 2 });
  for (const session of [counter1, counter2]) { const me = await call('GET', '/auth/me', session); assert.equal(me.statusCode, 401); assert.equal(me.json().code, 'SESSION_REVOKED'); }
  assert.equal((await db.user.findUniqueOrThrow({ where: { id: resetSeller.id } })).active, true, 'sin desactivar');
  assert.equal(await db.accessEvent.count({ where: { type: 'SESSION_REVOKED', userId: resetSeller.id, detail: 'ADMIN' } }), 2);
  const revokeAudit = await db.auditEvent.findFirstOrThrow({ where: { action: 'user.sessions.revoked', entityId: String(resetSeller.id) } });
  assert.equal(revokeAudit.actorId, BigInt(superadmin.user.id)); assert.equal(revokeAudit.reason, 'Celular perdido (ficticio)'); assert.deepEqual(revokeAudit.changes, { revoked: 2 });
  // Reiniciar contraseña: Administración con una Vendedora; ni otro Administrador, ni un Superadmin, ni consigo misma.
  const temporary = `Temporal-${randomBytes(8).toString('hex')}`;
  const counter3 = await login(resetSeller.login);
  // Un id inexistente responde igual que "no es vendedora" (no revela qué ids existen); sobre sí misma, 409.
  for (const [target, status, code] of [[otherAdmin.id, 403, 'TARGET_NOT_SELLER'], [superadmin.user.id, 403, 'TARGET_NOT_SELLER'], ['99999999', 403, 'TARGET_NOT_SELLER'], [resetAdmin.id, 409, 'SELF_NOT_ALLOWED']]) {
    const r = await call('POST', `/admin/users/${target}/password-reset`, owner, { temporaryPassword: temporary, reason: 'No corresponde' });
    assert.equal(r.statusCode, status, code); assert.equal(r.json().code, code);
  }
  const resetDone = await call('POST', `/admin/users/${resetSeller.id}/password-reset`, owner, { temporaryPassword: temporary, reason: 'Se olvidó la clave (ficticio)' });
  assert.equal(resetDone.statusCode, 200); assert.equal(resetDone.json().user.mustChangePassword, true); assert.equal(resetDone.body.includes(temporary), false);
  assert.equal((await call('GET', '/auth/me', counter3)).statusCode, 401);
  assert.equal(await db.accessEvent.count({ where: { type: 'SESSION_REVOKED', userId: resetSeller.id, detail: 'PASSWORD_RESET' } }), 1);
  const resetAudit = await db.auditEvent.findFirstOrThrow({ where: { action: 'user.password.reset', entityId: String(resetSeller.id) } });
  assert.equal(resetAudit.actorId, resetAdmin.id); assert.equal(resetAudit.reason, 'Se olvidó la clave (ficticio)');
  const storedSeller = await db.user.findUniqueOrThrow({ where: { id: resetSeller.id } });
  assert.equal(JSON.stringify(resetAudit.changes).includes(temporary) || JSON.stringify(resetAudit.changes).includes(storedSeller.passwordHash), false, 'la auditoría no guarda la contraseña ni el hash');
  assert.equal((await attempt(resetSeller.login, password, remoteAddress)).statusCode, 401, 'la contraseña anterior ya no sirve');
  const withTemporary = await login(resetSeller.login, temporary);
  assert.equal(withTemporary.user.mustChangePassword, true);
  // Superadmin reinicia la de un Administrador.
  assert.equal((await call('POST', `/admin/users/${otherAdmin.id}/password-reset`, superadmin, { temporaryPassword: temporary, reason: 'Reinicio ficticio' })).statusCode, 200);
  // M-1 de `seguridad`: con la contraseña temporal que puso Administración, la vendedora no se asciende; después de que
  // Superadmin la reinicia, sí.
  const blockedPromotion = await call('PATCH', `/admin/users/${resetSeller.id}`, superadmin, { role: 'ADMIN', reason: 'Ascenso ficticio' });
  assert.equal(blockedPromotion.statusCode, 409); assert.equal(blockedPromotion.json().code, 'TEMPORARY_PASSWORD_PENDING');
  assert.equal((await db.user.findUniqueOrThrow({ where: { id: resetSeller.id }, include: { role: true } })).role.code, 'SELLER');
  assert.equal((await call('POST', `/admin/users/${resetSeller.id}/password-reset`, superadmin, { temporaryPassword: `${temporary}-s`, reason: 'Reinicio de Superadmin' })).statusCode, 200);
  assert.equal((await call('PATCH', `/admin/users/${resetSeller.id}`, superadmin, { role: 'ADMIN', reason: 'Ascenso ficticio' })).statusCode, 200);
  // B-1 y B-1b de `seguridad`: el reinicio de Administración y el ascenso de Superadmin sobre la misma vendedora, a la
  // vez. Gane quien gane, nunca queda una cuenta Administrador con la contraseña temporal que puso Administración.
  // Estas 12 rondas son libres (el orden depende del tiempo de argon2); los dos órdenes se exigen en las rondas forzadas.
  const raceOutcomes = [];
  for (let round = 0; round < 12; round++) {
    const target = await createUser(`race${round}`, 'SELLER', hash);
    const [resetRace, promoteRace] = await Promise.all([
      call('POST', `/admin/users/${target.id}/password-reset`, owner, { temporaryPassword: `${temporary}-${round}`, reason: 'Carrera ficticia' }),
      // El reinicio calcula el hash (argon2) antes de su transacción: el ascenso sale con demoras crecientes para que en
      // unas rondas gane uno y en otras el otro.
      new Promise(resolve => setTimeout(resolve, round * 40)).then(() => call('PATCH', `/admin/users/${target.id}`, superadmin, { role: 'ADMIN', reason: 'Ascenso en carrera' })),
    ]);
    const after = await db.user.findUniqueOrThrow({ where: { id: target.id }, include: { role: true } });
    raceOutcomes.push(`${resetRace.statusCode}/${promoteRace.statusCode}`);
    assert.ok([200, 403].includes(resetRace.statusCode) && [200, 409].includes(promoteRace.statusCode), `ronda ${round}: ${resetRace.statusCode} ${resetRace.body} / ${promoteRace.statusCode} ${promoteRace.body}`);
    assert.equal(after.role.code !== 'SELLER' && after.mustChangePassword, false, `ronda ${round}: Administrador con contraseña temporal de Administración`);
    if (resetRace.statusCode === 200) assert.equal(promoteRace.statusCode, 409, `ronda ${round}: si el reinicio ganó, el ascenso se rechaza`);
    else assert.equal(resetRace.json().code, 'TARGET_NOT_SELLER', `ronda ${round}: si el ascenso ganó, el reinicio ve al Administrador`);
  }
  console.log(`Reinicio y ascenso en paralelo (12 rondas libres, reinicio/ascenso): ${raceOutcomes.join(' ')}.`);
  // Rondas con orden forzado, una con cada orden. El primero (X) se frena DENTRO de su transacción, con quien lo pide y el
  // destino ya bloqueados (justo antes de cerrar sesiones); recién ahí sale el segundo (Y), que emite su SELECT ... FOR
  // UPDATE del destino y queda esperando en MySQL. Se suelta X: las dos transacciones estuvieron abiertas a la vez y gana X.
  const within = (promise, label) => { let timer; return Promise.race([promise, new Promise((_resolve, reject) => { timer = setTimeout(() => reject(new Error(`orden forzado: no llegó ${label}`)), 10_000); })]).finally(() => clearTimeout(timer)); };
  const forcedOutcomes = [];
  for (const first of ['resetPassword', 'updateUser']) {
    const second = first === 'resetPassword' ? 'updateUser' : 'resetPassword';
    const target = await createUser(`forced_${first}`, 'SELLER', hash);
    const signals = new Map();
    const reached = name => { if (!signals.has(name)) { let resolve; const promise = new Promise(r => (resolve = r)); signals.set(name, { promise, resolve }); } return signals.get(name); };
    let releaseFirst; const firstHeld = new Promise(resolve => (releaseFirst = resolve));
    txGate = (tx, method) => new Proxy(tx, { get(t, prop) {
      if (prop === 'session') return new Proxy(t.session, { get: (s, sp) => sp !== 'updateMany' ? s[sp] : async (...a) => { reached(`${method}:holding`).resolve(); if (method === first) await firstHeld; return s.updateMany(...a); } });
      if (prop === '$queryRaw') return (strings, ...values) => { if (values.includes(target.id)) reached(`${method}:target`).resolve(); return t.$queryRaw(strings, ...values); };
      const value = t[prop]; return typeof value === 'function' ? value.bind(t) : value;
    } });
    const reset = () => call('POST', `/admin/users/${target.id}/password-reset`, owner, { temporaryPassword: `${temporary}-f`, reason: 'Carrera ficticia' });
    const promote = () => call('PATCH', `/admin/users/${target.id}`, superadmin, { role: 'ADMIN', reason: 'Ascenso en carrera' });
    let resetRace, promoteRace;
    try {
      const firstRequest = first === 'resetPassword' ? reset() : promote();
      await within(reached(`${first}:holding`).promise, `${first} al destino bloqueado`);
      const secondRequest = second === 'resetPassword' ? reset() : promote();
      await within(reached(`${second}:target`).promise, `${second} al bloqueo del destino`);
      await new Promise(resolve => setTimeout(resolve, 20)); // para que el FOR UPDATE llegue a MySQL; el orden no depende de esto
      releaseFirst();
      const [a, b] = await Promise.all([firstRequest, secondRequest]);
      [resetRace, promoteRace] = first === 'resetPassword' ? [a, b] : [b, a];
    } finally { txGate = null; releaseFirst(); }
    const after = await db.user.findUniqueOrThrow({ where: { id: target.id }, include: { role: true } });
    const label = `orden forzado (${first} primero)`;
    forcedOutcomes.push(`${resetRace.statusCode}/${promoteRace.statusCode}`);
    assert.ok([200, 403].includes(resetRace.statusCode) && [200, 409].includes(promoteRace.statusCode), `${label}: ${resetRace.statusCode} ${resetRace.body} / ${promoteRace.statusCode} ${promoteRace.body}`);
    assert.equal(after.role.code !== 'SELLER' && after.mustChangePassword, false, `${label}: Administrador con contraseña temporal de Administración`);
    if (resetRace.statusCode === 200) assert.equal(promoteRace.statusCode, 409, `${label}: si el reinicio ganó, el ascenso se rechaza`);
    else assert.equal(resetRace.json().code, 'TARGET_NOT_SELLER', `${label}: si el ascenso ganó, el reinicio ve al Administrador`);
    assert.equal(`${resetRace.statusCode}/${promoteRace.statusCode}`, first === 'resetPassword' ? '200/409' : '403/200', `${label}: gana el que tenía el destino bloqueado`);
  }
  assert.ok(forcedOutcomes.includes('200/409') && forcedOutcomes.includes('403/200'), `se vieron los dos órdenes: ${forcedOutcomes.join(' ')}`);
  console.log(`Reinicio y ascenso con orden forzado (reinicio primero, ascenso primero): ${forcedOutcomes.join(' ')}.`);

  // ── CP-SEG-06: bloqueo del login contra MySQL ──
  const lockUser = await createUser('lock', 'ADMIN', hash), mixUser = await createUser('mix', 'ADMIN', hash), raceUser = await createUser('race', 'ADMIN', hash);
  const [ipLock, ipMix, ipRace, ipKnown, ipUnknown] = Array.from({ length: 5 }, () => { let ip; do ip = randomIp(); while (ips.has(ip)); ips.add(ip); return ip; });
  // 5 fallidos y el sexto da 429 aun con la contraseña correcta; un solo LOGIN_LOCKED.
  for (let i = 0; i < 5; i++) assert.equal((await attempt(lockUser.login, wrongPassword, ipLock)).statusCode, 401);
  for (let i = 0; i < 2; i++) { const r = await attempt(lockUser.login, password, ipLock); assert.equal(r.statusCode, 429); assert.equal(r.headers['retry-after'], '900'); }
  assert.equal(await db.accessEvent.count({ where: { type: 'LOGIN_LOCKED', userId: lockUser.id } }), 1);
  assert.equal(await db.accessEvent.count({ where: { type: 'LOGIN_FAILED', userId: lockUser.id } }), 5);
  // El bloqueo de un usuario no afecta a otro (mismo equipo).
  await login(mixUser.login, password, ipLock);
  // 4 fallidos, un acierto y un fallido: no bloquea.
  for (let i = 0; i < 4; i++) assert.equal((await attempt(mixUser.login, wrongPassword, ipMix)).statusCode, 401);
  const mix = await login(mixUser.login, password, ipMix);
  assert.equal((await attempt(mixUser.login, wrongPassword, ipMix)).statusCode, 401, 'el quinto fallido no bloquea');
  // Carrera: 20 logins erróneos en paralelo; como máximo 5 llegan a verificar la contraseña (401), el resto 429.
  const race = await Promise.all(Array.from({ length: 20 }, () => attempt(raceUser.login, wrongPassword, ipRace)));
  const raceCodes = race.map(r => r.statusCode);
  assert.equal(raceCodes.filter(code => code === 401).length, 5, `carrera: ${raceCodes.join(',')}`);
  assert.equal(raceCodes.filter(code => code === 429).length, 15, `carrera: ${raceCodes.join(',')}`);
  assert.equal(await db.accessEvent.count({ where: { type: 'LOGIN_LOCKED', userId: raceUser.id } }), 1);
  // S-1 (B1): el tope de 20 por login no se pasa con intentos en paralelo desde IPs distintas. Con 19 fallidos cargados
  // (como mucho 4 por IP), de 10 logins erróneos en paralelo desde 10 IPs nuevas, como máximo 1 llega a verificar.
  const wideUser = await createUser('wide', 'ADMIN', hash);
  const freshIp = () => { let ip; do ip = randomIp(); while (ips.has(ip)); ips.add(ip); return ip; };
  const loadIps = Array.from({ length: 5 }, freshIp);
  for (let i = 0; i < 19; i++) assert.equal((await attempt(wideUser.login, wrongPassword, loadIps[Math.floor(i / 4)])).statusCode, 401);
  const wide = await Promise.all(Array.from({ length: 10 }, () => attempt(wideUser.login, wrongPassword, freshIp())));
  const wideCodes = wide.map(r => r.statusCode);
  assert.ok(wideCodes.filter(code => code === 401).length <= 1, `tope por login con 10 IPs: ${wideCodes.join(',')}`);
  assert.equal(wideCodes.filter(code => code !== 401 && code !== 429).length, 0, `sin 5xx: ${wideCodes.join(',')}`);
  assert.equal(await db.accessEvent.count({ where: { type: 'LOGIN_LOCKED', userId: wideUser.id } }), 1, 'LOGIN_LOCKED una sola vez');
  assert.equal((await db.accessEvent.findFirstOrThrow({ where: { type: 'LOGIN_LOCKED', userId: wideUser.id } })).detail, 'LOGIN');
  // Un login inexistente y uno existente dan exactamente las mismas respuestas.
  const shape = r => [r.statusCode, r.body, r.headers['retry-after'] ?? null, r.headers['set-cookie'] ?? null];
  const knownShapes = [], unknownShapes = [];
  for (let i = 0; i < 7; i++) knownShapes.push(shape(await attempt(lockUser.login, wrongPassword, ipKnown)));
  for (let i = 0; i < 7; i++) unknownShapes.push(shape(await attempt(`${prefix}_nadie`, wrongPassword, ipUnknown)));
  assert.deepEqual(unknownShapes, knownShapes);
  assert.equal(await db.accessEvent.count({ where: { type: 'LOGIN_FAILED', userId: null, detail: 'UNKNOWN_LOGIN', ip: ipUnknown } }), 5);
  // El cambio de contraseña sigue con su límite: 5 por usuario.
  for (let i = 0; i < 5; i++) assert.equal((await call('POST', '/auth/password', mix, { currentPassword: wrongPassword, newPassword: randomBytes(24).toString('hex') }, {}, ipMix)).statusCode, 400);
  assert.equal((await call('POST', '/auth/password', mix, { currentPassword: password, newPassword: randomBytes(24).toString('hex') }, {}, ipMix)).statusCode, 429);
  throttleKeys.add(sha(`password-user:${mixUser.id}`));
  // Ni el texto del login ni la contraseña (correcta o errónea) están en ninguna fila de AccessEvent.
  const allRows = JSON.stringify(await db.accessEvent.findMany(), (_k, v) => typeof v === 'bigint' ? String(v) : v);
  for (const secret of [prefix, password, wrongPassword, seller.csrfToken, token]) assert.equal(allRows.includes(secret), false, 'AccessEvent sin datos del pedido');

  // ── CP-SEG-05: lastSeenAt como máximo una vez por minuto, e inactividad (reloj de la API corrido) ──
  const idleUser = await createUser('idle', 'SELLER', hash);
  const idle = await login(idleUser.login);
  const idleRow = () => db.session.findFirstOrThrow({ where: { userId: idleUser.id }, orderBy: { id: 'desc' } });
  const loginSeen = (await idleRow()).lastSeenAt.getTime();
  offset = 61_000; assert.equal((await call('GET', '/auth/me', idle)).statusCode, 200);
  const touched = (await idleRow()).lastSeenAt.getTime();
  assert(touched > loginSeen, 'a los 61 s se actualiza');
  offset = 90_000; assert.equal((await call('GET', '/auth/me', idle)).statusCode, 200);
  assert.equal((await idleRow()).lastSeenAt.getTime(), touched, 'dos pedidos en el mismo minuto: una sola escritura');
  offset = 61_000 + 29 * 60_000; assert.equal((await call('GET', '/auth/me', idle)).statusCode, 200, 'a los 29 min sigue');
  offset += 31 * 60_000;
  const idleResponse = await call('GET', '/auth/me', idle);
  assert.equal(idleResponse.statusCode, 401); assert.equal(idleResponse.json().code, 'SESSION_IDLE');
  assert((await idleRow()).revokedAt, 'queda revocada');
  assert.equal(await db.accessEvent.count({ where: { type: 'SESSION_IDLE', userId: idleUser.id } }), 1);
  offset = 0;

  // ── Purga de retención: solo lo de más de un año, en tandas; AuditEvent no se toca ──
  const now = new Date(), day = 86_400_000;
  const old = new Date(now.getTime() - 400 * day), recent = new Date(now.getTime() - 300 * day);
  const purgeUser = await createUser('purge', 'SELLER', hash);
  await db.accessEvent.createMany({ data: [...Array(5).fill(old), ...Array(2).fill(recent)].map(createdAt => ({ type: 'LOGIN_OK', userId: purgeUser.id, createdAt })) });
  const purgeSession = (expiresAt, n) => db.session.create({ data: { userId: purgeUser.id, tokenHash: sha(`${prefix}-purge-${n}`), csrfToken: 'f'.repeat(64), createdAt: new Date(expiresAt.getTime() - 12 * 3_600_000), lastSeenAt: expiresAt, expiresAt } });
  for (let n = 0; n < 3; n++) await purgeSession(old, n);
  await purgeSession(recent, 9);
  await db.auditEvent.create({ data: { actorId: purgeUser.id, action: 'verify.retention', entity: 'Verify', entityId: `${prefix}-old`, createdAt: old } });
  // La purga es global: solo se corre si todo lo que tiene más de un año lo creó este script (`revisor`, M2).
  const cutoff = retentionCutoff(now);
  assert.equal(await db.accessEvent.count({ where: { createdAt: { lt: cutoff }, OR: [{ userId: null }, { userId: { notIn: ids } }] } }), 0, 'Hay AccessEvent viejos que no son de esta prueba');
  assert.equal(await db.session.count({ where: { expiresAt: { lt: cutoff }, userId: { notIn: ids } } }), 0, 'Hay Session viejas que no son de esta prueba');
  const purged = await purgeAccessData(db, cutoff, 2);
  assert.equal(purged.accessEvents, 5); assert.equal(purged.sessions, 3); assert(purged.batches >= 5, 'en tandas de 2');
  assert.equal(await db.accessEvent.count({ where: { userId: purgeUser.id } }), 2, 'quedan las de menos de un año');
  assert.equal(await db.session.count({ where: { userId: purgeUser.id } }), 1);
  assert.equal(await db.auditEvent.count({ where: { entityId: `${prefix}-old` } }), 1, 'AuditEvent intacto');
  // La tarea diaria deja su propio ScheduledRun con cantidades.
  const runKey = { job: RETENTION_PURGE_JOB, runDate: new Date(`${businessDate(now)}T00:00:00.000Z`) };
  assert.equal(await db.scheduledRun.count({ where: runKey }), 0, 'Ya hay una purga de hoy en esta base');
  const job = await runRetentionPurge(db, now, true);
  assert.equal(job.result, 'OK');
  const run = await db.scheduledRun.findFirstOrThrow({ where: runKey });
  assert.equal(run.result, 'OK'); assert.deepEqual(Object.keys(run.detail).sort(), ['accessEvents', 'batches', 'importRaw', 'sessions', 'truncated']);
  assert.deepEqual(Object.keys(run.detail.importRaw).sort(), ['personBatches', 'personRows', 'productBatches', 'productRows', 'truncated']);
  await db.scheduledRun.deleteMany({ where: runKey });

  // ── F3.8 PR B (decisión 5, CA-SEG-08): `raw` de las importaciones aplicadas hace más de 90 días ──
  // La purga es global: solo se corre si no hay batch vencidos que no sean de esta prueba.
  const rawNow = new Date(), daysAgo = n => new Date(rawNow.getTime() - n * day);
  const due = { appliedAt: { lt: daysAgo(90) }, rawPurgedAt: null };
  assert.equal(await db.personImportBatch.count({ where: due }) + await db.productImportBatch.count({ where: due }), 0, 'Hay batch vencidos que no son de esta prueba');
  const rawBatch = suffix => `${prefix}-${suffix}`;
  const checksum = suffix => sha(`${prefix}-${suffix}`);
  rawBatchIds.push(rawBatch('p-old'), rawBatch('p-new'), rawBatch('p-pending'), rawBatch('p-big'));
  await db.personImportBatch.create({ data: { id: rawBatch('p-old'), checksum: checksum('p-old'), sourceSystem: 'Verify', status: 'APPLIED', appliedAt: daysAgo(100), report: { persons: 2 } } });
  await db.personImportBatch.create({ data: { id: rawBatch('p-new'), checksum: checksum('p-new'), sourceSystem: 'Verify', status: 'APPLIED', appliedAt: daysAgo(10), report: { persons: 1 } } });
  await db.personImportBatch.create({ data: { id: rawBatch('p-pending'), checksum: checksum('p-pending'), sourceSystem: 'Verify', status: 'PENDING' } });
  await db.personImportBatch.create({ data: { id: rawBatch('p-big'), checksum: checksum('p-big'), sourceSystem: 'Verify', status: 'APPLIED', appliedAt: daysAgo(95), report: { persons: 5 } } });
  const personRow = (batchId, n) => ({ batchId, rowNumber: n, blockNumber: 1, sourceId: String(n), selectedSourceId: String(n), excluded: false, raw: { NombreCompleto: 'Persona ficticia', NroTipoDocumento: '30111222' } });
  await db.personImportRow.createMany({ data: [personRow(rawBatch('p-old'), 1), personRow(rawBatch('p-old'), 2), personRow(rawBatch('p-new'), 1), personRow(rawBatch('p-pending'), 1), ...[1, 2, 3, 4, 5].map(n => personRow(rawBatch('p-big'), n))] });
  const rawPerson = await db.person.create({ data: { name: 'Persona ficticia de importación' } }); rawPersonIds.push(rawPerson.id);
  await db.externalPersonReference.create({ data: { sourceSystem: 'Verify', sourceId: `${prefix}-1`, personId: rawPerson.id, batchId: rawBatch('p-old') } });
  rawProductBatchIds.push(rawBatch('s-old'));
  await db.productImportBatch.create({ data: { id: rawBatch('s-old'), checksum: checksum('s-old'), sourceSystem: 'Verify', status: 'APPLIED', appliedAt: daysAgo(120), report: { products: 1 } } });
  await db.productImportRow.create({ data: { batchId: rawBatch('s-old'), rowNumber: 1, blockNumber: 1, sourceId: '1', barcodeCleared: false, raw: { Descripcion: 'Producto ficticio' } } });
  // Con tope de 1 tanda de 2 filas: el batch grande queda a medias y SIN marcar; la próxima corrida lo retoma. Los de 2
  // filas o menos se vacían en esa tanda y se marcan (el marcado mira que no quede ninguna fila con raw).
  const rawFirst = await purgeImportRaw(db, rawNow, 2, 1);
  assert.equal(rawFirst.truncated, true); assert.equal(rawFirst.personBatches, 1); assert.equal(rawFirst.productBatches, 1);
  assert.equal((await db.personImportBatch.findUniqueOrThrow({ where: { id: rawBatch('p-big') } })).rawPurgedAt, null, 'cortado: no se marca');
  assert.equal(await db.personImportRow.count({ where: { batchId: rawBatch('p-big'), raw: { not: Prisma.DbNull } } }), 3);
  const rawSecond = await purgeImportRaw(db, rawNow, 2, 10);
  assert.equal(rawSecond.truncated, false); assert.equal(rawSecond.personBatches, 1); assert.equal(rawSecond.personRows, 3);
  for (const id of [rawBatch('p-old'), rawBatch('p-big')]) {
    const batch = await db.personImportBatch.findUniqueOrThrow({ where: { id } });
    assert(batch.rawPurgedAt, `${id}: marcado`); assert(batch.report, `${id}: conserva el report`);
    assert.equal(await db.personImportRow.count({ where: { batchId: id, raw: { not: Prisma.DbNull } } }), 0, `${id}: raw vacío`);
    assert(await db.personImportRow.count({ where: { batchId: id } }) > 0, `${id}: las filas siguen`);
  }
  for (const id of [rawBatch('p-new'), rawBatch('p-pending')]) {
    assert.equal((await db.personImportBatch.findUniqueOrThrow({ where: { id } })).rawPurgedAt, null, `${id}: no vencido`);
    assert.equal(await db.personImportRow.count({ where: { batchId: id, raw: { not: Prisma.DbNull } } }), 1, `${id}: conserva raw`);
  }
  assert.equal(await db.externalPersonReference.count({ where: { batchId: rawBatch('p-old') } }), 1, 'ExternalPersonReference intacta');
  const productBatch = await db.productImportBatch.findUniqueOrThrow({ where: { id: rawBatch('s-old') } });
  assert(productBatch.rawPurgedAt); assert.deepEqual(productBatch.report, { products: 1 });
  assert.equal((await db.productImportRow.findFirstOrThrow({ where: { batchId: rawBatch('s-old') } })).raw, null);
  // Volver a correr no hace nada dos veces.
  assert.deepEqual(await purgeImportRaw(db, rawNow), { personBatches: 0, personRows: 0, productBatches: 0, productRows: 0, truncated: false });
  // `revisor` (M1): reimportar sobre un batch ya purgado. Se usa el camino real de la base (applyPrepared*, el mismo que
  // usa el importador después de validar el archivo aprobado) con un plan ficticio del mismo checksum: devuelve
  // applied: false y no cambia nada, aunque `raw` esté vacío.
  assert.equal(await db.personImportBatch.count({ where: { id: PERSON_IMPORT_BATCH } }) + await db.productImportBatch.count({ where: { id: PRODUCT_IMPORT_BATCH } }), 0, 'La base no debe tener las importaciones reales');
  rawBatchIds.push(PERSON_IMPORT_BATCH); rawProductBatchIds.push(PRODUCT_IMPORT_BATCH);
  const realPersonChecksum = checksum('real-person'), realProductChecksum = checksum('real-product');
  await db.personImportBatch.create({ data: { id: PERSON_IMPORT_BATCH, checksum: realPersonChecksum, sourceSystem: 'Loguisoft', status: 'APPLIED', appliedAt: daysAgo(91), report: { persons: 1 } } });
  await db.personImportRow.create({ data: personRow(PERSON_IMPORT_BATCH, 1) });
  await db.productImportBatch.create({ data: { id: PRODUCT_IMPORT_BATCH, checksum: realProductChecksum, sourceSystem: 'Loguisoft', status: 'APPLIED', appliedAt: daysAgo(91), report: { products: 1 } } });
  await db.productImportRow.create({ data: { batchId: PRODUCT_IMPORT_BATCH, rowNumber: 1, blockNumber: 1, sourceId: '1', barcodeCleared: false, raw: { Descripcion: 'Producto ficticio' } } });
  const purgedReal = await purgeImportRaw(db, rawNow);
  assert.equal(purgedReal.personBatches, 1); assert.equal(purgedReal.productBatches, 1);
  const importSnapshot = async () => JSON.stringify(await Promise.all([db.person.count(), db.personImportRow.count(), db.externalPersonReference.count(), db.sku.count(), db.productImportRow.count(), db.externalProductReference.count(), db.personImportBatch.findMany({ orderBy: { id: 'asc' } }), db.productImportBatch.findMany({ orderBy: { id: 'asc' } })]), (_k, v) => typeof v === 'bigint' ? String(v) : v);
  const beforeReimport = await importSnapshot();
  const reimportedPersons = await applyPreparedPersons(db, { checksum: realPersonChecksum, rows: [], summary: { people: 0 } });
  const reimportedProducts = await applyPreparedProducts(db, { checksum: realProductChecksum, rows: [], summary: { products: 0 } });
  assert.equal(reimportedPersons.applied, false); assert.equal(reimportedProducts.applied, false);
  assert.equal(await importSnapshot(), beforeReimport, 'La reimportación sobre un batch purgado no cambia nada');

  console.log('F3.8 PR B: sin DELETE, cerrar sesiones y reiniciar contraseña con sus reglas y su auditoría, y purga de raw a los 90 días (en tandas, retomable, sin tocar report ni referencias).');

  console.log('Auth integration passed: real MySQL, three roles, Origin/CSRF, hashed session, password rotation, revocation, expiry, idle timeout, login lockout (race, same responses), audited 403 (domain rollback) and retention purge.');
} finally {
  offset = 0;
  await app.close();
  await db.externalPersonReference.deleteMany({ where: { batchId: { in: rawBatchIds } } });
  await db.personImportRow.deleteMany({ where: { batchId: { in: rawBatchIds } } });
  await db.personImportBatch.deleteMany({ where: { id: { in: rawBatchIds } } });
  await db.person.deleteMany({ where: { id: { in: rawPersonIds } } });
  await db.productImportRow.deleteMany({ where: { batchId: { in: rawProductBatchIds } } });
  await db.productImportBatch.deleteMany({ where: { id: { in: rawProductBatchIds } } });
  await db.accessEvent.deleteMany({ where: { OR: [{ userId: { in: ids } }, { userId: null, ip: { in: [...ips] } }] } });
  await db.session.deleteMany({ where: { userId: { in: ids } } });
  await db.auditEvent.deleteMany({ where: { actorId: { in: ids } } });
  await db.operationRequest.deleteMany({ where: { actorId: { in: ids } } });
  await db.user.deleteMany({ where: { id: { in: ids } } });
  for (const id of ids) throttleKeys.add(sha(`password-user:${id}`));
  await db.loginThrottle.deleteMany({ where: { keyHash: { in: [...throttleKeys] } } });
  for (const id of originalRoleIds) { if (!await db.user.count({ where: { roleId: id } })) await db.role.delete({ where: { id } }); }
  await db.$disconnect();
  console.log('Synthetic integration accounts and their sessions/audit/access/throttle rows removed.');
}
