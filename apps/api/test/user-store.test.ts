import assert from 'node:assert/strict';
import test from 'node:test';
import { Prisma, type PrismaClient } from '@prisma/client';
import { prismaAuthStore, revokeSessionsOnCashClose, type AuthUser } from '../src/auth/store.js';

function fixture() {
  const users = new Map<bigint, AuthUser>([
    [1n, { id: 1n, login: 'super', active: true, mustChangePassword: false, passwordHash: 'private', role: { code: 'SUPERADMIN' }, deletedAt: null }],
    [2n, { id: 2n, login: 'seller', active: true, mustChangePassword: false, passwordHash: 'private', role: { code: 'SELLER' }, deletedAt: null }],
    [3n, { id: 3n, login: 'admin', active: true, mustChangePassword: false, passwordHash: 'private', role: { code: 'ADMIN' }, deletedAt: null }],
    [4n, { id: 4n, login: 'admin2', active: true, mustChangePassword: false, passwordHash: 'private', role: { code: 'ADMIN' }, deletedAt: null }],
  ]);
  const sessions = [{ userId: 2n, revokedAt: null as Date | null }, { userId: 2n, revokedAt: null as Date | null }];
  const events: Array<{ action: string; entityId: string; changes: unknown }> = [];
  const accessEvents: Array<{ type: string; userId: bigint; detail: string }> = [];
  let removed = false;
  const locks: string[] = [];
  const audits = events as Array<{ action: string; entityId: string; changes: unknown }>;
  const tx = {
    $queryRaw: async (strings: TemplateStringsArray, ...values: unknown[]) => { const q = Prisma.sql(strings, ...(values as Prisma.Sql[])); locks.push(`${q.sql} [${q.values.map(String).join(',')}]`); return []; },
    user: {
      findUnique: async ({ where }: { where: { id: bigint } }) => { const user = users.get(where.id); return user ? { ...user, role: { ...user.role } } : null; },
      count: async () => [...users.values()].filter(user => user.active && !user.deletedAt && user.role.code === 'SUPERADMIN').length,
      update: async ({ where, data }: { where: { id: bigint }; data: Partial<AuthUser> & { roleId?: string } }) => { const { roleId, ...rest } = data; Object.assign(users.get(where.id)!, rest, roleId ? { role: { code: roleId } } : {}); return users.get(where.id)!; },
      delete: async () => { removed = true; },
    },
    role: { upsert: async ({ where }: { where: { code: string } }) => ({ id: where.code }) },
    session: { updateMany: async ({ where, data }: { where: { userId: bigint }; data: { revokedAt: Date } }) => { let count = 0; for (const session of sessions) if (session.userId === where.userId && !session.revokedAt) { session.revokedAt = data.revokedAt; count++; } return { count }; } },
    accessEvent: { createMany: async ({ data }: { data: Array<{ type: string; userId: bigint; detail: string }> }) => { accessEvents.push(...data); } },
    auditEvent: {
      create: async ({ data }: { data: typeof events[number] }) => { events.push(data); },
      findFirst: async ({ where }: { where: { action: string; entityId: string } }) => [...audits].reverse().find(a => a.action === where.action && a.entityId === where.entityId) ?? null,
    },
  };
  const store = prismaAuthStore({ $transaction: async (work: (tx: unknown) => unknown) => work(tx) } as unknown as PrismaClient);
  return { store, users, sessions, events, accessEvents, locks, wasRemoved: () => removed };
}

test('F3.8: el store ya no borra usuarios (no hay deleteUser)', () => {
  assert.equal('deleteUser' in fixture().store, false);
});

test('Prisma user mutations protect self, final superadmin and stale/deleted actors', async () => {
  const f = fixture();
  assert.equal(await f.store.updateUser(1n, { active: false }, 1n), null);
  assert.equal(await f.store.updateUser(1n, { role: 'SELLER' }, 1n), null);
  f.users.get(2n)!.role.code = 'SUPERADMIN';
  // An inactive or deleted actor may not authorize writes.
  f.users.get(2n)!.active = false;
  assert.equal(await f.store.updateUser(1n, { active: false }, 2n), null);
  f.users.get(2n)!.active = true; f.users.get(2n)!.deletedAt = new Date();
  assert.equal(await f.store.updateUser(1n, { active: false }, 2n), null);
  assert.equal(f.events.length, 0);
});

