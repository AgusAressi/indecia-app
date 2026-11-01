import assert from 'node:assert/strict';
import test from 'node:test';
import { Prisma, type PrismaClient } from '@prisma/client';
import { money, DomainError } from '../src/treasury/money.js';
import { openingCutoff, prismaTreasuryStore } from '../src/treasury/store.js';
import { requestDigest, runOperation } from '../src/treasury/operation.js';

const errorCode = (code: string) => (error: unknown) => error instanceof DomainError && error.code === code;
const decimal = (value: string | number) => new Prisma.Decimal(value);

test('treasury amounts stay exact, reject floats/scientific values and enforce signs', () => {
  assert.equal(money('123456789012.34').plus(money('0.01')).toFixed(2), '123456789012.35');
  for (const input of [1.25, '1e2', '1,25', '1.001', ' 1.00 ', 'NaN', '01.00']) assert.throws(() => money(input), errorCode('INVALID_AMOUNT'));
  assert.throws(() => money('0', { positive: true }), errorCode('INVALID_AMOUNT'));
  assert.throws(() => money('-0.01', { nonnegative: true }), errorCode('INVALID_AMOUNT'));
  assert.equal(money('-0.01').toString(), '-0.01');
});

test('opening cutoff validates real calendar dates and cannot make future money spendable', () => {
  const now = new Date('2026-11-01T12:00:00Z');
  assert.equal(openingCutoff('2026-11-01T08:00:00-03:00', now).toISOString(), '2026-11-01T11:00:00.000Z');
  assert.equal(openingCutoff('2024-02-29', now).toISOString(), '2024-02-29T00:00:00.000Z');
  for (const input of ['2026-02-30', '2025-02-29', '2026-13-01', '2026-11-01T24:00:00Z', '2026-11-01T11:00:00', 'yesterday', null]) assert.throws(() => openingCutoff(input, now), errorCode('INVALID_CUTOFF'));
  assert.throws(() => openingCutoff('2026-11-02', now), errorCode('FUTURE_CUTOFF'));
});

/** Stateful SQL boundary fixture. It records mutations; business logic is the real store. */
function databaseFixture(role = 'SELLER') {
  const actor = { id: 1n, role: { code: role } };
  const currentUser = { id: 1n, active: true, mustChangePassword: false, role: { code: role } };
  const account = { id: 10n, code: 'CAJA_MENOR', name: 'Caja menor de prueba', kind: 'PETTY_CASH', currency: 'ARS', active: true, createdAt: new Date() };
  let shift = { id: 20n, createdAt: new Date(), openedAt: new Date(), closedAt: null as Date | null, status: 'OPEN', openingCash: decimal('100'), expectedCash: null as Prisma.Decimal | null, countedCash: null as Prisma.Decimal | null, retainedCash: null as Prisma.Decimal | null, userId: 1n, accountId: 10n };
  const operations = new Map<string, { id: bigint; requestHash: string; result: unknown; completedAt?: Date }>();
  let currentOperation = '';
  const movements: { amount: Prisma.Decimal }[] = [], adjustments: Record<string, unknown>[] = [], openings: Record<string, unknown>[] = [];
  const audits: Record<string, unknown>[] = [];
  const tx = {
    async $queryRaw() { return []; },
    async $executeRaw(_query: TemplateStringsArray, ...args: unknown[]) {
      const [, action, key, hash] = args; currentOperation = `${String(action)}:${String(key)}`;
      if (!operations.has(currentOperation)) operations.set(currentOperation, { id: BigInt(operations.size + 1), requestHash: String(hash), result: null });
      return 1;
    },
    user: { async findUnique() { return currentUser; } },
    operationRequest: {
      async findUniqueOrThrow() { return operations.get(currentOperation)!; },
      async update({ data }: { data: { result: unknown; completedAt: Date } }) { Object.assign(operations.get(currentOperation)!, data); return operations.get(currentOperation); },
    },
    account: { async findMany({ where }: { where: { id: { in: bigint[] } } }) { return [account, { ...account, id: 11n, code: 'CAJA_MAYOR', kind: 'MAIN_CASH' }].filter(row => where.id.in.includes(row.id)); }, async findUniqueOrThrow() { return account; }, async create() { return account; } },
    accountOpening: { async count() { return openings.length; }, async create({ data }: { data: Record<string, unknown> }) { const opening = { id: BigInt(openings.length + 1), ...data }; openings.push(opening); return opening; } },
    accountMovement: {
      async aggregate() { return { _sum: { amount: movements.reduce((sum, row) => sum.plus(row.amount), decimal(0)) } }; },
      async count() { return movements.length; },
      async create({ data }: { data: { amount: Prisma.Decimal } }) { movements.push(data); return data; },
    },
    cashAdjustment: { async create({ data }: { data: Record<string, unknown> }) { const adjustment = { id: BigInt(adjustments.length + 1), ...data }; adjustments.push(adjustment); return adjustment; } },
    shift: { async findUnique() { return shift; }, async findUniqueOrThrow() { return shift; }, async update({ data }: { data: Partial<typeof shift> }) { shift = { ...shift, ...data }; return shift; } },
    auditEvent: { async create({ data }: { data: Record<string, unknown> }) { audits.push(data); return data; } },
  };
  const db = { async $transaction<T>(work: (client: typeof tx) => Promise<T>) { return work(tx); } } as unknown as PrismaClient;
  return { db, actor, currentUser, movements, adjustments, openings, audits, operations, getShift: () => shift };
}

