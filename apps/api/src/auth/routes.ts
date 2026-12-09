import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { WEB_ROUTE } from '../web.js';
import * as argon2 from 'argon2';
import cookie from '@fastify/cookie';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { isRole, normalizeLogin, permissionsByRole, roles, validPassword } from './policy.js';
import type { AccessEventInput, AuthSession, AuthStore, AuthUser, LoginLimit, SessionInput } from './store.js';

/** F3.8 (D-24, `08` §4.3): 30 min sin uso o 12 h desde el ingreso, lo que pase primero. */
export const SESSION_IDLE_MS = 30 * 60_000;
export const SESSION_MAX_MS = 12 * 60 * 60_000;
/** `lastSeenAt` se escribe como máximo una vez por minuto. */
export const SESSION_TOUCH_MS = 60_000;
/** F3.8 (decisión 6): intentos fallidos por ventana de 15 min. */
export const LOGIN_LIMITS = { IP: 30, LOGIN_IP: 5, LOGIN: 20 } as const;
/** F3.8 (B2 de `seguridad`): tope de 403 auditados por usuario (o por IP sin sesión) por minuto, en memoria. */
export const FORBIDDEN_AUDIT_PER_MINUTE = 30;
const cookieName = 'indecia_session';
const hash = (input: string) => createHash('sha256').update(input).digest('hex');
const argonOptions = { type: argon2.argon2id, memoryCost: 65536, timeCost: 3, parallelism: 1 } as const;
export const hashPassword = (value: string) => argon2.hash(value, argonOptions);
export const verifyPassword = async (encoded: string, value: string) => { try { return await argon2.verify(encoded, value); } catch { return false; } };
/** `now` es el reloj (inyectable en los tests, así no se esperan minutos reales). */
/** `demo` (D-152): en la demo pública se rechaza toda acción sobre cuentas de usuario (ver `demoLocked`). */
export interface AuthOptions { store: AuthStore; publicOrigin: string; secureCookies: boolean; now?: () => Date; demo?: boolean; }
/**
 * D-152: rutas que modifican cuentas y que la demo rechaza, sea quien sea (método + plantilla de ruta). Además, por
 * seguridad, toda ruta de `/admin/users` que no sea GET/HEAD queda bloqueada, así una ruta nueva de usuarios no se escapa.
 */
const DEMO_LOCKED_ROUTES = new Set(['POST /auth/password', 'POST /admin/users', 'PATCH /admin/users/:id', 'POST /admin/users/:id/sessions/revoke', 'POST /admin/users/:id/password-reset']);
export function demoLocked(method: string, path: string): boolean {
  return DEMO_LOCKED_ROUTES.has(`${method} ${path}`) || (path.startsWith('/admin/users') && !['GET', 'HEAD'].includes(method));
}
export const DEMO_USERS_LOCKED = { code: 'DEMO_USERS_LOCKED', message: 'En la demo no se pueden modificar usuarios.' } as const;
export function userDto(user: AuthUser) { return { id: String(user.id), login: user.login, role: user.role.code, active: user.active, mustChangePassword: user.mustChangePassword }; }
function sessionInput(userId: bigint, now: Date): { token: string; input: SessionInput } {
  const token = randomBytes(32).toString('hex');
  return { token, input: { userId, tokenHash: hash(token), csrfToken: randomBytes(32).toString('hex'), createdAt: now, lastSeenAt: now, expiresAt: new Date(now.getTime() + SESSION_MAX_MS) } };
}
/**
 * F3.8: por qué terminó una sesión, recalculado siempre en el servidor (no alcanza con `expiresAt`). Si vencieron las dos
 * cosas, gana la que pasó primero. `INVALID` si faltan las fechas (nunca se deja pasar una sesión sin poder calcularlo).
 */