test('Prisma user edits audit before/after login and revoke existing sessions', async () => {
  const f = fixture();
  const user = await f.store.updateUser(2n, { login: 'renamed', active: false, reason: 'Suspensión del equipo' }, 1n);
  assert.equal(user!.login, 'renamed'); assert.equal(user!.active, false);
  assert(f.sessions[0]!.revokedAt instanceof Date);
  assert.deepEqual(f.events[0]!.changes, { before: { login: 'seller', active: true, role: 'SELLER' }, after: { login: 'renamed', active: false, role: 'SELLER' }, reason: 'Suspensión del equipo' });
  // F3.8: cada sesión revocada por desactivar deja un SESSION_REVOKED con DEACTIVATED (sin el login ni el motivo).
  assert.deepEqual(f.accessEvents.map(e => [e.type, e.userId, e.detail]), [['SESSION_REVOKED', 2n, 'DEACTIVATED'], ['SESSION_REVOKED', 2n, 'DEACTIVATED']]);
});

test('F3.8 (decisión 7): el store cierra las sesiones sin desactivar, con un SESSION_REVOKED por sesión y la auditoría con motivo', async () => {
  const f = fixture();
  assert.deepEqual(await f.store.revokeSessionsByAdmin(2n, 'Celular perdido', 1n), { kind: 'ok', revoked: 2 });
  assert.equal(f.users.get(2n)!.active, true);
  assert(f.sessions.every(session => session.revokedAt instanceof Date));
  assert.deepEqual(f.accessEvents.map(e => [e.type, e.userId, e.detail]), [['SESSION_REVOKED', 2n, 'ADMIN'], ['SESSION_REVOKED', 2n, 'ADMIN']]);
  assert.deepEqual(f.events, [{ actorId: 1n, action: 'user.sessions.revoked', reason: 'Celular perdido', entity: 'User', entityId: '2', changes: { revoked: 2 } }]);
  // `seguridad` (M-2): bloquea primero a quien lo pide y después al destino, como runOperation.
  assert.deepEqual(f.locks.slice(0, 2), ['SELECT id FROM User WHERE id = ? FOR UPDATE [1]', 'SELECT id FROM User WHERE id = ? FOR UPDATE [2]']);
  assert.deepEqual(await f.store.revokeSessionsByAdmin(1n, 'Propia', 1n), { kind: 'self' });
  assert.deepEqual(await f.store.revokeSessionsByAdmin(2n, 'Administración no', 3n), { kind: 'forbidden' }, 'solo Superadmin');
  f.users.get(2n)!.deletedAt = new Date();
  assert.deepEqual(await f.store.revokeSessionsByAdmin(2n, 'Baja', 1n), { kind: 'not-found' });
});

test('F3.8 (decisión 8, D-140): el store reinicia la contraseña con cambio obligatorio, revoca y audita sin la contraseña', async () => {
  const f = fixture();
  const result = await f.store.resetPassword(2n, 'nuevo-hash-ficticio', 'Se olvidó la clave', 3n);
  assert.equal(result.kind, 'ok');
  assert.equal(f.users.get(2n)!.passwordHash, 'nuevo-hash-ficticio'); assert.equal(f.users.get(2n)!.mustChangePassword, true);
  assert.deepEqual(f.accessEvents.map(e => e.detail), ['PASSWORD_RESET', 'PASSWORD_RESET']);
  assert.deepEqual(f.events, [{ actorId: 3n, action: 'user.password.reset', reason: 'Se olvidó la clave', entity: 'User', entityId: '2', changes: { mustChangePassword: true, revokedSessions: 2, byRole: 'ADMIN' } }]);
  assert.equal(JSON.stringify(f.events, (_k, v) => typeof v === 'bigint' ? String(v) : v).includes('nuevo-hash-ficticio'), false);
  // Administración: ni otro Administrador, ni un Superadmin, ni consigo misma. Superadmin: con cualquiera menos sí mismo.
  assert.deepEqual(await f.store.resetPassword(4n, 'h', 'Motivo', 3n), { kind: 'target-not-seller' });
  assert.deepEqual(await f.store.resetPassword(1n, 'h', 'Motivo', 3n), { kind: 'target-not-seller' });
  assert.deepEqual(await f.store.resetPassword(3n, 'h', 'Motivo', 3n), { kind: 'self' });
  // `revisor` (M4): para Administración, un id inexistente responde igual que "no es vendedora".
  assert.deepEqual(await f.store.resetPassword(99n, 'h', 'Motivo', 3n), { kind: 'target-not-seller' });
  assert.deepEqual(await f.store.resetPassword(99n, 'h', 'Motivo', 1n), { kind: 'not-found' });
  assert.deepEqual(await f.store.resetPassword(1n, 'h', 'Motivo', 1n), { kind: 'self' });
  assert.equal((await f.store.resetPassword(4n, 'h', 'Motivo', 1n)).kind, 'ok');
  // La regla usa el rol vigente en la base: un Administrador que pasó a Vendedor ya no puede.
  f.users.get(3n)!.role.code = 'SELLER';
  assert.deepEqual(await f.store.resetPassword(2n, 'h', 'Motivo', 3n), { kind: 'forbidden' });
  // Una cuenta con cambio de contraseña pendiente tampoco.
  f.users.get(4n)!.mustChangePassword = true; f.users.get(4n)!.role.code = 'ADMIN';
  assert.deepEqual(await f.store.resetPassword(2n, 'h', 'Motivo', 4n), { kind: 'forbidden' });
});

