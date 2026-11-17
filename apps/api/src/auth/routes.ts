import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { WEB_ROUTE } from '../web.js';
import * as argon2 from 'argon2';
import cookie from '@fastify/cookie';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { isRole, normalizeLogin, permissionsByRole, roles, validPassword } from './policy.js';
import type { AuthSession, AuthStore, AuthUser, SessionInput } from './store.js';

const ttl = 8 * 60 * 60_000;
const cookieName = 'indecia_session';
const hash = (input: string) => createHash('sha256').update(input).digest('hex');
const argonOptions = { type: argon2.argon2id, memoryCost: 65536, timeCost: 3, parallelism: 1 } as const;
export const hashPassword = (value: string) => argon2.hash(value, argonOptions);
export const verifyPassword = async (encoded: string, value: string) => { try { return await argon2.verify(encoded, value); } catch { return false; } };
export interface AuthOptions { store: AuthStore; publicOrigin: string; secureCookies: boolean; }
export function userDto(user: AuthUser) { return { id: String(user.id), login: user.login, role: user.role.code, active: user.active, mustChangePassword: user.mustChangePassword }; }
function sessionInput(userId: bigint): { token: string; input: SessionInput } {
  const token = randomBytes(32).toString('hex');
  return { token, input: { userId, tokenHash: hash(token), csrfToken: randomBytes(32).toString('hex'), expiresAt: new Date(Date.now() + ttl) } };
}
function sameSecret(a: string, b: string): boolean { const x = Buffer.from(a); const y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); }
function payload(user: AuthUser, csrfToken: string) { return { user: userDto(user), permissions: isRole(user.role.code) ? permissionsByRole[user.role.code] : [], csrfToken }; }
const loginBody = { type: 'object', additionalProperties: false, required: ['login', 'password'], properties: { login: { type: 'string', minLength: 3, maxLength: 64, pattern: '^[a-zA-Z0-9._@+-]+$' }, password: { type: 'string', minLength: 1, maxLength: 128 } } } as const;

