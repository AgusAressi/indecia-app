import type { PrismaClient } from '@prisma/client';
import type { RoleCode } from './policy.js';
export interface AuthUser { id: bigint; login: string; passwordHash: string; active: boolean; deletedAt?: Date | null; mustChangePassword: boolean; role: { code: string }; }
export interface AuthSession { tokenHash: string; csrfToken: string; expiresAt: Date; revokedAt: Date | null; user: AuthUser; }
export interface SessionInput { userId: bigint; tokenHash: string; csrfToken: string; expiresAt: Date; }
export interface AuthStore {
  findUser(login: string): Promise<AuthUser | null>;
  findSession(hash: string): Promise<AuthSession | null>;
  createSession(input: SessionInput, expectedPasswordHash: string): Promise<boolean>;
  revokeSession(hash: string): Promise<void>;
  changePassword(userId: bigint, expectedHash: string, passwordHash: string, session: SessionInput): Promise<boolean>;
  consumeLoginAttempt(keys: string[], now: Date): Promise<boolean>;
  listUsers(): Promise<AuthUser[]>;
  createUser(login: string, role: RoleCode, passwordHash: string, actorId: bigint): Promise<AuthUser | null>;
  deleteUser(id: bigint, reason: string, actorId: bigint): Promise<boolean>;
  updateUser(id: bigint, patch: { active?: boolean; role?: RoleCode; login?: string; reason?: string }, actorId: bigint): Promise<AuthUser | null>;
}
const includeRole = { role: true } as const;
export function prismaAuthStore(db: PrismaClient): AuthStore {
  return {
    findUser: login => db.user.findUnique({ where: { login }, include: includeRole }),
    findSession: tokenHash => db.session.findUnique({ where: { tokenHash }, include: { user: { include: includeRole } } }),
    async createSession(input, expectedPasswordHash) {
      return db.$transaction(async tx => {
        const user = await tx.user.findUnique({ where: { id: input.userId } });
        if (!user?.active || user.deletedAt || user.passwordHash !== expectedPasswordHash) return false;
        await tx.session.create({ data: input });
        await tx.auditEvent.create({ data: { actorId: input.userId, action: 'auth.login', entity: 'User', entityId: String(input.userId) } });
        return true;
      }, { isolationLevel: 'Serializable' });
    },
    async revokeSession(tokenHash) { await db.session.updateMany({ where: { tokenHash, revokedAt: null }, data: { revokedAt: new Date() } }); },
    async changePassword(userId, expectedHash, passwordHash, session) {
      return db.$transaction(async tx => {
        const result = await tx.user.updateMany({ where: { id: userId, active: true, deletedAt: null, passwordHash: expectedHash }, data: { passwordHash, mustChangePassword: false } });
        if (!result.count) return false;
        await tx.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
        await tx.session.create({ data: session });
        await tx.auditEvent.create({ data: { actorId: userId, action: 'auth.password.changed', entity: 'User', entityId: String(userId) } });
        return true;
      });
    },
    async consumeLoginAttempt(keys, now) {
      const cutoff = new Date(now.getTime() - 15 * 60_000);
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
        await tx.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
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
