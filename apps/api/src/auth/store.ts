import { Prisma, type PrismaClient } from '@prisma/client';
import type { RoleCode } from './policy.js';
export interface AuthUser { id: bigint; login: string; passwordHash: string; active: boolean; deletedAt?: Date | null; mustChangePassword: boolean; role: { code: string }; }
/** F3.8 (D-24): `createdAt` y `lastSeenAt` sirven para recalcular el vencimiento en el servidor (12 h y 30 min sin uso). */
export interface AuthSession { id: bigint; tokenHash: string; csrfToken: string; createdAt: Date; lastSeenAt: Date; expiresAt: Date; revokedAt: Date | null; user: AuthUser; }
export interface SessionInput { userId: bigint; tokenHash: string; csrfToken: string; createdAt: Date; lastSeenAt: Date; expiresAt: Date; }
/** F3.8 (decisión 3): tipos de AccessEvent; el CHECK de la migración acepta solo estos. */
export type AccessEventType = 'LOGIN_OK' | 'LOGIN_FAILED' | 'LOGIN_LOCKED' | 'FORBIDDEN' | 'SESSION_IDLE' | 'SESSION_EXPIRED' | 'SESSION_REVOKED';
/** Nunca lleva el texto del login, la contraseña, el cuerpo, la query, la cookie, el CSRF ni el navegador. */
export interface AccessEventInput { type: AccessEventType; userId?: bigint | null; ip?: string | null; method?: string | null; route?: string | null; status?: number | null; code?: string | null; detail?: string | null; }
/** F3.8 (decisión 6): una clave del bloqueo del login, con su tope de intentos fallidos en la ventana. */
export type LoginScope = 'IP' | 'LOGIN_IP' | 'LOGIN';
export interface LoginLimit { scope: LoginScope; keyHash: string; limit: number; }
/** `locked`: las claves que se bloquearon con ESTE intento (una vez por ventana); se audita LOGIN_LOCKED. */
export interface LoginReservation { allowed: boolean; locked: LoginScope[]; }
export const LOGIN_WINDOW_MS = 15 * 60_000;
/**
 * F3.8 (decisión 6, B1 de `seguridad`): con los intentos ya contados de cada clave (en orden), decide si este intento se
 * reserva. Si alguna clave llegó a su tope, el intento se rechaza (429, sin verificar la contraseña) y se suma SOLO a las
 * claves bloqueadas: así un bloqueo "por usuario y equipo" no consume el cupo del usuario desde otros equipos ni el de la
 * IP. Cada clave se audita una sola vez por ventana: cuando pasa de exactamente el tope a uno más.
 */