export function registerAuth(app: FastifyInstance, options: AuthOptions) {
  const { store, publicOrigin, secureCookies } = options;
  const configuredOrigin = new URL(publicOrigin);
  if (configuredOrigin.origin !== publicOrigin || !['http:', 'https:'].includes(configuredOrigin.protocol)) throw new Error('PUBLIC_ORIGIN must be an exact HTTP(S) origin');
  if (secureCookies && configuredOrigin.protocol !== 'https:') throw new Error('Production authentication requires HTTPS PUBLIC_ORIGIN');
  app.register(cookie);
  const dummyHash = hashPassword(randomBytes(32).toString('hex'));
  const sessions = new WeakMap<FastifyRequest, AuthSession>();
  const passwordPaths = new Set(['/auth/me', '/auth/logout', '/auth/password']);
  const setCookie = (reply: FastifyReply, token: string) => reply.setCookie(cookieName, token, { path: '/', httpOnly: true, secure: secureCookies, sameSite: 'strict', maxAge: ttl / 1000 });
  const clearCookie = (reply: FastifyReply) => reply.clearCookie(cookieName, { path: '/', httpOnly: true, secure: secureCookies, sameSite: 'strict' });
  app.addHook('onRequest', async (request, reply) => {
    if (request.url.startsWith('/auth') || request.url.startsWith('/admin')) reply.header('Cache-Control', 'no-store');
    const path = request.routeOptions.url;
    if (!path) return; // Unknown routes remain 404 and expose no business data.
    // OPS-04a: la web compilada (HTML y archivos, sin datos del negocio) se sirve sin sesión. Solo GET y HEAD.
    if (path === WEB_ROUTE) return;
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method)) {
      if (request.headers.origin !== publicOrigin) return reply.code(403).send({ message: 'Origen no permitido.' });
    }
    if ((request.method === 'GET' && ['/health', '/ready'].includes(path)) || (request.method === 'POST' && path === '/auth/login')) return;
    const token = request.cookies[cookieName];
    const session = token && /^[a-f0-9]{64}$/.test(token) ? await store.findSession(hash(token)) : null;
    if (!session || session.revokedAt || session.expiresAt <= new Date() || !session.user.active || session.user.deletedAt || !isRole(session.user.role.code)) {
      clearCookie(reply); return reply.code(401).send({ message: 'Iniciá sesión para continuar.' });
    }
    sessions.set(request, session);
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
      const csrf = request.headers['x-csrf-token'];
      if (typeof csrf !== 'string' || !sameSecret(csrf, session.csrfToken)) return reply.code(403).send({ message: 'Solicitud no válida. Volvé a intentarlo.' });
    }
    if (session.user.mustChangePassword && !passwordPaths.has(path)) return reply.code(403).send({ message: 'Cambiá tu contraseña para continuar.', code: 'PASSWORD_CHANGE_REQUIRED' });
    const permission = request.routeOptions.config.permission;
    if (permission && !permissionsByRole[session.user.role.code as keyof typeof permissionsByRole].includes(permission)) return reply.code(403).send({ message: 'No tenés permiso para realizar esta operación.' });
    if (!passwordPaths.has(path) && !permission) return reply.code(403).send({ message: 'Operación no habilitada.' });
  });
  app.post<{ Body: { login: string; password: string } }>('/auth/login', { schema: { body: loginBody } }, async (request, reply) => {
    const login = normalizeLogin(request.body.login);
    const allowed = await store.consumeLoginAttempt([hash('ip:' + request.ip), hash('login:' + login)], new Date());
    if (!allowed) return reply.code(429).header('Retry-After', '900').send({ message: 'Demasiados intentos. Esperá unos minutos.' });
    const user = await store.findUser(login);
    const correct = await verifyPassword(user?.passwordHash ?? await dummyHash, request.body.password);
    if (!correct || !user?.active || user.deletedAt || !isRole(user.role.code)) return reply.code(401).send({ message: 'Usuario o contraseña incorrectos.' });
    const fresh = sessionInput(user.id);
    if (!await store.createSession(fresh.input, user.passwordHash)) return reply.code(401).send({ message: 'Usuario o contraseña incorrectos.' });
    const previous = request.cookies[cookieName];
    if (previous && /^[a-f0-9]{64}$/.test(previous)) await store.revokeSession(hash(previous));
    setCookie(reply, fresh.token); return payload(user, fresh.input.csrfToken);
  });
  app.get('/auth/me', async request => { const session = sessions.get(request)!; return payload(session.user, session.csrfToken); });
  app.post('/auth/logout', async (request, reply) => { await store.revokeSession(sessions.get(request)!.tokenHash); clearCookie(reply); return reply.code(204).send(); });
  app.post<{ Body: { currentPassword: string; newPassword: string } }>('/auth/password', { schema: { body: { type: 'object', additionalProperties: false, required: ['currentPassword', 'newPassword'], properties: { currentPassword: { type: 'string', minLength: 1, maxLength: 128 }, newPassword: { type: 'string', minLength: 12, maxLength: 128 } } } } }, async (request, reply) => {
    const { user } = sessions.get(request)!;
    if (!await store.consumeLoginAttempt([hash('password-ip:' + request.ip), hash('password-user:' + String(user.id))], new Date())) return reply.code(429).send({ message: 'Demasiados intentos. Esperá unos minutos.' });
    if (!validPassword(request.body.newPassword) || request.body.newPassword === request.body.currentPassword || !await verifyPassword(user.passwordHash, request.body.currentPassword)) return reply.code(400).send({ message: 'No se pudo cambiar la contraseña.' });
    const fresh = sessionInput(user.id);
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
    if (!user) return reply.code(409).send({ message: 'No se pudo modificar el usuario. Conservá un superadmin activo.' });
    return { user: userDto(user) };
  });
  app.delete<{ Params: { id: string }; Body: { reason: string } }>('/admin/users/:id', { config: { permission: 'users.manage' }, schema: { params: { type: 'object', required: ['id'], properties: { id: { type: 'string', pattern: '^[1-9][0-9]{0,19}$' } } }, body: { type: 'object', additionalProperties: false, required: ['reason'], properties: { reason: { type: 'string', minLength: 3, maxLength: 255 } } } } }, async (request, reply) => {
    if (BigInt(request.params.id) > 18446744073709551615n || request.body.reason.trim().length < 3) return reply.code(400).send({ message: 'Revisá el usuario y el motivo.' });
    if (!await store.deleteUser(BigInt(request.params.id), request.body.reason.trim(), sessions.get(request)!.user.id)) return reply.code(409).send({ message: 'No se pudo borrar el usuario. Conservá un superadmin activo y tu propio acceso.' });
    return reply.code(204).send();
  });
  return (request: FastifyRequest) => sessions.get(request)?.user ?? null;
}
declare module 'fastify' { interface FastifyContextConfig { permission?: string; } }
