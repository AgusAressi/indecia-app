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
  const account = { deletedAt: null as Date | null, id: 10n, code: 'CAJA_MENOR', name: 'Caja menor de prueba', kind: 'PETTY_CASH', currency: 'ARS', active: true, createdAt: new Date() };
  let shift = { id: 20n, createdAt: new Date(), openedAt: new Date(), closedAt: null as Date | null, status: 'OPEN', openingCash: decimal('100'), expectedCash: null as Prisma.Decimal | null, countedCash: null as Prisma.Decimal | null, retainedCash: null as Prisma.Decimal | null, userId: 1n, accountId: 10n, expectedOpeningCash: null as Prisma.Decimal | null, openingDifferenceReason: null as string | null, closingStartedAt: null as Date | null, closingStartedById: null as bigint | null, closedById: null as bigint | null };
  const operations = new Map<string, { id: bigint; requestHash: string; result: unknown; completedAt?: Date }>();
  let currentOperation = '';
  const references = { shift_account: 0, paymentComponent_account: 0, processorOpening_account: 0, settlement_account: 0, transfer_from: 0, transfer_to: 0, cashAdjustment_account: 0 };
  let openShifts = 0; let livePayments = 0; let liveOutflows = 0;
  const movements: { amount: Prisma.Decimal; openingId?: bigint | null }[] = [], adjustments: Record<string, unknown>[] = [], openings: Record<string, unknown>[] = [];
  const audits: Record<string, unknown>[] = [];
  const tx = {
    async $queryRaw() { return []; },
    async $executeRaw(_query: TemplateStringsArray, ...args: unknown[]) {
      const [, action, key, hash] = args; currentOperation = `${String(action)}:${String(key)}`;
      if (!operations.has(currentOperation)) operations.set(currentOperation, { id: BigInt(operations.size + 1), requestHash: String(hash), result: null });
      return 1;
    },
    user: { async findUnique() { return currentUser; }, async findMany() { return [{ id: 1n, login: 'vendedora', person: { name: 'Vendedora ficticia' } }, { id: 2n, login: 'duena', person: { name: 'Dueña ficticia' } }]; } },
    operationRequest: {
      async findUniqueOrThrow() { return operations.get(currentOperation)!; },
      async update({ data }: { data: { result: unknown; completedAt: Date } }) { Object.assign(operations.get(currentOperation)!, data); return operations.get(currentOperation); },
    },
    account: { async findMany({ where }: { where: { id: { in: bigint[] } } }) { return [account, { ...account, id: 11n, code: 'CAJA_MAYOR', kind: 'MAIN_CASH' }].filter(row => where.id.in.includes(row.id)); }, async findUnique() { return account; }, async findUniqueOrThrow() { return { ...account, _count: references }; }, async create() { return account; }, async update({ data }: { data: Partial<typeof account> }) { Object.assign(account, data); return account; } },
    paymentComponent: { async count() { return livePayments; } },
    outflowComponent: { async count() { return liveOutflows; } },
    accountOpening: { async findFirst() { return openings[0] ?? null; }, async count() { return openings.length; }, async create({ data }: { data: Record<string, unknown> }) { const opening = { id: BigInt(openings.length + 1), ...data }; openings.push(opening); return opening; } },
    accountMovement: {
      async aggregate() { return { _sum: { amount: movements.reduce((sum, row) => sum.plus(row.amount), decimal(0)) } }; },
      async count({ where }: { where: { openingId?: null } }) { return where.openingId === null ? movements.filter(row => row.openingId == null).length : movements.length; },
      async create({ data }: { data: { amount: Prisma.Decimal; shiftId?: bigint | null } }) { movements.push(data); return data; },
    },
    cashAdjustment: { async create({ data }: { data: Record<string, unknown> }) { const adjustment = { id: BigInt(adjustments.length + 1), ...data }; adjustments.push(adjustment); return adjustment; } },
    shift: { async count() { return openShifts; }, async findFirst() { return null; }, async findMany() { return shift.status === 'CONFIRMED' ? [] : [shift]; }, async findUnique() { return shift; }, async findUniqueOrThrow() { return shift; }, async create({ data }: { data: Partial<typeof shift> }) { shift = { ...shift, id: 21n, status: 'OPEN', closedAt: null, expectedCash: null, countedCash: null, retainedCash: null, closingStartedAt: null, closingStartedById: null, closedById: null, ...data }; return shift; }, async update({ data }: { data: Partial<typeof shift> }) { shift = { ...shift, ...data }; return shift; } },
    auditEvent: { async create({ data }: { data: Record<string, unknown> }) { audits.push(data); return data; }, async findFirst({ where }: { where: Record<string, unknown> }) { return [...audits].reverse().find(row => row.action === where.action && row.entityId === where.entityId && row.actorId === where.actorId) ?? null; } },
  };
  const db = { async $transaction<T>(work: (client: typeof tx) => Promise<T>) { return work(tx); } } as unknown as PrismaClient;
  return { db, actor, currentUser, movements, adjustments, openings, audits, operations, getShift: () => shift, setShift: (data: Partial<typeof shift>) => { shift = { ...shift, ...data }; }, account, references, setOpenShifts: (count: number) => { openShifts = count; }, setLivePayments: (count: number) => { livePayments = count; }, setLiveOutflows: (count: number) => { liveOutflows = count; } };
}