export function decideLoginReservation(limits: LoginLimit[], current: number[]): { allowed: boolean; increment: number[]; locked: LoginScope[] } {
  const over = limits.map((_limit, index) => index).filter(index => (current[index] ?? 0) >= limits[index]!.limit);
  if (!over.length) return { allowed: true, increment: limits.map((_limit, index) => index), locked: [] };
  return { allowed: false, increment: over, locked: over.filter(index => current[index] === limits[index]!.limit).map(index => limits[index]!.scope) };
}
export interface AuthStore {
  findUser(login: string): Promise<AuthUser | null>;
  findSession(hash: string): Promise<AuthSession | null>;
  createSession(input: SessionInput, expectedPasswordHash: string): Promise<boolean>;
  /** true si revocó una sesión activa (así SESSION_REVOKED se audita una sola vez). */
  revokeSession(hash: string): Promise<boolean>;
  /** F3.8: revoca una sesión vencida (inactividad o 12 h). true si la revocó este pedido. */
  expireSession(hash: string, now: Date): Promise<boolean>;
  /** F3.8: actualiza `lastSeenAt` solo si pasó más de un minuto y la sesión no está revocada. */
  touchSession(id: bigint, now: Date): Promise<void>;
  changePassword(userId: bigint, expectedHash: string, passwordHash: string, session: SessionInput): Promise<boolean>;
  /** Límite del cambio de contraseña (sin cambios en F3.8): 30 por IP y 5 por usuario, contando todos los intentos. */
  consumeLoginAttempt(keys: string[], now: Date): Promise<boolean>;
  /** F3.8 (decisión 6): reserva el intento ANTES de verificar la contraseña, en una transacción. */
  reserveLoginAttempt(limits: LoginLimit[], now: Date): Promise<LoginReservation>;
  /** F3.8 (decisión 6): con la contraseña correcta se descuenta la reserva (solo de la ventana en la que se reservó). */
  releaseLoginAttempt(keyHashes: string[], reservedAt: Date): Promise<void>;
  recordAccess(event: AccessEventInput): Promise<void>;
  listUsers(): Promise<AuthUser[]>;
  createUser(login: string, role: RoleCode, passwordHash: string, actorId: bigint): Promise<AuthUser | null>;
  deleteUser(id: bigint, reason: string, actorId: bigint): Promise<boolean>;
  updateUser(id: bigint, patch: { active?: boolean; role?: RoleCode; login?: string; reason?: string }, actorId: bigint): Promise<AuthUser | null>;
}
const clip = (value: string | null | undefined, max: number) => value == null ? null : value.slice(0, max);
/** Solo los campos permitidos, acotados al largo de cada columna. */
export function accessEventData(event: AccessEventInput) {
  return { type: event.type, userId: event.userId ?? null, ip: clip(event.ip, 45), method: clip(event.method, 10), route: clip(event.route, 191), status: event.status ?? null, code: clip(event.code, 80), detail: clip(event.detail, 100) };
}
/**
 * F3.8 (decisión 1, D-26; B4 de `seguridad`): al confirmar el cierre de caja se revocan todas las sesiones activas de
 * usuarios con rol Vendedor y las de quien abrió el turno, quien empezó el cierre y quien lo confirma, aunque sean de
 * Administración. Corre DENTRO de la transacción de la operación idempotente del cierre: si el cierre falla no revoca, y
 * el reintento con la misma clave devuelve el resultado guardado sin volver a pasar por acá.
 * Supuesto (decisión 1): una sola caja de mostrador. Con dos cajas habría que revisarlo.
 */
export async function revokeSessionsOnCashClose(tx: Prisma.TransactionClient, userIds: bigint[], now: Date): Promise<{ userId: bigint }[]> {
  const people = [...new Set(userIds.map(String))].map(id => BigInt(id));
  // Solo se bloquean las filas de Session (OF s): las de User y Role no, así no se cruza con el bloqueo del autor en runOperation.
  const rows = await tx.$queryRaw<{ id: bigint; userId: bigint }[]>`SELECT s.id, s.userId FROM Session s JOIN User u ON u.id = s.userId JOIN Role r ON r.id = u.roleId WHERE s.revokedAt IS NULL AND s.expiresAt > ${now} AND (r.code = 'SELLER'${people.length ? Prisma.sql` OR s.userId IN (${Prisma.join(people)})` : Prisma.empty}) ORDER BY s.id FOR UPDATE OF s`;
  if (!rows.length) return [];
  await tx.session.updateMany({ where: { id: { in: rows.map(row => row.id) }, revokedAt: null }, data: { revokedAt: now } });
  await tx.accessEvent.createMany({ data: rows.map(row => accessEventData({ type: 'SESSION_REVOKED', userId: row.userId, detail: 'CASH_CLOSE' })) });
  return rows.map(row => ({ userId: row.userId }));
}
/** Revoca las sesiones activas de un usuario dentro de una transacción y deja un SESSION_REVOKED por sesión revocada. */
async function revokeUserSessions(tx: Prisma.TransactionClient, userId: bigint, now: Date, detail: string): Promise<void> {
  const result = await tx.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now } });
  const count = result?.count ?? 0;
  if (count > 0) await tx.accessEvent.createMany({ data: Array.from({ length: count }, () => accessEventData({ type: 'SESSION_REVOKED', userId, detail })) });
}
/**
 * F3.8 (`05` §6.4): purga de retención en tandas (`DELETE ... LIMIT`, en bucle): AccessEvent de más de un año y Session
 * vencidas hace más de un año. Devuelve solo cantidades. No toca AuditEvent (10 años).
 */