export function sessionEnding(session: Pick<AuthSession, 'createdAt' | 'lastSeenAt' | 'expiresAt'>, now: Date): 'SESSION_IDLE' | 'SESSION_EXPIRED' | 'INVALID' | null {
  const time = (value: unknown) => value instanceof Date ? value.getTime() : NaN;
  const created = time(session.createdAt), seen = time(session.lastSeenAt), expires = time(session.expiresAt), t = now.getTime();
  if (![created, seen, expires, t].every(Number.isFinite)) return 'INVALID';
  const idleAt = seen + SESSION_IDLE_MS, maxAt = Math.min(created + SESSION_MAX_MS, expires);
  const idle = t >= idleAt, expired = t >= maxAt;
  if (!idle && !expired) return null;
  if (idle && expired) return idleAt < maxAt ? 'SESSION_IDLE' : 'SESSION_EXPIRED';
  return idle ? 'SESSION_IDLE' : 'SESSION_EXPIRED';
}
function sameSecret(a: string, b: string): boolean { const x = Buffer.from(a); const y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); }
function payload(user: AuthUser, csrfToken: string) { return { user: userDto(user), permissions: isRole(user.role.code) ? permissionsByRole[user.role.code] : [], csrfToken }; }
const loginBody = { type: 'object', additionalProperties: false, required: ['login', 'password'], properties: { login: { type: 'string', minLength: 3, maxLength: 64, pattern: '^[a-zA-Z0-9._@+-]+$' }, password: { type: 'string', minLength: 1, maxLength: 128 } } } as const;
const sessionEndedMessage = { SESSION_IDLE: 'Tu sesión se cerró por inactividad. Volvé a ingresar.', SESSION_EXPIRED: 'Tu sesión venció. Volvé a ingresar.' } as const;
// Mismo cuerpo y mismos encabezados para un login que existe y uno que no (no se pueden adivinar los usuarios).
const loginRejected = { message: 'Usuario o contraseña incorrectos.' };
const loginLocked = { message: 'Demasiados intentos. Esperá unos minutos.' };
const LOGIN_RETRY_AFTER = '900';