test('seller closes own shift with justified difference, same retained cash, and retry creates no duplicate', async () => {
  const fixture = databaseFixture(); const store = prismaTreasuryStore(fixture.db);
  const input = { countedCash: '90.00', retainedCash: '90.00', reason: 'Diferencia física revisada', idempotencyKey: 'close-fixture-0001' };
  // F1.2: confirmar exige el paso previo "en cierre" (M-14).
  await assert.rejects(store.closeShift(20n, { ...input, idempotencyKey: 'close-fixture-early' }, fixture.actor as never), errorCode('SHIFT_NOT_CLOSING'));
  const closing = await store.startClosing(20n, { idempotencyKey: 'closing-fixture-0001' }, fixture.actor as never);
  assert.equal(closing.shift.status, 'CLOSING'); assert.equal(closing.shift.closingStartedBy?.name, 'Vendedora ficticia');
  const result = await store.closeShift(20n, input, fixture.actor as never);
  assert.equal(result.shift.closedBy?.id, '1');
  assert.equal(result.shift.status, 'CONFIRMED'); assert.equal(result.shift.expectedCash, '100.00'); assert.equal(result.shift.countedCash, '90.00'); assert.equal(result.shift.difference, '-10.00');
  assert.equal(fixture.adjustments.length, 1); assert.equal(fixture.movements.length, 1); assert.equal(fixture.movements[0]!.amount.toString(), '-10');
  assert.deepEqual(await store.closeShift(20n, input, fixture.actor as never), result);
  assert.equal(fixture.adjustments.length, 1); assert.equal(fixture.movements.length, 1);
  await assert.rejects(store.closeShift(20n, { ...input, countedCash: '80.00', retainedCash: '80.00' }, fixture.actor as never), errorCode('IDEMPOTENCY_CONFLICT'));
  await assert.rejects(store.closeShift(20n, { ...input, idempotencyKey: 'close-fixture-0002' }, fixture.actor as never), errorCode('SHIFT_CLOSED'));
});

test('seller cannot withdraw during closure and a difference always needs a reason', async () => {
  const fixture = databaseFixture(); const store = prismaTreasuryStore(fixture.db);
  await store.startClosing(20n, { idempotencyKey: 'closing-withdraw-0001' }, fixture.actor as never);
  await assert.rejects(store.closeShift(20n, { countedCash: '100', retainedCash: '50', transferToAccountId: '11', reason: 'Retiro', idempotencyKey: 'close-withdraw-0001' }, fixture.actor as never), errorCode('MANAGER_REQUIRED'));
  assert.equal(fixture.adjustments.length, 0); assert.equal(fixture.movements.length, 0);
  await assert.rejects(store.closeShift(20n, { countedCash: '90', retainedCash: '90', idempotencyKey: 'close-missing-0001' }, fixture.actor as never), errorCode('REASON_REQUIRED'));
  assert.equal(fixture.getShift().status, 'CLOSING'); assert.equal(fixture.movements.length, 0);
});