export async function purgeAccessData(db: PrismaClient, cutoff: Date, batchSize = 1000, maxBatches = 1000): Promise<{ accessEvents: number; sessions: number; batches: number; truncated: boolean }> {
  let accessEvents = 0, sessions = 0, batches = 0, truncated = false;
  for (let i = 0; ; i++) {
    if (i >= maxBatches) { truncated = true; break; }
    const deleted = await db.$executeRaw`DELETE FROM AccessEvent WHERE createdAt < ${cutoff} ORDER BY id LIMIT ${batchSize}`;
    batches++; accessEvents += deleted; if (deleted < batchSize) break;
  }
  for (let i = 0; ; i++) {
    if (i >= maxBatches) { truncated = true; break; }
    const deleted = await db.$executeRaw`DELETE FROM Session WHERE expiresAt < ${cutoff} ORDER BY id LIMIT ${batchSize}`;
    batches++; sessions += deleted; if (deleted < batchSize) break;
  }
  return { accessEvents, sessions, batches, truncated };
}
const isWriteConflict = (error: unknown) => ['P2034'].includes(String((error as { code?: string }).code)) || /deadlock|1213/i.test(String((error as Error)?.message));
const includeRole = { role: true } as const;
export function prismaAuthStore(db: PrismaClient): AuthStore {
  return {
    findUser: login => db.user.findUnique({ where: { login }, include: includeRole }),
    findSession: tokenHash => db.session.findUnique({ where: { tokenHash }, include: { user: { include: includeRole } } }),
    // F3.8: el ingreso ya no va a AuditEvent (`auth.login`); lo registra la ruta en AccessEvent (LOGIN_OK), fuera de esta
    // transacción, así una falla de la auditoría de accesos no cambia la respuesta.
    async createSession(input, expectedPasswordHash) {
      return db.$transaction(async tx => {
        const user = await tx.user.findUnique({ where: { id: input.userId } });
        if (!user?.active || user.deletedAt || user.passwordHash !== expectedPasswordHash) return false;
        await tx.session.create({ data: input });
        return true;
      }, { isolationLevel: 'Serializable' });
    },
    async revokeSession(tokenHash) { return (await db.session.updateMany({ where: { tokenHash, revokedAt: null }, data: { revokedAt: new Date() } })).count > 0; },
    async expireSession(tokenHash, now) { return (await db.session.updateMany({ where: { tokenHash, revokedAt: null }, data: { revokedAt: now } })).count > 0; },
    // Nunca pisa una revocación (revokedAt IS NULL) y escribe como máximo una vez por minuto, aun con pedidos en paralelo.
    async touchSession(id, now) { await db.session.updateMany({ where: { id, revokedAt: null, lastSeenAt: { lt: new Date(now.getTime() - 60_000) } }, data: { lastSeenAt: now } }); },
    async changePassword(userId, expectedHash, passwordHash, session) {
      return db.$transaction(async tx => {
        const result = await tx.user.updateMany({ where: { id: userId, active: true, deletedAt: null, passwordHash: expectedHash }, data: { passwordHash, mustChangePassword: false } });
        if (!result.count) return false;
        await revokeUserSessions(tx, userId, new Date(), 'PASSWORD_CHANGED');
        await tx.session.create({ data: session });
        await tx.auditEvent.create({ data: { actorId: userId, action: 'auth.password.changed', entity: 'User', entityId: String(userId) } });
        return true;
      });
    },
    async consumeLoginAttempt(keys, now) {
      const cutoff = new Date(now.getTime() - LOGIN_WINDOW_MS);
      await db.loginThrottle.deleteMany({ where: { windowStart: { lt: new Date(now.getTime() - 24 * 60 * 60_000) } } });
      return db.$transaction(async tx => {
        const counts: number[] = [];
        for (const [index, keyHash] of keys.entries()) {
          await tx.$executeRaw`INSERT INTO LoginThrottle (keyHash, windowStart, attempts) VALUES (${keyHash}, ${now}, 1) ON DUPLICATE KEY UPDATE attempts = IF(windowStart < ${cutoff}, 1, attempts + 1), windowStart = IF(windowStart < ${cutoff}, ${now}, windowStart)`;
          const row = await tx.loginThrottle.findUniqueOrThrow({ where: { keyHash } }); counts.push(row.attempts);
          if (index === 0 && row.attempts > 30) return false;
        }
        return counts.every((count, index) => count <= (index === 0 ? 30 : 5));
      });
    },
    async reserveLoginAttempt(limits, now) {
      const cutoff = new Date(now.getTime() - LOGIN_WINDOW_MS);
      // Cada fila se bloquea (INSERT ... ON DUPLICATE KEY UPDATE) en el mismo orden en todos los pedidos; los intentos en
      // paralelo se serializan y como máximo `limit` llegan a verificar la contraseña. Ante un deadlock, se reintenta.
      for (let attempt = 0; ; attempt++) {
        try {
          // M-3: la limpieza de ventanas viejas va dentro del reintento (un deadlock ahí tampoco da 500).
          await db.loginThrottle.deleteMany({ where: { windowStart: { lt: new Date(now.getTime() - 24 * 60 * 60_000) } } });
          return await db.$transaction(async tx => {
            const current: number[] = [];
            for (const { keyHash } of limits) {
              await tx.$executeRaw`INSERT INTO LoginThrottle (keyHash, windowStart, attempts) VALUES (${keyHash}, ${now}, 0) ON DUPLICATE KEY UPDATE attempts = IF(windowStart < ${cutoff}, 0, attempts), windowStart = IF(windowStart < ${cutoff}, ${now}, windowStart)`;
              // S-1 (B1): lectura con bloqueo. Una lectura común en REPEATABLE READ ve la foto de la transacción, que puede
              // ser anterior a los intentos que otros pedidos ya confirmaron sobre otra clave (por ejemplo, el login desde
              // otra IP), y el tope por login se podía pasar.
              const [row] = await tx.$queryRaw<{ attempts: number | bigint }[]>`SELECT attempts FROM LoginThrottle WHERE keyHash = ${keyHash} FOR UPDATE`;
              current.push(Number(row?.attempts ?? 0));
            }
            const decision = decideLoginReservation(limits, current);
            for (const index of decision.increment) await tx.$executeRaw`UPDATE LoginThrottle SET attempts = attempts + 1 WHERE keyHash = ${limits[index]!.keyHash}`;
            return { allowed: decision.allowed, locked: decision.locked };
          });
        } catch (error) { if (attempt >= 3 || !isWriteConflict(error)) throw error; }
      }
    },
    async releaseLoginAttempt(keyHashes, reservedAt) {
      if (!keyHashes.length) return;
      await db.$executeRaw`UPDATE LoginThrottle SET attempts = IF(attempts > 0, attempts - 1, 0) WHERE keyHash IN (${Prisma.join(keyHashes)}) AND windowStart <= ${reservedAt}`;
    },
    async recordAccess(event) { await db.accessEvent.create({ data: accessEventData(event) }); },
    listUsers: () => db.user.findMany({ where: { deletedAt: null }, include: includeRole, orderBy: { login: 'asc' } }),
    async createUser(login, roleCode, passwordHash, actorId) {
      try {
        return await db.$transaction(async tx => {
          await tx.$queryRaw`SELECT id FROM Role WHERE code = 'SUPERADMIN' FOR UPDATE`;
          await tx.$queryRaw`SELECT id FROM User WHERE id = ${actorId} FOR UPDATE`;
          const actor = await tx.user.findUnique({ where: { id: actorId }, include: includeRole });
          if (!actor?.active || actor.deletedAt || actor.role.code !== 'SUPERADMIN' || actor.mustChangePassword) return null;
          const role = await tx.role.upsert({ where: { code: roleCode }, create: { code: roleCode }, update: {} });
          const user = await tx.user.create({ data: { login, passwordHash, roleId: role.id }, include: includeRole });
          await tx.auditEvent.create({ data: { actorId, action: 'auth.user.created', entity: 'User', entityId: String(user.id), changes: { login, role: roleCode } } });
          return user;
        });
      } catch (error) { if ((error as { code?: string }).code === 'P2002') return null; throw error; }
    },
    async updateUser(id, patch, actorId) {
      try { return await db.$transaction(async tx => {
        // Serializes privileged account updates and protects the final active superadmin.
        await tx.$queryRaw`SELECT id FROM Role WHERE code = 'SUPERADMIN' FOR UPDATE`;
        await tx.$queryRaw`SELECT id FROM User WHERE id = ${actorId} FOR UPDATE`;
        const actor = await tx.user.findUnique({ where: { id: actorId }, include: includeRole });
        if (!actor?.active || actor.deletedAt || actor.role.code !== 'SUPERADMIN' || actor.mustChangePassword) return null;
        const current = await tx.user.findUnique({ where: { id }, include: includeRole });
        if (!current || current.deletedAt) return null;
        if (id === actorId && (patch.active === false || (patch.role && patch.role !== 'SUPERADMIN'))) return null;
        if (current.active && current.role.code === 'SUPERADMIN' && (patch.active === false || (patch.role && patch.role !== 'SUPERADMIN'))) {
          const count = await tx.user.count({ where: { active: true, deletedAt: null, role: { code: 'SUPERADMIN' } } });
          if (count <= 1) return null;
        }
        const role = patch.role ? await tx.role.upsert({ where: { code: patch.role }, create: { code: patch.role }, update: {} }) : null;
        const user = await tx.user.update({ where: { id }, data: { ...(patch.login !== undefined ? { login: patch.login } : {}), ...(patch.active !== undefined ? { active: patch.active } : {}), ...(role ? { roleId: role.id } : {}) }, include: includeRole });
        // F3.8: cada sesión revocada deja un SESSION_REVOKED (DEACTIVATED al desactivar; USER_UPDATED en otro cambio).
        await revokeUserSessions(tx, id, new Date(), patch.active === false ? 'DEACTIVATED' : 'USER_UPDATED');
        await tx.auditEvent.create({ data: { actorId, action: 'auth.user.updated', reason: patch.reason ?? 'Administración de acceso', entity: 'User', entityId: String(id), changes: { before: { login: current.login, active: current.active, role: current.role.code }, after: { login: user.login, active: user.active, role: user.role.code }, reason: patch.reason ?? 'Administración de acceso' } } });
        return user;
      }); } catch (error) { if ((error as { code?: string }).code === 'P2002') return null; throw error; }
    },
    async deleteUser(id, reason, actorId) {
      return db.$transaction(async tx => {
        await tx.$queryRaw`SELECT id FROM Role WHERE code = 'SUPERADMIN' FOR UPDATE`;
        await tx.$queryRaw`SELECT id FROM User WHERE id = ${actorId} FOR UPDATE`;
        const actor = await tx.user.findUnique({ where: { id: actorId }, include: includeRole });
        if (!actor?.active || actor.deletedAt || actor.mustChangePassword || actor.role.code !== 'SUPERADMIN' || id === actorId) return false;
        const current = await tx.user.findUnique({ where: { id }, include: includeRole });
        if (!current || current.deletedAt) return false;
        if (current.active && current.role.code === 'SUPERADMIN' && await tx.user.count({ where: { active: true, deletedAt: null, role: { code: 'SUPERADMIN' } } }) <= 1) return false;
        // Tombstone retains the user's identity and every financial/audit reference. Login stays reserved.
        await tx.user.update({ where: { id }, data: { active: false, deletedAt: new Date() } });
        await tx.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
        await tx.auditEvent.create({ data: { actorId, action: 'auth.user.deleted', reason, entity: 'User', entityId: String(id), changes: { before: { login: current.login, active: current.active, role: current.role.code }, reason } } });
        return true;
      });
    },
  };
}