test('seller closes own shift with justified difference, same retained cash, and retry creates no duplicate', async () => {
  const fixture = databaseFixture(); const store = prismaTreasuryStore(fixture.db);
  const input = { countedCash: '90.00', retainedCash: '90.00', reason: 'Diferencia física revisada', idempotencyKey: 'close-fixture-0001' };
  const result = await store.closeShift(20n, input, fixture.actor as never);
  assert.equal(result.shift.status, 'CONFIRMED'); assert.equal(result.shift.expectedCash, '100.00'); assert.equal(result.shift.countedCash, '90.00'); assert.equal(result.shift.difference, '-10.00');
  assert.equal(fixture.adjustments.length, 1); assert.equal(fixture.movements.length, 1); assert.equal(fixture.movements[0]!.amount.toString(), '-10');
  assert.deepEqual(await store.closeShift(20n, input, fixture.actor as never), result);
  assert.equal(fixture.adjustments.length, 1); assert.equal(fixture.movements.length, 1);
  await assert.rejects(store.closeShift(20n, { ...input, countedCash: '80.00', retainedCash: '80.00' }, fixture.actor as never), errorCode('IDEMPOTENCY_CONFLICT'));
  await assert.rejects(store.closeShift(20n, { ...input, idempotencyKey: 'close-fixture-0002' }, fixture.actor as never), errorCode('SHIFT_CLOSED'));
});

test('seller cannot withdraw during closure and a difference always needs a reason', async () => {
  const fixture = databaseFixture(); const store = prismaTreasuryStore(fixture.db);
  await assert.rejects(store.closeShift(20n, { countedCash: '100', retainedCash: '50', transferToAccountId: '11', reason: 'Retiro', idempotencyKey: 'close-withdraw-0001' }, fixture.actor as never), errorCode('MANAGER_REQUIRED'));
  assert.equal(fixture.adjustments.length, 0); assert.equal(fixture.movements.length, 0);
  await assert.rejects(store.closeShift(20n, { countedCash: '90', retainedCash: '90', idempotencyKey: 'close-missing-0001' }, fixture.actor as never), errorCode('REASON_REQUIRED'));
  assert.equal(fixture.getShift().status, 'OPEN'); assert.equal(fixture.movements.length, 0);
});

test('zero opening is explicit and creates no forbidden zero account movement', async () => {
  const fixture = databaseFixture('SUPERADMIN'); const store = prismaTreasuryStore(fixture.db);
  const result = await store.createAccount({ code: 'TEST_CAJA', name: 'Prueba', kind: 'PETTY_CASH', openingBalance: '0', cutoff: '2026-01-01T00:00:00Z', idempotencyKey: 'opening-zero-0001' }, fixture.actor as never);
  assert.equal(result.account.openingConfigured, true); assert.equal(result.account.balance, '0.00');
  assert.equal(fixture.openings.length, 1); assert.equal(fixture.movements.length, 0);
});

test('idempotent cached response still revalidates role, active state and request content', async () => {
  const fixture = databaseFixture('SUPERADMIN'); let executions = 0;
  const run = (payload: unknown) => runOperation(fixture.db, fixture.actor, 'account.create', 'cached-fixture-0001', payload, async () => { executions++; return { accepted: true }; });
  assert.deepEqual(await run({ b: '2', a: '1' }), { accepted: true });
  assert.deepEqual(await run({ a: '1', b: '2' }), { accepted: true }); assert.equal(executions, 1);
  assert.equal(requestDigest({ a: '1', b: '2' }), requestDigest({ b: '2', a: '1' }));
  await assert.rejects(run({ a: 'changed', b: '2' }), errorCode('IDEMPOTENCY_CONFLICT'));
  fixture.currentUser.role.code = 'SELLER'; await assert.rejects(run({ a: '1', b: '2' }), errorCode('OPERATION_PERMISSION_REQUIRED'));
  fixture.currentUser.active = false; await assert.rejects(run({ a: '1', b: '2' }), errorCode('ACCOUNT_NOT_ALLOWED'));
});