// F1.2 · RF-CAJ-05: quien abre (incluida la vendedora) siempre puede abrir registrando la diferencia con motivo.
test('CA-CAJ-05: la vendedora abre con diferencia y motivo; sin motivo se rechaza; la política de cierre no la bloquea', async () => {
  const fixture = databaseFixture(); const store = prismaTreasuryStore(fixture.db, { allowSellerDifferences: false });
  fixture.setShift({ status: 'CONFIRMED' }); fixture.openings.push({ id: 1n }); fixture.movements.push({ amount: decimal('10000') });
  // D-27 · Conteo a ciegas: sin declarar lo contado no se abre; al declararlo se ve el esperado y queda auditado.
  // Sin conteo declarado la respuesta no depende del esperado enviado: no sirve como oráculo del saldo.
  await assert.rejects(store.openShift({ accountId: '10', openingCash: '9900', expectedOpeningCash: '10000', openingDifferenceReason: 'Sin declarar', idempotencyKey: 'open-diff-0000' }, fixture.actor as never), errorCode('OPENING_COUNT_NOT_DECLARED'));
  await assert.rejects(store.openShift({ accountId: '10', openingCash: '9900', expectedOpeningCash: '1234', openingDifferenceReason: 'Sin declarar', idempotencyKey: 'open-diff-0004' }, fixture.actor as never), errorCode('OPENING_COUNT_NOT_DECLARED'));
  const first = await store.declareOpeningCount({ accountId: '10', openingCash: '9800', idempotencyKey: 'count-0001' }, fixture.actor as never);
  assert.deepEqual(first, { expectedOpeningCash: '10000.00', openingCash: '9800.00', difference: '-200.00' });
  const recount = await store.declareOpeningCount({ accountId: '10', openingCash: '9900', idempotencyKey: 'count-0002' }, fixture.actor as never);
  assert.equal(recount.difference, '-100.00');
  assert.deepEqual(fixture.audits.filter(row => row.action === 'cash.shift.opening_count_declared').map(row => (row.changes as { openingCash: string }).openingCash), ['9800.00', '9900.00']);
  // Se abre con el último conteo declarado, no con uno anterior.
  await assert.rejects(store.openShift({ accountId: '10', openingCash: '9800', expectedOpeningCash: '10000', openingDifferenceReason: 'Primer conteo', idempotencyKey: 'open-diff-0005' }, fixture.actor as never), errorCode('OPENING_COUNT_NOT_DECLARED'));
  await assert.rejects(store.openShift({ accountId: '10', openingCash: '9900', expectedOpeningCash: '9000', openingDifferenceReason: 'Esperado viejo', idempotencyKey: 'open-diff-0006' }, fixture.actor as never), errorCode('OPENING_EXPECTED_CHANGED'));
  await assert.rejects(store.openShift({ accountId: '10', openingCash: '9900', expectedOpeningCash: '10000', idempotencyKey: 'open-diff-0001' }, fixture.actor as never), errorCode('REASON_REQUIRED'));
  const opened = await store.openShift({ accountId: '10', openingCash: '9900', expectedOpeningCash: '10000', openingDifferenceReason: 'Faltan $100 del fondo', idempotencyKey: 'open-diff-0002' }, fixture.actor as never);
  assert.equal(opened.shift.status, 'OPEN'); assert.equal(opened.shift.expectedOpeningCash, '10000.00'); assert.equal(opened.shift.openingCash, '9900.00'); assert.equal(opened.shift.openingDifference, '-100.00');
  assert.equal(fixture.adjustments.length, 1); assert.equal(String(fixture.adjustments[0]!.amount), '-100');
  const movement = fixture.movements.at(-1)! as { amount: Prisma.Decimal; shiftId?: bigint | null; authorId?: bigint };
  assert.equal(movement.amount.toString(), '-100'); assert.equal(movement.shiftId, null); assert.equal(movement.authorId, 1n);
  // Ya hay un turno en la caja: nadie abre otro.
  await assert.rejects(store.openShift({ accountId: '10', openingCash: '9900', expectedOpeningCash: '10000', idempotencyKey: 'open-diff-0003' }, fixture.actor as never), errorCode('SHIFT_ALREADY_OPEN'));
  await assert.rejects(store.declareOpeningCount({ accountId: '10', openingCash: '9900', idempotencyKey: 'count-0003' }, fixture.actor as never), errorCode('SHIFT_ALREADY_OPEN'));
});

