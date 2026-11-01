import type { PrismaClient } from '@prisma/client';
import type { RoleCode } from './policy.js';
export interface AuthUser { id: bigint; login: string; passwordHash: string; active: boolean; mustChangePassword: boolean; role: { code: string }; }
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
  updateUser(id: bigint, patch: { active?: boolean; role?: RoleCode }, actorId: bigint): Promise<AuthUser | null>;
}
const includeRole = { role: true } as const;
export function prismaAuthStore(db: PrismaClient): AuthStore {
  return {
    findUser: login => db.user.findUnique({ where: { login }, include: includeRole }),
    findSession: tokenHash => db.session.findUnique({ where: { tokenHash }, include: { user: { include: includeRole } } }),
    async createSession(input, expectedPasswordHash) {
      return db.$transaction(async tx => {
        const user = await tx.user.findUnique({ where: { id: input.userId } });
        if (!user?.active || user.passwordHash !== expectedPasswordHash) return false;
        await tx.session.create({ data: input });
        await tx.auditEvent.create({ data: { actorId: input.userId, action: 'auth.login', entity: 'User', entityId: String(input.userId) } });
        return true;
      }, { isolationLevel: 'Serializable' });
    },
    async revokeSession(tokenHash) { await db.session.updateMany({ where: { tokenHash, revokedAt: null }, data: { revokedAt: new Date() } }); },
    async changePassword(userId, expectedHash, passwordHash, session) {
      return db.$transaction(async tx => {
        const result = await tx.user.updateMany({ where: { id: userId, active: true, passwordHash: expectedHash }, data: { passwordHash, mustChangePassword: false } });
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
    listUsers: () => db.user.findMany({ include: includeRole, orderBy: { login: 'asc' } }),
    async createUser(login, roleCode, passwordHash, actorId) {
      try {
        return await db.$transaction(async tx => {
          await tx.$queryRaw`SELECT id FROM Role WHERE code = 'SUPERADMIN' FOR UPDATE`;
          await tx.$queryRaw`SELECT id FROM User WHERE id = ${actorId} FOR UPDATE`;
          const actor = await tx.user.findUnique({ where: { id: actorId }, include: includeRole });
          if (!actor?.active || actor.role.code !== 'SUPERADMIN' || actor.mustChangePassword) return null;
          const role = await tx.role.upsert({ where: { code: roleCode }, create: { code: roleCode }, update: {} });
          const user = await tx.user.create({ data: { login, passwordHash, roleId: role.id }, include: includeRole });
          await tx.auditEvent.create({ data: { actorId, action: 'auth.user.created', entity: 'User', entityId: String(user.id), changes: { login, role: roleCode } } });
          return user;
        });
      } catch (error) { if ((error as { code?: string }).code === 'P2002') return null; throw error; }
    },
    async updateUser(id, patch, actorId) {
      return db.$transaction(async tx => {
        // Serializes privileged account updates and protects the final active superadmin.
        await tx.$queryRaw`SELECT id FROM Role WHERE code = 'SUPERADMIN' FOR UPDATE`;
        await tx.$queryRaw`SELECT id FROM User WHERE id = ${actorId} FOR UPDATE`;
        const actor = await tx.user.findUnique({ where: { id: actorId }, include: includeRole });
        if (!actor?.active || actor.role.code !== 'SUPERADMIN' || actor.mustChangePassword) return null;
        const current = await tx.user.findUnique({ where: { id }, include: includeRole });
        if (!current) return null;
        if (id === actorId && (patch.active === false || (patch.role && patch.role !== 'SUPERADMIN'))) return null;
        if (current.active && current.role.code === 'SUPERADMIN' && (patch.active === false || (patch.role && patch.role !== 'SUPERADMIN'))) {
          const count = await tx.user.count({ where: { active: true, role: { code: 'SUPERADMIN' } } });
          if (count <= 1) return null;
        }
        const role = patch.role ? await tx.role.upsert({ where: { code: patch.role }, create: { code: patch.role }, update: {} }) : null;
        const user = await tx.user.update({ where: { id }, data: { ...(patch.active !== undefined ? { active: patch.active } : {}), ...(role ? { roleId: role.id } : {}) }, include: includeRole });
        await tx.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
        await tx.auditEvent.create({ data: { actorId, action: 'auth.user.updated', entity: 'User', entityId: String(id), changes: patch } });
        return user;
      });
    },
  };
}