test('M-1 de `seguridad`: no se asciende una cuenta con la contraseña temporal que puso Administración; con la de Superadmin, sí', async () => {
  const f = fixture();
  assert.equal((await f.store.resetPassword(2n, 'h-admin', 'Se olvidó la clave', 3n)).kind, 'ok');
  assert.equal(await f.store.updateUser(2n, { role: 'ADMIN', reason: 'Ascenso' }, 1n), 'TEMPORARY_PASSWORD_PENDING');
  assert.equal(f.users.get(2n)!.role.code, 'SELLER');
  // Desactivar o renombrar sí se puede; y volver a Vendedor tampoco es un ascenso.
  assert.notEqual(await f.store.updateUser(2n, { active: false, reason: 'Pausa' }, 1n), 'TEMPORARY_PASSWORD_PENDING');
  assert.equal((await f.store.resetPassword(2n, 'h-super', 'Reinicio de Superadmin', 1n)).kind, 'ok');
  const promoted = await f.store.updateUser(2n, { role: 'ADMIN', reason: 'Ascenso' }, 1n);
  assert.equal(typeof promoted === 'object' && promoted?.role.code, 'ADMIN');
});

// `revisor` (M2): el cierre de caja bloquea los User antes que las Session, y la segunda pasada no toca sesiones
// creadas después de la primera.
test('revokeSessionsOnCashClose: User (FOR SHARE) antes que Session (FOR UPDATE); createdUpTo deja sin revocar la sesión nueva', async () => {
  const at = (iso: string) => new Date(iso);
  const sessions = [
    { id: 10n, userId: 2n, revokedAt: null as Date | null, expiresAt: at('2026-11-27T23:00:00Z'), createdAt: at('2026-11-27T10:00:00Z') },
    { id: 11n, userId: 2n, revokedAt: null as Date | null, expiresAt: at('2026-11-27T23:00:00Z'), createdAt: at('2026-11-27T12:00:01Z') },
    { id: 12n, userId: 3n, revokedAt: null as Date | null, expiresAt: at('2026-11-27T23:00:00Z'), createdAt: at('2026-11-27T09:00:00Z') },
  ];
  const order: string[] = [], events: unknown[] = [];
  const tx = {
    async $queryRaw(strings: TemplateStringsArray, ...values: unknown[]) {
      const q = Prisma.sql(strings, ...(values as Prisma.Sql[]));
      if (q.sql.includes('JOIN Role')) { order.push('sellers'); return [{ id: 2n }]; }
      if (q.sql.startsWith('SELECT id FROM User')) { order.push('lock User ' + q.values.map(String).join(',')); return []; }
      order.push('lock Session');
      const ids = q.values.filter(v => typeof v === 'bigint') as bigint[];
      const [now, upTo] = q.values.filter(v => v instanceof Date) as Date[];
      return sessions.filter(row => ids.includes(row.userId) && !row.revokedAt && row.expiresAt > now! && (!upTo || row.createdAt <= upTo)).map(row => ({ id: row.id, userId: row.userId }));
    },
    session: { async updateMany({ where, data }: { where: { id: { in: bigint[] } }; data: { revokedAt: Date } }) { let count = 0; for (const row of sessions) if (where.id.in.includes(row.id) && !row.revokedAt) { row.revokedAt = data.revokedAt; count++; } return { count }; } },
    accessEvent: { async createMany({ data }: { data: unknown[] }) { events.push(...data); } },
  } as unknown as Prisma.TransactionClient;
  const firstAt = at('2026-11-27T12:00:00Z');
  // Primera pasada con la sesión 11 todavía "no creada" (se simula que aparece después): la filtra createdUpTo en la segunda.
  sessions[1]!.revokedAt = at('2000-01-01T00:00:00Z');
  const first = await revokeSessionsOnCashClose(tx, [3n], firstAt);
  assert.deepEqual(order, ['sellers', 'lock User 2,3', 'lock Session'], 'User antes que Session, ordenados por id');
  assert.deepEqual(first.revoked.map(r => r.userId), [2n, 3n]); assert.deepEqual(first.lockedUserIds, [2n, 3n]);
  sessions[1]!.revokedAt = null; order.length = 0;
  // Segunda pasada: solo los usuarios de la primera (el 4 no se bloquea) y solo sesiones creadas hasta la primera pasada.
  const second = await revokeSessionsOnCashClose(tx, [2n, 3n, 4n], firstAt, { createdUpTo: firstAt, lockedUserIds: first.lockedUserIds });
  assert.deepEqual(order, ['lock User 2,3', 'lock Session'], 'sin consultar vendedoras de nuevo y sin bloquear al 4');
  assert.deepEqual(second.revoked, []);
  assert.equal(sessions[1]!.revokedAt, null, 'la sesión creada después de la primera pasada queda sin revocar');
});