export function registerAuth(app: FastifyInstance, options: AuthOptions) {
  const { store, publicOrigin, secureCookies } = options;
  const clock = options.now ?? (() => new Date());
  const configuredOrigin = new URL(publicOrigin);
  if (configuredOrigin.origin !== publicOrigin || !['http:', 'https:'].includes(configuredOrigin.protocol)) throw new Error('PUBLIC_ORIGIN must be an exact HTTP(S) origin');
  if (secureCookies && configuredOrigin.protocol !== 'https:') throw new Error('Production authentication requires HTTPS PUBLIC_ORIGIN');
  app.register(cookie);
  const dummyHash = hashPassword(randomBytes(32).toString('hex'));
  const sessions = new WeakMap<FastifyRequest, AuthSession>();
  const passwordPaths = new Set(['/auth/me', '/auth/logout', '/auth/password']);
  const setCookie = (reply: FastifyReply, token: string) => reply.setCookie(cookieName, token, { path: '/', httpOnly: true, secure: secureCookies, sameSite: 'strict', maxAge: SESSION_MAX_MS / 1000 });
  const clearCookie = (reply: FastifyReply) => reply.clearCookie(cookieName, { path: '/', httpOnly: true, secure: secureCookies, sameSite: 'strict' });
  // F3.8: la auditoría de accesos nunca cambia la respuesta: si falla, solo queda el código en el log.
  const access = async (event: AccessEventInput) => { try { await store.recordAccess(event); } catch (error) { app.log.warn({ code: String((error as { code?: unknown })?.code ?? 'ERROR').slice(0, 40) }, 'Access event failed'); } };
  // F3.8 (B2): el código interno de cada 403 del hook (no se agrega a la respuesta); los del dominio salen del cuerpo.
  const forbiddenCodes = new WeakMap<FastifyRequest, string>();
  const forbid = (request: FastifyRequest, reply: FastifyReply, code: string, body: Record<string, unknown>) => { forbiddenCodes.set(request, code); return reply.code(403).send(body); };
  const lastTouch = new Map<string, number>();
  const touchDue = (id: string, t: number) => {
    if (lastTouch.size > 10_000) for (const [key, at] of lastTouch) if (t - at >= SESSION_TOUCH_MS) lastTouch.delete(key);
    const previous = lastTouch.get(id);
    if (previous !== undefined && t - previous < SESSION_TOUCH_MS && t >= previous) return false;
    lastTouch.set(id, t); return true;
  };
  app.addHook('onRequest', async (request, reply) => {
    const path = request.routeOptions.url;
    if (!path) return; // Unknown routes remain 404 and expose no business data.
    // OPS-04a: la web compilada (HTML y archivos, sin datos del negocio) se sirve sin sesión. Solo GET y HEAD.
    if (path === WEB_ROUTE) return;
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method)) {
      if (request.headers.origin !== publicOrigin) return forbid(request, reply, 'ORIGIN_NOT_ALLOWED', { message: 'Origen no permitido.' });
    }
    if ((request.method === 'GET' && ['/health', '/ready'].includes(path)) || (request.method === 'POST' && path === '/auth/login')) return;
    const token = request.cookies[cookieName];
    const session = token && /^[a-f0-9]{64}$/.test(token) ? await store.findSession(hash(token)) : null;
    // M-4 de `seguridad`: la sesión revocada (cierre de caja, salida, desactivación) responde con su código, para que la
    // web lo explique. Solo lo ve quien tiene el token.
    if (session?.revokedAt) { clearCookie(reply); return reply.code(401).send({ message: 'Tu sesión se cerró. Volvé a ingresar.', code: 'SESSION_REVOKED' }); }
    if (!session || !session.user.active || session.user.deletedAt || !isRole(session.user.role.code)) {
      clearCookie(reply); return reply.code(401).send({ message: 'Iniciá sesión para continuar.' });
    }
    // F3.8 (D-24): 30 min sin uso o 12 h desde el ingreso. Al vencer, la sesión queda revocada y se audita una sola vez.
    const now = clock();
    const ending = sessionEnding(session, now);
    if (ending === 'INVALID') { clearCookie(reply); return reply.code(401).send({ message: 'Iniciá sesión para continuar.' }); }
    if (ending) {
      let ended = false;
      try { ended = await store.expireSession(session.tokenHash, now); } catch { /* la respuesta es la misma */ }
      if (ended) await access({ type: ending, userId: session.user.id, ip: request.ip, method: request.method, route: path, status: 401, code: ending });
      clearCookie(reply); return reply.code(401).send({ message: sessionEndedMessage[ending], code: ending });
    }
    sessions.set(request, session);
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
      const csrf = request.headers['x-csrf-token'];
      if (typeof csrf !== 'string' || !sameSecret(csrf, session.csrfToken)) return forbid(request, reply, 'CSRF_INVALID', { message: 'Solicitud no válida. Volvé a intentarlo.' });
    }
    // F3.8: actividad válida (después del CSRF). Como máximo una escritura por minuto; si falla, el pedido sigue igual.
    // Además, en el proceso se intenta como máximo una vez por minuto por sesión: con muchos pedidos en paralelo de la
    // misma sesión, no ocupan cada uno una conexión esperando el bloqueo de la misma fila.
    if (now.getTime() - session.lastSeenAt.getTime() >= SESSION_TOUCH_MS && touchDue(String(session.id), now.getTime())) { try { await store.touchSession(session.id, now); } catch { /* sin efecto en la respuesta */ } }
    if (session.user.mustChangePassword && !passwordPaths.has(path)) return forbid(request, reply, 'PASSWORD_CHANGE_REQUIRED', { message: 'Cambiá tu contraseña para continuar.', code: 'PASSWORD_CHANGE_REQUIRED' });
    // F3.8: `permission` puede ser una lista; alcanza con tener uno (reiniciar contraseña: users.manage o
    // users.reset_seller_password). El rol del usuario destino lo controla el store.
    const permission = request.routeOptions.config.permission;
    const granted = permissionsByRole[session.user.role.code as keyof typeof permissionsByRole];
    if (permission && !(typeof permission === 'string' ? [permission] : permission).some(item => granted.includes(item))) return forbid(request, reply, 'PERMISSION_REQUIRED', { message: 'No tenés permiso para realizar esta operación.' });
    if (!passwordPaths.has(path) && !permission) return forbid(request, reply, 'OPERATION_NOT_ENABLED', { message: 'Operación no habilitada.' });
    // D-152: al final, así un 401/403 previo (sesión, origen, CSRF, permiso) no cambia. Ojo: un usuario con
    // `mustChangePassword` quedaría trabado en la demo (no puede cambiarla); la semilla los crea con `false`.
    if (options.demo && demoLocked(request.method, path)) return forbid(request, reply, 'DEMO_USERS_LOCKED', { ...DEMO_USERS_LOCKED });
  });
  // F3.8 (CP-SEG-02, B2): todo 403 queda en AccessEvent, también los del dominio (DomainError dentro de runOperation).
  // onSend solo toma el `code` del cuerpo; onResponse escribe después de enviar, fuera de toda transacción (un rollback
  // no lo borra) y con try/catch (nunca cambia la respuesta). Ruta: la plantilla, nunca la URL real (puede llevar búsquedas).
  app.addHook('onSend', async (request, reply, body) => {
    if (reply.statusCode === 403 && !forbiddenCodes.has(request) && typeof body === 'string') {
      try { const code = (JSON.parse(body) as { code?: unknown })?.code; if (typeof code === 'string' && /^[A-Z0-9_]{1,80}$/.test(code)) forbiddenCodes.set(request, code); } catch { /* cuerpo sin JSON */ }
    }
    return body;
  });
  const forbiddenBudget = new Map<string, { start: number; count: number }>();
  const forbiddenAllowed = (key: string, t: number) => {
    if (forbiddenBudget.size > 5000) for (const [k, entry] of forbiddenBudget) if (t - entry.start >= 60_000) forbiddenBudget.delete(k);
    let entry = forbiddenBudget.get(key);
    if (!entry || t - entry.start >= 60_000) { entry = { start: t, count: 0 }; forbiddenBudget.set(key, entry); }
    return ++entry.count <= FORBIDDEN_AUDIT_PER_MINUTE;
  };
  app.addHook('onResponse', async (request, reply) => {
    if (reply.statusCode !== 403) return;
    try {
      const userId = sessions.get(request)?.user.id ?? null;
      if (!forbiddenAllowed(userId !== null ? `user:${userId}` : `ip:${request.ip}`, clock().getTime())) return;
      await access({ type: 'FORBIDDEN', userId, ip: request.ip, method: request.method, route: request.routeOptions.url ?? null, status: 403, code: forbiddenCodes.get(request) ?? null });
    } catch { /* nunca cambia la respuesta */ }
  });
  app.post<{ Body: { login: string; password: string } }>('/auth/login', { schema: { body: loginBody } }, async (request, reply) => {
    const now = clock(); const ip = request.ip;
    const login = normalizeLogin(request.body.login);
    // F3.8 (decisión 6): 5 fallidos por login + IP, 20 por login desde cualquier IP y 30 por IP, en 15 min. El intento se
    // reserva ANTES de verificar la contraseña (atómico) y, si es correcta, se descuenta. Las claves son hashes: el texto
    // del login no se guarda.
    const limits: LoginLimit[] = [
      { scope: 'IP', keyHash: hash('ip:' + ip), limit: LOGIN_LIMITS.IP },
      { scope: 'LOGIN_IP', keyHash: hash('login-ip:' + login + '\n' + ip), limit: LOGIN_LIMITS.LOGIN_IP },
      { scope: 'LOGIN', keyHash: hash('login:' + login), limit: LOGIN_LIMITS.LOGIN },
    ];
    const reservation = await store.reserveLoginAttempt(limits, now);
    const user = await store.findUser(login);
    const event = (type: AccessEventInput['type'], status: number, detail: string | null) => access({ type, userId: user?.id ?? null, ip, method: 'POST', route: '/auth/login', status, detail });
    if (!reservation.allowed) {
      // Con la cuenta bloqueada, hasta la contraseña correcta da 429 (no se verifica). Se audita una vez por ventana.
      if (reservation.locked.length) await event('LOGIN_LOCKED', 429, reservation.locked.join(','));
      return reply.code(429).header('Retry-After', LOGIN_RETRY_AFTER).send(loginLocked);
    }
    const correct = await verifyPassword(user?.passwordHash ?? await dummyHash, request.body.password);
    if (!correct || !user?.active || user.deletedAt || !isRole(user.role.code)) {
      await event('LOGIN_FAILED', 401, !user ? 'UNKNOWN_LOGIN' : correct ? 'ACCOUNT_DISABLED' : null);
      return reply.code(401).send(loginRejected);
    }
    const fresh = sessionInput(user.id, now);
    if (!await store.createSession(fresh.input, user.passwordHash)) { await event('LOGIN_FAILED', 401, 'ACCOUNT_CHANGED'); return reply.code(401).send(loginRejected); }
    try { await store.releaseLoginAttempt(limits.map(limit => limit.keyHash), now); } catch { /* el ingreso ya es válido */ }
    await event('LOGIN_OK', 200, null);
    const previous = request.cookies[cookieName];
    if (previous && /^[a-f0-9]{64}$/.test(previous)) {
      // La sesión anterior de este navegador se reemplaza (con su usuario en la auditoría, si todavía existe).
      let replaced: AuthSession | null = null;
      try { const old = await store.findSession(hash(previous)); if (old && await store.revokeSession(old.tokenHash)) replaced = old; } catch { /* la sesión nueva ya es válida */ }
      if (replaced) await access({ type: 'SESSION_REVOKED', userId: replaced.user.id, ip, method: 'POST', route: '/auth/login', detail: 'REPLACED' });
    }
    setCookie(reply, fresh.token); return payload(user, fresh.input.csrfToken);
  });
  app.get('/auth/me', async request => { const session = sessions.get(request)!; return payload(session.user, session.csrfToken); });
  app.post('/auth/logout', async (request, reply) => {
    const session = sessions.get(request)!;
    if (await store.revokeSession(session.tokenHash)) await access({ type: 'SESSION_REVOKED', userId: session.user.id, ip: request.ip, method: 'POST', route: '/auth/logout', detail: 'LOGOUT' });
    clearCookie(reply); return reply.code(204).send();
  });
  app.post<{ Body: { currentPassword: string; newPassword: string } }>('/auth/password', { schema: { body: { type: 'object', additionalProperties: false, required: ['currentPassword', 'newPassword'], properties: { currentPassword: { type: 'string', minLength: 1, maxLength: 128 }, newPassword: { type: 'string', minLength: 12, maxLength: 128 } } } } }, async (request, reply) => {
    const { user } = sessions.get(request)!;
    // F3.8 (decisión 6): el cambio de contraseña conserva su límite, sin cambios.
    if (!await store.consumeLoginAttempt([hash('password-ip:' + request.ip), hash('password-user:' + String(user.id))], clock())) return reply.code(429).send({ message: 'Demasiados intentos. Esperá unos minutos.' });
    if (!validPassword(request.body.newPassword) || request.body.newPassword === request.body.currentPassword || !await verifyPassword(user.passwordHash, request.body.currentPassword)) return reply.code(400).send({ message: 'No se pudo cambiar la contraseña.' });
    const fresh = sessionInput(user.id, clock());
    if (!await store.changePassword(user.id, user.passwordHash, await hashPassword(request.body.newPassword), fresh.input)) return reply.code(409).send({ message: 'La cuenta cambió. Volvé a iniciar sesión.' });
    setCookie(reply, fresh.token); return payload({ ...user, mustChangePassword: false }, fresh.input.csrfToken);
  });
  app.get('/admin/users', { config: { permission: 'users.manage' } }, async () => ({ users: (await store.listUsers()).map(userDto) }));
  app.post<{ Body: { login: string; password: string; role: string } }>('/admin/users', { config: { permission: 'users.manage' }, schema: { body: { ...loginBody, required: ['login', 'password', 'role'], properties: { ...loginBody.properties, password: { type: 'string', minLength: 12, maxLength: 128 }, role: { type: 'string', enum: roles } } } } }, async (request, reply) => {
    if (!isRole(request.body.role)) return reply.code(400).send({ message: 'Rol no válido.' });
    const user = await store.createUser(normalizeLogin(request.body.login), request.body.role, await hashPassword(request.body.password), sessions.get(request)!.user.id);
    if (!user) return reply.code(409).send({ message: 'No se pudo crear el usuario.' });
    return reply.code(201).send({ user: userDto(user) });
  });
  app.patch<{ Params: { id: string }; Body: { active?: boolean; role?: string; login?: string; reason?: string } }>('/admin/users/:id', { config: { permission: 'users.manage' }, schema: { params: { type: 'object', required: ['id'], properties: { id: { type: 'string', pattern: '^[1-9][0-9]{0,19}$' } } }, body: { type: 'object', additionalProperties: false, minProperties: 1, properties: { login: loginBody.properties.login, reason: { type: 'string', minLength: 3, maxLength: 255 }, active: { type: 'boolean' }, role: { type: 'string', enum: roles } } } } }, async (request, reply) => {
    if (BigInt(request.params.id) > 18446744073709551615n) return reply.code(400).send({ message: 'Usuario no válido.' });
    if (request.body.reason !== undefined && request.body.reason.trim().length < 3) return reply.code(400).send({ message: 'Ingresá un motivo de al menos tres caracteres.' });
    if (Object.keys(request.body).every(key => key === 'reason')) return reply.code(400).send({ message: 'Ingresá un cambio.' });
    const patch = { ...(request.body.login !== undefined ? { login: normalizeLogin(request.body.login) } : {}), ...(request.body.reason ? { reason: request.body.reason.trim() } : {}), ...(request.body.active !== undefined ? { active: request.body.active } : {}), ...(request.body.role && isRole(request.body.role) ? { role: request.body.role } : {}) };
    const user = await store.updateUser(BigInt(request.params.id), patch, sessions.get(request)!.user.id);
    if (user === 'TEMPORARY_PASSWORD_PENDING') return reply.code(409).send({ code: 'TEMPORARY_PASSWORD_PENDING', message: 'Tiene una contraseña temporal pendiente: reiniciala vos antes de cambiarle el rol.' });
    if (!user) return reply.code(409).send({ message: 'No se pudo modificar el usuario. Conservá un superadmin activo.' });
    return { user: userDto(user) };
  });
  // F3.8 (PR B): ya no hay DELETE /admin/users/:id; un usuario se desactiva. Las bajas viejas (deletedAt) siguen sin
  // poder entrar ni usar una sesión (controles del ingreso y del hook).
  const idParams = { type: 'object', required: ['id'], properties: { id: { type: 'string', pattern: '^[1-9][0-9]{0,19}$' } } } as const;
  const reasonProperty = { type: 'string', minLength: 3, maxLength: 255 } as const;
  const targetId = (value: string) => { const id = BigInt(value); return id > 18446744073709551615n ? null : id; };
  const reasonOf = (value: string) => { const reason = value.trim(); return reason.length >= 3 && reason.length <= 255 ? reason : null; };
  // `revisor` (M5): sobre la propia cuenta, 409 SELF_NOT_ALLOWED en las dos rutas.
  const adminRejection = (reply: FastifyReply, kind: 'self' | 'not-found' | 'target-not-seller' | 'forbidden') => {
    if (kind === 'self') return reply.code(409).send({ code: 'SELF_NOT_ALLOWED', message: 'Sobre tu propia cuenta no se puede hacer desde acá.' });
    if (kind === 'not-found') return reply.code(404).send({ code: 'USER_NOT_FOUND', message: 'Usuario no encontrado.' });
    if (kind === 'target-not-seller') return reply.code(403).send({ code: 'TARGET_NOT_SELLER', message: 'Solo podés reiniciar la contraseña de una vendedora.' });
    return reply.code(403).send({ code: 'ACCOUNT_NOT_ALLOWED', message: 'Tu cuenta no puede realizar esta operación.' });
  };
  // F3.8 (decisión 7; CP-SEG-07): Superadmin cierra las sesiones de otro usuario sin desactivarlo.
  app.post<{ Params: { id: string }; Body: { reason: string } }>('/admin/users/:id/sessions/revoke', { config: { permission: 'users.manage' }, schema: { params: idParams, body: { type: 'object', additionalProperties: false, required: ['reason'], properties: { reason: reasonProperty } } } }, async (request, reply) => {
    const id = targetId(request.params.id), reason = reasonOf(request.body.reason);
    if (id === null || reason === null) return reply.code(400).send({ code: 'INVALID_REQUEST', message: 'Revisá el usuario y el motivo (de 3 a 255 caracteres).' });
    const result = await store.revokeSessionsByAdmin(id, reason, sessions.get(request)!.user.id);
    if (result.kind !== 'ok') return adminRejection(reply, result.kind);
    return { revoked: result.revoked };
  });
  // F3.8 (decisión 8 y D-140): contraseña temporal. Superadmin con cualquiera; Administración solo con una Vendedora.
  app.post<{ Params: { id: string }; Body: { temporaryPassword: string; reason: string } }>('/admin/users/:id/password-reset', { config: { permission: ['users.manage', 'users.reset_seller_password'] }, schema: { params: idParams, body: { type: 'object', additionalProperties: false, required: ['temporaryPassword', 'reason'], properties: { temporaryPassword: { type: 'string', minLength: 12, maxLength: 128 }, reason: reasonProperty } } } }, async (request, reply) => {
    const id = targetId(request.params.id), reason = reasonOf(request.body.reason);
    if (id === null || reason === null || !validPassword(request.body.temporaryPassword)) return reply.code(400).send({ code: 'INVALID_REQUEST', message: 'Revisá la contraseña temporal (de 12 a 128 caracteres) y el motivo (de 3 a 255).' });
    const result = await store.resetPassword(id, await hashPassword(request.body.temporaryPassword), reason, sessions.get(request)!.user.id);
    if (result.kind !== 'ok') return adminRejection(reply, result.kind);
    return { user: userDto(result.user) };
  });
  // F3.8 (D-140): la lista de Administración para reiniciar contraseñas: solo vendedoras, sin las dadas de baja.
  app.get('/admin/users/sellers', { config: { permission: 'users.reset_seller_password' } }, async () => ({ users: (await store.listSellers()).map(userDto) }));
  const currentUser = (request: FastifyRequest) => sessions.get(request)?.user ?? null;
  /**
   * F3.8 (decisión 1): después de una operación que puede revocar la sesión de quien la pide (el cierre de caja), dice si
   * la sesión de este pedido quedó revocada y, en ese caso, borra la cookie. Si la consulta falla, no la borra (el
   * próximo pedido igual da 401).
   */
  const sessionClosed = async (request: FastifyRequest, reply: FastifyReply): Promise<boolean> => {
    const session = sessions.get(request); if (!session) return false;
    try { const fresh = await store.findSession(session.tokenHash); if (fresh && !fresh.revokedAt) return false; } catch { return false; }
    clearCookie(reply); return true;
  };
  return Object.assign(currentUser, { sessionClosed });
}
declare module 'fastify' { interface FastifyContextConfig { permission?: string | readonly string[]; } }
