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
  /** F3.8 (decisión 7): Superadmin cierra todas las sesiones de un usuario sin desactivarlo. */
  revokeSessionsByAdmin(id: bigint, reason: string, actorId: bigint): Promise<AdminUserResult<{ revoked: number }>>;
  /** F3.8 (decisión 8 y D-140): contraseña temporal, con cambio obligatorio al entrar y sesiones cerradas. */
  resetPassword(id: bigint, passwordHash: string, reason: string, actorId: bigint): Promise<AdminUserResult<{ user: AuthUser }>>;
  /** F3.8 (D-140): las vendedoras que no están dadas de baja, para Administración. */
  listSellers(): Promise<AuthUser[]>;
  /** `TEMPORARY_PASSWORD_PENDING` (F3.8, M-1): no se asciende una cuenta con contraseña temporal pendiente. */
  updateUser(id: bigint, patch: { active?: boolean; role?: RoleCode; login?: string; reason?: string }, actorId: bigint): Promise<AuthUser | null | 'TEMPORARY_PASSWORD_PENDING'>;
}
/**
 * Resultado de una acción de administración sobre otro usuario. Los motivos de rechazo se traducen a un `code` en la ruta:
 * SELF_NOT_ALLOWED, USER_NOT_FOUND, TARGET_NOT_SELLER y ACCOUNT_NOT_ALLOWED (la cuenta de quien lo pide ya no puede).
 */
export type AdminUserResult<T> = ({ kind: 'ok' } & T) | { kind: 'self' | 'not-found' | 'target-not-seller' | 'forbidden' };
/**
 * F3.8 (decisión 8 y D-140): Superadmin con cualquiera; Administración solo con una Vendedora; nadie más.
 * `targetRole` null: el usuario no existe o está dado de baja. Para Administración responde igual que "no es vendedora"
 * (`revisor`, M4), así no puede saber qué ids existen.
 */
export type AdminDecision = 'ok' | 'forbidden' | 'target-not-seller' | 'not-found';
export function passwordResetDecision(actorRole: string, targetRole: string | null): AdminDecision {
  if (actorRole === 'SUPERADMIN') return targetRole === null ? 'not-found' : 'ok';
  if (actorRole === 'ADMIN') return targetRole === 'SELLER' ? 'ok' : 'target-not-seller';
  return 'forbidden';
}
/** F3.8 (decisión 7): cerrar sesiones de otro usuario es solo de Superadmin. */
export function sessionRevokeDecision(actorRole: string, targetRole: string | null): AdminDecision {
  if (actorRole !== 'SUPERADMIN') return 'forbidden';
  return targetRole === null ? 'not-found' : 'ok';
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
 *
 * Orden de bloqueos (`seguridad`, PR A): primero los User afectados (FOR SHARE, ordenados por id) y recién después las
 * filas de Session. Revocar cambia `revokedAt`, que está en el índice de la FK Session.userId, e InnoDB toma igual un
 * bloqueo compartido sobre cada User: tomarlo antes y en orden evita ciclos con quien bloquea un User y después otra cosa.
 *
 * Segunda pasada (`seguridad`, PR B, M-3): con `lockedUserIds` (los que ya bloqueó la primera) no se consultan las
 * vendedoras de nuevo y solo se miran esos usuarios, así no se pide un bloqueo de User nuevo con las cuentas ya
 * bloqueadas. Con `createdUpTo`, tampoco se tocan sesiones creadas después de la primera pasada.
 * Devuelve las sesiones revocadas y los usuarios bloqueados (para la segunda pasada).
 */
export async function revokeSessionsOnCashClose(tx: Prisma.TransactionClient, userIds: bigint[], now: Date, options: { createdUpTo?: Date; lockedUserIds?: bigint[] } = {}): Promise<{ revoked: { userId: bigint }[]; lockedUserIds: bigint[] }> {
  let ids: bigint[];
  if (options.lockedUserIds) {
    const locked = new Set(options.lockedUserIds.map(String));
    ids = [...new Set(userIds.map(String))].filter(id => locked.has(id)).map(id => BigInt(id));
  } else {
    // Las vendedoras salen del rol: se consultan sus ids primero (lectura sin bloqueo) y se suman a las personas del turno.
    const sellers = await tx.$queryRaw<{ id: bigint }[]>`SELECT u.id FROM User u JOIN Role r ON r.id = u.roleId WHERE r.code = 'SELLER'`;
    ids = [...new Set([...userIds, ...sellers.map(row => row.id)].map(String))].map(id => BigInt(id));
  }
  ids.sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
  if (!ids.length) return { revoked: [], lockedUserIds: options.lockedUserIds ?? [] };
  await tx.$queryRaw`SELECT id FROM User WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR SHARE`;
  const lockedUserIds = options.lockedUserIds ?? ids;
  const rows = await tx.$queryRaw<{ id: bigint; userId: bigint }[]>`SELECT id, userId FROM Session WHERE userId IN (${Prisma.join(ids)}) AND revokedAt IS NULL AND expiresAt > ${now}${options.createdUpTo ? Prisma.sql` AND createdAt <= ${options.createdUpTo}` : Prisma.empty} ORDER BY id FOR UPDATE`;
  if (!rows.length) return { revoked: [], lockedUserIds };
  await tx.session.updateMany({ where: { id: { in: rows.map(row => row.id) }, revokedAt: null }, data: { revokedAt: now } });
  await tx.accessEvent.createMany({ data: rows.map(row => accessEventData({ type: 'SESSION_REVOKED', userId: row.userId, detail: 'CASH_CLOSE' })) });
  return { revoked: rows.map(row => ({ userId: row.userId })), lockedUserIds };
}
/** Revoca las sesiones activas de un usuario dentro de una transacción y deja un SESSION_REVOKED por sesión revocada. */
async function revokeUserSessions(tx: Prisma.TransactionClient, userId: bigint, now: Date, detail: string): Promise<number> {
  const result = await tx.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now } });
  const count = result?.count ?? 0;
  if (count > 0) await tx.accessEvent.createMany({ data: Array.from({ length: count }, () => accessEventData({ type: 'SESSION_REVOKED', userId, detail })) });
  return count;
}
/**
 * F3.8 (decisiones 7 y 8): bloquea primero a quien lo pide y después al usuario destino (`seguridad`, M-2: el mismo orden
 * que runOperation, que bloquea a su autor antes que cualquier otra cosa) y valida los dos dentro de la transacción.
 * `allowed` decide con el rol vigente de quien lo pide, no con el de su sesión.
 * Ciclos posibles (orden inverso entre dos personas), los dos raros: dos Superadmin que se reinician entre sí al mismo
 * tiempo, o una persona de Administración que intenta reiniciar a un Superadmin (se rechaza igual) mientras ese
 * Superadmin la edita (`updateUser` bloquea Role, a quien lo pide y al destino). InnoDB lo detecta (1213), revierte una
 * transacción entera y ese pedido falla sin dejar nada a medias; se puede repetir.
 */