// verify-auth (CP-SEG-06): con 20 logins en paralelo, el `maxWait` de 2 s que Prisma pone por defecto daba P2028 → 503.
// Todas las transacciones de auth esperan 15 s, como el resto de la app, y conservan su nivel de aislamiento.
test('todas las transacciones de auth pasan maxWait y timeout de 15 s (y createSession sigue Serializable)', async () => {
  const seen: Array<{ method: string; options: { maxWait?: number; timeout?: number; isolationLevel?: string } | undefined }> = [];
  let current = '';
  const db = {
    loginThrottle: { deleteMany: async () => ({ count: 0 }) },
    $transaction: async (_work: unknown, options?: { maxWait?: number; timeout?: number; isolationLevel?: string }) => { seen.push({ method: current, options }); return null; },
  } as unknown as PrismaClient;
  const store = prismaAuthStore(db);
  const now = new Date('2026-12-02T12:00:00Z');
  const session = { userId: 2n, tokenHash: 'a'.repeat(64), csrfToken: 'b'.repeat(64), createdAt: now, lastSeenAt: now, expiresAt: now };
  // Cada `$transaction` nueva de `prismaAuthStore` se suma acá, para que el test la cubra.
  const calls: Array<[string, () => Promise<unknown>]> = [
    ['createSession', () => store.createSession(session, 'hash')],
    ['changePassword', () => store.changePassword(2n, 'hash', 'nuevo', session)],
    ['consumeLoginAttempt', () => store.consumeLoginAttempt(['k1', 'k2'], now)],
    ['reserveLoginAttempt', () => store.reserveLoginAttempt([{ scope: 'IP', keyHash: 'k1', limit: 30 }], now)],
    ['createUser', () => store.createUser('nueva', 'SELLER', 'hash', 1n)],
    ['updateUser', () => store.updateUser(2n, { active: false }, 1n)],
    ['revokeSessionsByAdmin', () => store.revokeSessionsByAdmin(2n, 'Celular perdido', 1n)],
    ['resetPassword', () => store.resetPassword(2n, 'hash', 'Se olvidó la clave', 3n)],
  ];
  for (const [method, run] of calls) { current = method; await run(); }
  assert.deepEqual(seen.map(s => s.method), calls.map(([method]) => method), 'una transacción por método');
  for (const { method, options } of seen) {
    // Cota superior: una transacción de auth trabada no debe retener conexión y bloqueos más de 30 s.
    assert.ok((options?.maxWait ?? 0) >= 15000 && (options?.maxWait ?? 0) <= 30000, `${method}: maxWait`);
    assert.ok((options?.timeout ?? 0) >= 15000 && (options?.timeout ?? 0) <= 30000, `${method}: timeout`);
    assert.equal(options?.isolationLevel, method === 'createSession' ? 'Serializable' : undefined, `${method}: isolationLevel`);
  }
});
