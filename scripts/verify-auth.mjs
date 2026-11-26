// Local integration check: creates isolated synthetic users, then removes its own rows.
// Correr solo contra una base de prueba descartable, con DATABASE_URL en la línea de comandos (nunca el .env):
//   DATABASE_URL=mysql://indecia:...@127.0.0.1:3317/indecia_auth_test_dev node --import tsx scripts/verify-auth.mjs
// (en CI, la base es indecia_flow_ci_dev).
// F3.8: también CP-SEG-02 (403 auditados, el del dominio con rollback), CP-SEG-05 (lastSeenAt e inactividad, con reloj
// inyectado), CP-SEG-06 (bloqueo del login, carrera, respuestas iguales, sin el login ni la contraseña en AccessEvent) y
// la purga de retención. Datos ficticios.
import assert from 'node:assert/strict';
import { randomBytes, createHash } from 'node:crypto';
import { buildApp } from '../apps/api/src/app.ts';
import { createDatabase } from '../apps/api/src/database.ts';
import { prismaAuthStore, purgeAccessData } from '../apps/api/src/auth/store.ts';
import { hashPassword } from '../apps/api/src/auth/routes.ts';
import { runOperation } from '../apps/api/src/treasury/operation.ts';
import { DomainError } from '../apps/api/src/treasury/money.ts';
import { retentionCutoff, runRetentionPurge, RETENTION_PURGE_JOB } from '../apps/api/src/retention.ts';
import { businessDate } from '../apps/api/src/commerce/calculation.ts';
const url = new URL(process.env.DATABASE_URL ?? '');
// Lista cerrada de bases (`revisor`, M2): la de prueba local fija y la de CI. La purga de este script es global.
const allowedDatabases = ['indecia_auth_test_dev', 'indecia_flow_ci_dev'];
if (!['127.0.0.1', 'localhost'].includes(url.hostname) || !allowedDatabases.includes(decodeURIComponent(url.pathname.slice(1)))) throw new Error(`This check only runs against ${allowedDatabases.join(' or ')} on localhost.`);
const db = createDatabase();
const prefix = `authcheck_${randomBytes(5).toString('hex')}`;
const password = randomBytes(24).toString('hex');
const wrongPassword = `ficticia-mala-${randomBytes(6).toString('hex')}`;
const ids = [];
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
const app = buildApp({ checkDatabase: async () => { await db.role.count(); }, auth: { store: prismaAuthStore(db), publicOrigin: origin, secureCookies: false, now: () => new Date(Date.now() + offset) } });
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
  assert.equal(run.result, 'OK'); assert.deepEqual(Object.keys(run.detail).sort(), ['accessEvents', 'batches', 'sessions', 'truncated']);
  await db.scheduledRun.deleteMany({ where: runKey });

  console.log('Auth integration passed: real MySQL, three roles, Origin/CSRF, hashed session, password rotation, revocation, expiry, idle timeout, login lockout (race, same responses), audited 403 (domain rollback) and retention purge.');
} finally {
  offset = 0;
  await app.close();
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