test('M-14: cancelar o confirmar el cierre solo lo hace quien lo empezó o administración', async () => {
  const seller = databaseFixture(); const store = prismaTreasuryStore(seller.db);
  seller.setShift({ status: 'CLOSING', closingStartedAt: new Date(), closingStartedById: 2n });
  await assert.rejects(store.cancelClosing(20n, { idempotencyKey: 'cancel-other-0001' }, seller.actor as never), errorCode('CLOSING_NOT_OWNED'));
  await assert.rejects(store.closeShift(20n, { countedCash: '100', retainedCash: '100', idempotencyKey: 'close-other-0001' }, seller.actor as never), errorCode('CLOSING_NOT_OWNED'));
  const admin = databaseFixture('ADMIN'); const adminStore = prismaTreasuryStore(admin.db);
  admin.setShift({ status: 'CLOSING', closingStartedAt: new Date(), closingStartedById: 2n });
  const cancelled = await adminStore.cancelClosing(20n, { idempotencyKey: 'cancel-admin-0001' }, admin.actor as never);
  assert.equal(cancelled.shift.status, 'OPEN'); assert.equal(cancelled.shift.closingStartedBy, null);
  await assert.rejects(adminStore.cancelClosing(20n, { idempotencyKey: 'cancel-admin-0002' }, admin.actor as never), errorCode('SHIFT_NOT_CLOSING'));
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


test('superadmin reclassifies BICA to BANK preserving its nonzero opening and ledger exactly once', async () => {
  const fixture = databaseFixture('SUPERADMIN'); const store = prismaTreasuryStore(fixture.db);
  Object.assign(fixture.account, { code: 'BICA', name: 'BICA', kind: 'PROCESSOR_PENDING' });
  fixture.openings.push({ id: 51n, accountId: 10n, amount: decimal('1250.25'), cutoff: new Date('2026-01-01') });
  fixture.movements.push({ amount: decimal('1250.25'), openingId: 51n });
  const input = { kind: 'BANK' as const, reason: 'BICA es una cuenta bancaria', idempotencyKey: 'bica-kind-fix-0001' };
  const originalOpening = fixture.openings[0]; const originalMovement = fixture.movements[0];
  const result = await store.updateAccount(10n, input, fixture.actor as never);
  assert.equal(result.account.kind, 'BANK'); assert.equal(result.account.balance, '1250.25');
  assert.equal(fixture.openings.length, 1); assert.equal(fixture.openings[0], originalOpening);
  assert.equal(fixture.movements.length, 1); assert.equal(fixture.movements[0], originalMovement);
  await store.updateAccount(10n, input, fixture.actor as never);
  assert.equal(fixture.audits.length, 1); assert.equal(fixture.audits[0]!.reason, input.reason);
});

test('operational references freeze account kind; admin and seller cannot edit configuration', async () => {
  const fixture = databaseFixture('SUPERADMIN'); const store = prismaTreasuryStore(fixture.db);
  const input = { kind: 'BANK' as const, reason: 'Reclasificación controlada', idempotencyKey: 'kind-reference-0001' };
  fixture.references.paymentComponent_account = 1;
  await assert.rejects(store.updateAccount(10n, input, fixture.actor as never), errorCode('ACCOUNT_KIND_HAS_OPERATIONS'));
  assert.equal(fixture.account.kind, 'PETTY_CASH'); assert.equal(fixture.audits.length, 0);
  fixture.references.paymentComponent_account = 0; fixture.movements.push({ amount: decimal('1') });
  await assert.rejects(store.updateAccount(10n, { ...input, idempotencyKey: 'kind-reference-0002' }, fixture.actor as never), errorCode('ACCOUNT_KIND_HAS_OPERATIONS'));
  for (const role of ['ADMIN', 'SELLER']) {
    const other = databaseFixture(role);
    await assert.rejects(prismaTreasuryStore(other.db).updateAccount(10n, input, other.actor as never), errorCode('CONFIGURATION_PERMISSION_REQUIRED'));
  }
});

test('account disable/reactivate and logical delete preserve history and guard open shifts', async () => {
  const fixture = databaseFixture('SUPERADMIN'); const store = prismaTreasuryStore(fixture.db);
  const mutate = (active: boolean, key: string) => store.updateAccount(10n, { active, reason: 'Estado revisado por administración', idempotencyKey: key }, fixture.actor as never);
  fixture.setOpenShifts(1);
  await assert.rejects(mutate(false, 'account-off-0001'), errorCode('ACCOUNT_HAS_OPEN_SHIFT'));
  await assert.rejects(store.deleteAccount(10n, { reason: 'Cuenta obsoleta', idempotencyKey: 'account-delete-0001' }, fixture.actor as never), errorCode('ACCOUNT_HAS_OPEN_SHIFT'));
  fixture.setOpenShifts(0); await mutate(false, 'account-off-0002'); assert.equal(fixture.account.active, false);
  await mutate(true, 'account-on-0001'); assert.equal(fixture.account.active, true);
  fixture.openings.push({ amount: decimal('100') }); fixture.movements.push({ amount: decimal('100'), openingId: 51n });
  const input = { reason: 'Cuenta obsoleta', idempotencyKey: 'account-delete-0002' };
  await store.deleteAccount(10n, input, fixture.actor as never);
  assert.equal(fixture.account.active, false); assert(fixture.account.deletedAt instanceof Date);
  assert.equal(fixture.openings.length, 1); assert.equal(fixture.movements.length, 1);
  await store.deleteAccount(10n, input, fixture.actor as never); assert.equal(fixture.audits.length, 3);
  await assert.rejects(mutate(true, 'account-on-0002'), errorCode('ACCOUNT_NOT_FOUND'));
});


test('negative bank opening cannot be reclassified into physical cash and reason is mandatory', async () => {
  const fixture = databaseFixture('SUPERADMIN'); const store = prismaTreasuryStore(fixture.db);
  fixture.account.kind = 'BANK'; fixture.openings.push({ amount: decimal('-25') });
  await assert.rejects(store.updateAccount(10n, { kind: 'PETTY_CASH', reason: 'Cambio solicitado', idempotencyKey: 'negative-kind-0001' }, fixture.actor as never), errorCode('NEGATIVE_CASH_OPENING'));
  await assert.rejects(store.updateAccount(10n, { name: 'Cuenta nueva', reason: '  ', idempotencyKey: 'no-reason-0001' }, fixture.actor as never), errorCode('REASON_REQUIRED'));
  assert.equal(fixture.account.kind, 'BANK'); assert.equal(fixture.audits.length, 0);
});


test('account with unreversed receipts can be disabled and reactivated but not deleted', async () => {
  const fixture = databaseFixture('SUPERADMIN'); const store = prismaTreasuryStore(fixture.db);
  fixture.setLivePayments(1);
  await assert.rejects(store.deleteAccount(10n, { reason: 'Retirar cuenta del listado', idempotencyKey: 'live-delete-0001' }, fixture.actor as never), errorCode('ACCOUNT_HAS_LIVE_PAYMENTS'));
  assert.equal(fixture.account.deletedAt, null); assert.equal(fixture.audits.length, 0);
  await store.updateAccount(10n, { active: false, reason: 'Suspender temporalmente', idempotencyKey: 'live-disable-0001' }, fixture.actor as never);
  assert.equal(fixture.account.active, false);
  await store.updateAccount(10n, { active: true, reason: 'Habilitar para corrección', idempotencyKey: 'live-enable-0001' }, fixture.actor as never);
  fixture.setLivePayments(0);
  await store.deleteAccount(10n, { reason: 'Todos los cobros ya están revertidos', idempotencyKey: 'live-delete-0002' }, fixture.actor as never);
  assert(fixture.account.deletedAt instanceof Date);
});

test('outgoing payment history blocks deleting the account until reversed', async () => {
 const f=databaseFixture('SUPERADMIN');const store=prismaTreasuryStore(f.db);
 f.setLiveOutflows(1);
 await assert.rejects(store.deleteAccount(10n,{reason:'Pago de proveedor vigente',idempotencyKey:'outflow-delete-0001'},f.actor as never),errorCode('ACCOUNT_HAS_LIVE_PAYMENTS'));
 assert.equal(f.account.deletedAt,null);
 f.setLiveOutflows(0);
 await store.deleteAccount(10n,{reason:'Pago previamente revertido',idempotencyKey:'outflow-delete-0002'},f.actor as never);
 assert(f.account.deletedAt);
});