async function lockAdminTarget(tx: Prisma.TransactionClient, id: bigint, actorId: bigint, allowed: (actorRole: string, targetRole: string | null) => AdminDecision) {
  if (id === actorId) return { kind: 'self' as const };
  // B-1 de `seguridad`: los dos bloqueos ANTES de cualquier lectura común. Con REPEATABLE READ, la primera lectura común
  // fija la foto de la transacción; si fuera antes de bloquear al destino, su rol podría salir viejo (un ascenso
  // confirmado en el medio no se vería).
  await tx.$queryRaw`SELECT id FROM User WHERE id = ${actorId} FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM User WHERE id = ${id} FOR UPDATE`;
  const actor = await tx.user.findUnique({ where: { id: actorId }, include: includeRole });
  if (!actor?.active || actor.deletedAt || actor.mustChangePassword) return { kind: 'forbidden' as const };
  const found = await tx.user.findUnique({ where: { id }, include: includeRole });
  const target = found && !found.deletedAt ? found : null;
  const decision = allowed(actor.role.code, target ? target.role.code : null);
  return decision === 'ok' && target ? { kind: 'ok' as const, target, actorRole: actor.role.code } : { kind: decision === 'ok' ? 'not-found' as const : decision };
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
/**
 * Opciones de todas las transacciones de auth. Prisma espera por defecto 2 s para conseguir conexión (`maxWait`) y 5 s
 * de duración (`timeout`); con varios logins en paralelo sobre las mismas filas (`FOR UPDATE`) y un pool de 5 conexiones,
 * la cola pasaba de 2 s y salía P2028 → 503 en vez de 401/429 (verify-auth, CP-SEG-06). Tesorería, personas y los
 * importadores ya usan `maxWait` de 15 s (con `timeout` de 30 s o más); auth se queda con 15 s de `timeout` porque sus
 * transacciones son cortas.
 */
export const AUTH_TX_OPTIONS = { maxWait: 15000, timeout: 15000 } as const;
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
      }, { ...AUTH_TX_OPTIONS, isolationLevel: 'Serializable' });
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
      }, AUTH_TX_OPTIONS);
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
      }, AUTH_TX_OPTIONS);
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
          }, AUTH_TX_OPTIONS);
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
        }, AUTH_TX_OPTIONS);
      } catch (error) { if ((error as { code?: string }).code === 'P2002') return null; throw error; }
    },
    async updateUser(id, patch, actorId) {
      try { return await db.$transaction(async tx => {
        // Serializes privileged account updates and protects the final active superadmin.
        await tx.$queryRaw`SELECT id FROM Role WHERE code = 'SUPERADMIN' FOR UPDATE`;
        await tx.$queryRaw`SELECT id FROM User WHERE id = ${actorId} FOR UPDATE`;
        // B-1b de `seguridad`: el destino también se bloquea antes de la primera lectura común (orden: Role, quien lo
        // pide, destino). Así un reinicio en curso termina antes y acá se ve su mustChangePassword y su auditoría (M-1).
        await tx.$queryRaw`SELECT id FROM User WHERE id = ${id} FOR UPDATE`;
        const actor = await tx.user.findUnique({ where: { id: actorId }, include: includeRole });
        if (!actor?.active || actor.deletedAt || actor.role.code !== 'SUPERADMIN' || actor.mustChangePassword) return null;
        const current = await tx.user.findUnique({ where: { id }, include: includeRole });
        if (!current || current.deletedAt) return null;
        if (id === actorId && (patch.active === false || (patch.role && patch.role !== 'SUPERADMIN'))) return null;
        // F3.8 (`seguridad`, M-1): con una contraseña temporal pendiente, la cuenta no se asciende. Si la reinició
        // Administración, quien la reinició conoce la contraseña: Superadmin tiene que reiniciarla antes.
        // Se mira quién hizo el último reinicio (`byRole` en su auditoría): si fue Superadmin, sí se puede ascender.
        if (current.mustChangePassword && patch.role && patch.role !== 'SELLER' && patch.role !== current.role.code) {
          const lastReset = await tx.auditEvent.findFirst({ where: { action: 'user.password.reset', entity: 'User', entityId: String(id) }, orderBy: { id: 'desc' }, select: { changes: true } });
          const byRole = (lastReset?.changes as { byRole?: unknown } | null | undefined)?.byRole;
          if (lastReset && byRole !== 'SUPERADMIN') return 'TEMPORARY_PASSWORD_PENDING';
        }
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
      }, AUTH_TX_OPTIONS); } catch (error) { if ((error as { code?: string }).code === 'P2002') return null; throw error; }
    },
    async revokeSessionsByAdmin(id, reason, actorId) {
      return db.$transaction(async tx => {
        const locked = await lockAdminTarget(tx, id, actorId, sessionRevokeDecision);
        if (locked.kind !== 'ok') return locked;
        // Sin desactivar: solo se cierran las sesiones (celular perdido, CP-SEG-07). Un SESSION_REVOKED por sesión.
        const revoked = await revokeUserSessions(tx, id, new Date(), 'ADMIN');
        await tx.auditEvent.create({ data: { actorId, action: 'user.sessions.revoked', reason, entity: 'User', entityId: String(id), changes: { revoked } } });
        return { kind: 'ok', revoked };
      }, AUTH_TX_OPTIONS);
    },
    async resetPassword(id, passwordHash, reason, actorId) {
      return db.$transaction(async tx => {
        // Superadmin con cualquier usuario; Administración solo con una Vendedora (D-140). Nunca consigo mismo.
        const locked = await lockAdminTarget(tx, id, actorId, passwordResetDecision);
        if (locked.kind !== 'ok') return locked;
        const user = await tx.user.update({ where: { id }, data: { passwordHash, mustChangePassword: true }, include: includeRole });
        const revoked = await revokeUserSessions(tx, id, new Date(), 'PASSWORD_RESET');
        // Sin la contraseña ni el hash.
        await tx.auditEvent.create({ data: { actorId, action: 'user.password.reset', reason, entity: 'User', entityId: String(id), changes: { mustChangePassword: true, revokedSessions: revoked, byRole: locked.actorRole } } });
        return { kind: 'ok', user };
      }, AUTH_TX_OPTIONS);
    },
    listSellers: () => db.user.findMany({ where: { deletedAt: null, role: { code: 'SELLER' } }, include: includeRole, orderBy: { login: 'asc' } }),
  };
}
