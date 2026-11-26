import assert from 'node:assert/strict';
import test from 'node:test';
import type { PrismaClient } from '@prisma/client';
import { prismaAuthStore, type AuthUser } from '../src/auth/store.js';

function fixture() {
  const users = new Map<bigint, AuthUser>([
    [1n, { id: 1n, login: 'super', active: true, mustChangePassword: false, passwordHash: 'private', role: { code: 'SUPERADMIN' }, deletedAt: null }],
    [2n, { id: 2n, login: 'seller', active: true, mustChangePassword: false, passwordHash: 'private', role: { code: 'SELLER' }, deletedAt: null }],
  ]);
  const sessions = [{ userId: 2n, revokedAt: null as Date | null }];
  const events: Array<{ action: string; entityId: string; changes: unknown }> = [];
  const accessEvents: Array<{ type: string; userId: bigint; detail: string }> = [];
  let removed = false;
  const tx = {
    $queryRaw: async () => [],
    user: {
      findUnique: async ({ where }: { where: { id: bigint } }) => { const user = users.get(where.id); return user ? { ...user, role: { ...user.role } } : null; },
      count: async () => [...users.values()].filter(user => user.active && !user.deletedAt && user.role.code === 'SUPERADMIN').length,
      update: async ({ where, data }: { where: { id: bigint }; data: Partial<AuthUser> }) => { Object.assign(users.get(where.id)!, data); return users.get(where.id)!; },
      delete: async () => { removed = true; },
    },
    session: { updateMany: async ({ where, data }: { where: { userId: bigint }; data: { revokedAt: Date } }) => { let count = 0; for (const session of sessions) if (session.userId === where.userId && !session.revokedAt) { session.revokedAt = data.revokedAt; count++; } return { count }; } },
    accessEvent: { createMany: async ({ data }: { data: Array<{ type: string; userId: bigint; detail: string }> }) => { accessEvents.push(...data); } },
    auditEvent: { create: async ({ data }: { data: typeof events[number] }) => { events.push(data); } },
  };
  const store = prismaAuthStore({ $transaction: async (work: (tx: unknown) => unknown) => work(tx) } as unknown as PrismaClient);
  return { store, users, sessions, events, accessEvents, wasRemoved: () => removed };
}

test('Prisma user deletion preserves historical identity, revokes sessions and audits before state', async () => {
  const f = fixture();
  assert.equal(await f.store.deleteUser(2n, 'Baja del equipo', 1n), true);
  assert.equal(f.users.get(2n)!.login, 'seller');
  assert.equal(f.users.get(2n)!.active, false);
  assert(f.users.get(2n)!.deletedAt instanceof Date);
  assert(f.sessions[0]!.revokedAt instanceof Date);
  assert.equal(f.wasRemoved(), false);
  assert.deepEqual(f.events, [{ actorId: 1n, action: 'auth.user.deleted', reason: 'Baja del equipo', entity: 'User', entityId: '2', changes: { before: { login: 'seller', active: true, role: 'SELLER' }, reason: 'Baja del equipo' } }]);
  assert.equal(await f.store.deleteUser(2n, 'Borrar de nuevo', 1n), false);
  assert.equal(await f.store.updateUser(2n, { active: true }, 1n), null);
});

test('Prisma user mutations protect self, final superadmin and stale/deleted actors', async () => {
  const f = fixture();
  assert.equal(await f.store.deleteUser(1n, 'No permitido', 1n), false);
  assert.equal(await f.store.updateUser(1n, { active: false }, 1n), null);
  assert.equal(await f.store.updateUser(1n, { role: 'SELLER' }, 1n), null);
  assert.equal(await f.store.deleteUser(1n, 'No permitido', 2n), false);
  f.users.get(2n)!.role.code = 'SUPERADMIN';
  // Only current target is active superadmin: inactive actor may not authorize writes.
  f.users.get(2n)!.active = false;
  assert.equal(await f.store.deleteUser(1n, 'No permitido', 2n), false);
  f.users.get(2n)!.active = true; f.users.get(2n)!.deletedAt = new Date();
  assert.equal(await f.store.deleteUser(1n, 'No permitido', 2n), false);
  assert.equal(f.events.length, 0);
});

test('Prisma user edits audit before/after login and revoke existing sessions', async () => {
  const f = fixture();
  const user = await f.store.updateUser(2n, { login: 'renamed', active: false, reason: 'Suspensión del equipo' }, 1n);
  assert.equal(user!.login, 'renamed'); assert.equal(user!.active, false);
  assert(f.sessions[0]!.revokedAt instanceof Date);
  assert.deepEqual(f.events[0]!.changes, { before: { login: 'seller', active: true, role: 'SELLER' }, after: { login: 'renamed', active: false, role: 'SELLER' }, reason: 'Suspensión del equipo' });
  // F3.8: cada sesión revocada por desactivar deja un SESSION_REVOKED con DEACTIVATED (sin el login ni el motivo).
  assert.deepEqual(f.accessEvents.map(e => [e.type, e.userId, e.detail]), [['SESSION_REVOKED', 2n, 'DEACTIVATED']]);
});
