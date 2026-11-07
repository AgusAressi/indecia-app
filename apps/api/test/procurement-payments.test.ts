import assert from 'node:assert/strict';
import test from 'node:test';
import { DomainError } from '../src/treasury/money.js';
import { validateOutgoingPayment, type OutgoingPaymentInput } from '../src/procurement/payments.js';
const code = (expected: string) => (error: unknown) => error instanceof DomainError && error.code === expected;
const input = (): OutgoingPaymentInput => ({ supplierId: '2', reason: 'Pago de comprobantes verificados', idempotencyKey: 'payment-test-001', components: [{ method: 'TRANSFER', accountId: '10', amount: '100.01' }, { method: 'CASH', accountId: '11', amount: '50.02' }], allocations: [{ payableId: '20', amount: '75.01' }, { payableId: '21', amount: '75.02' }] });
test('outgoing payments keep exact cents with combined accounts and several obligations', () => {
  const validated = validateOutgoingPayment(input());
  assert.equal(validated.total.toFixed(2), '150.03');
  assert.deepEqual(validated.payableIds, [20n, 21n]);
});
test('outgoing payments reject unallocated advances, duplicate debts and unsupported payment methods', () => {
  const advance = input(); advance.allocations[0]!.amount = '70.00';
  assert.throws(() => validateOutgoingPayment(advance), code('PAYMENT_NOT_ALLOCATED'));
  const duplicate = input(); duplicate.allocations[1]!.payableId = '20';
  assert.throws(() => validateOutgoingPayment(duplicate), code('DUPLICATE_ALLOCATION'));
  const card = input(); card.components[0]!.method = 'CREDIT' as never;
  assert.throws(() => validateOutgoingPayment(card), code('INVALID_METHOD'));
});
test('outgoing payments reject floats, zero/negative applications, missing reasons and oversized sums', () => {
  for (const amount of [1.5, '1e2', '0', '-1.00', '1.001']) {
    const invalid = input(); invalid.allocations[0]!.amount = amount as never;
    assert.throws(() => validateOutgoingPayment(invalid), code('INVALID_AMOUNT'));
  }
  const noReason = input(); noReason.reason = '  ';
  assert.throws(() => validateOutgoingPayment(noReason), code('REASON_REQUIRED'));
  const large = input(); large.components.forEach(c => { c.amount = '999999999999.99'; }); large.allocations.forEach(a => { a.amount = '999999999999.99'; });
  assert.throws(() => validateOutgoingPayment(large), code('PAYMENT_TOO_LARGE'));
});

import { Prisma, type PrismaClient } from '@prisma/client';
import { prismaPayments } from '../src/procurement/payments.js';
const d = (value: string) => new Prisma.Decimal(value);
function fixture() {
  const actor = { id: 1n, role: { code: 'ADMIN' as const } };
  const user = { id: 1n, active: true, mustChangePassword: false, role: { code: 'ADMIN' } };
  const accounts = [
    { id: 10n, name: 'Banco', code: 'BANK', kind: 'BANK', active: true, deletedAt: null, currency: 'ARS', createdAt: new Date() },
    { id: 11n, name: 'Caja', code: 'CASH', kind: 'PETTY_CASH', active: true, deletedAt: null, currency: 'ARS', createdAt: new Date() },
  ];
  const shifts = [{ id: 20n, userId: 1n, accountId: 11n, status: 'OPEN', countedCash: null as Prisma.Decimal | null }];
  const debts = [{ id: 30n, supplierId: 2n, amount: d('100'), purchaseDocument: { cancelledAt: null as Date | null, reference: 'DOC-1' }, expense: null, purchaseDocumentId: 40n, expenseId: null }];
  const payments: any[] = [], components: any[] = [], allocations: any[] = [], audits: any[] = [];
  const movements: any[] = [{ accountId: 10n, amount: d('1000') }, { accountId: 11n, amount: d('100') }];
  const requests = new Map<string, any>(); let request = '';
  function hydrated(id: bigint) {
    const payment = payments.find(p => p.id === id);
    return payment ? { ...payment, supplier: { person: { name: 'Proveedor histórico' } }, components: components.filter(c => c.paymentId === id), allocations: allocations.filter(a => a.paymentId === id).map(a => ({ ...a, payable: debts.find(p => p.id === a.payableId) })) } : null;
  }
  const tx = {
    async $queryRaw() { return []; },
    async $executeRaw(_query: TemplateStringsArray, ...args: unknown[]) { const [, action, key, hash] = args; request = String(action) + ':' + String(key); if (!requests.has(request)) requests.set(request, { id: BigInt(requests.size + 1), requestHash: hash, result: null }); return 1; },
    user: { async findUnique() { return user; } },
    operationRequest: { async findUniqueOrThrow() { return requests.get(request); }, async update({ data }: any) { Object.assign(requests.get(request), data); } },
    account: { async findMany({ where }: any) { return accounts.filter(a => where.id.in.includes(a.id)); } },
    accountOpening: { async count() { return 1; } },
    supplier: { async findUnique() { return { personId: 50n }; } },
    shift: { async findUnique({ where }: any) { return shifts.find(s => s.id === where.id) ?? null; }, async findUniqueOrThrow({ where }: any) { return shifts.find(s => s.id === where.id)!; }, async findMany({ where }: any) { return shifts.filter(s => s.accountId === where.accountId && where.status.in.includes(s.status)); } },
    payable: { async findMany({ where }: any) { return debts.filter(p => where.id.in.includes(p.id)).map(p => ({ ...p, allocations: allocations.filter(a => a.payableId === p.id && !payments.find(payment => payment.id === a.paymentId)?.reversedAt) })); } },
    outgoingPayment: {
      async create({ data }: any) { const row = { id: BigInt(payments.length + 1), reversedAt: null, ...data }; payments.push(row); return row; },
      async findUnique({ where }: any) { return hydrated(where.id); },
      async findUniqueOrThrow({ where }: any) { return hydrated(where.id); },
      async update({ where, data }: any) { Object.assign(payments.find(p => p.id === where.id), data); return hydrated(where.id); },
    },
    outflowComponent: { async create({ data }: any) { const row = { id: BigInt(components.length + 1), ...data }; components.push(row); return row; } },
    payableAllocation: { async create({ data }: any) { const row = { id: BigInt(allocations.length + 1), ...data }; allocations.push(row); return row; } },
    accountMovement: {
      async aggregate({ where }: any) { return { _sum: { amount: movements.filter(m => m.accountId === where.accountId).reduce((sum, m) => sum.plus(m.amount), d('0')) } }; },
      async create({ data }: any) { movements.push(data); return data; },
    },
    auditEvent: { async create({ data }: any) { audits.push(data); return data; } },
  };
  const db = { async $transaction(work: any) { return work(tx); } } as PrismaClient;
  return { db, actor, user, accounts, shifts, debts, payments, components, allocations, audits, movements };
}
const bankPayment = (): OutgoingPaymentInput => ({ supplierId: '2', reason: 'Pago de factura verificada', idempotencyKey: 'outgoing-bank-001', components: [{ method: 'TRANSFER', accountId: '10', amount: '100' }], allocations: [{ payableId: '30', amount: '100' }] });
test('outgoing payment posts one debit and allocation, rejects repeated debt and safely replays requests', async () => {
  const f = fixture(), store = prismaPayments(f.db), body = bankPayment();
  const first = await store.createPayment(body, f.actor);
  assert.equal(first.payment.total, '100.00');
  assert.equal(f.movements[2].amount.toString(), '-100');
  assert.equal(f.movements[2].shiftId, null);
  assert.equal(f.payments.length, 1); assert.equal(f.allocations.length, 1);
  assert.deepEqual(await store.createPayment(body, f.actor), first);
  assert.equal(f.movements.length, 3); assert.equal(f.audits.length, 1);
  await assert.rejects(store.createPayment({ ...body, idempotencyKey: 'outgoing-bank-002' }, f.actor), code('OVERPAYMENT'));
  assert.equal(f.payments.length, 1);
});
test('outgoing payment rejects aggregate account overdraft, canceled obligations and different suppliers before posting', async () => {
  const f = fixture(), store = prismaPayments(f.db), body = bankPayment();
  body.components = [{ method: 'TRANSFER', accountId: '10', amount: '600' }, { method: 'TRANSFER', accountId: '10', amount: '600' }];
  body.allocations[0]!.amount = '1200'; f.debts[0]!.amount = d('1200');
  await assert.rejects(store.createPayment(body, f.actor), code('INSUFFICIENT_FUNDS'));
  assert.equal(f.payments.length, 0); assert.equal(f.movements.length, 2);
  f.debts[0]!.purchaseDocument.cancelledAt = new Date();
  await assert.rejects(store.createPayment({ ...bankPayment(), idempotencyKey: 'outgoing-canceled-001' }, f.actor), code('PAYABLE_UNAVAILABLE'));
  f.debts[0]!.purchaseDocument.cancelledAt = null; f.debts[0]!.supplierId = 3n;
  await assert.rejects(store.createPayment({ ...bankPayment(), idempotencyKey: 'outgoing-supplier-001' }, f.actor), code('SUPPLIER_MISMATCH'));
  assert.equal(f.allocations.length, 0);
});
// F1.2 (decisión de Agus): la administración paga desde la caja menor sin turno propio; en cierre se rechaza.
test('pago en efectivo: usa el turno de la caja aunque sea de otra persona, sin turno queda sin turno y en cierre se rechaza', async () => {
  const f = fixture(), store = prismaPayments(f.db), body = bankPayment();
  body.components = [{ method: 'CASH', accountId: '11', amount: '10' }]; body.allocations = [{ payableId: '30', amount: '10' }];
  f.shifts[0]!.userId = 2n; delete body.shiftId;
  await store.createPayment({ ...body, idempotencyKey: 'outgoing-shared-0001' }, f.actor);
  assert.equal(f.movements.at(-1).shiftId, 20n); assert.equal(f.movements.at(-1).authorId, 1n);
  f.shifts[0]!.status = 'CLOSING';
  await assert.rejects(store.createPayment({ ...body, idempotencyKey: 'outgoing-shared-0002' }, f.actor), code('SHIFT_CLOSING'));
  f.shifts[0]!.status = 'CONFIRMED';
  await store.createPayment({ ...body, idempotencyKey: 'outgoing-shared-0003' }, f.actor);
  assert.equal(f.movements.at(-1).shiftId, null);
});
test('outgoing cash reversal credits the current shift and retains original closed period and allocations', async () => {
  const f = fixture(), store = prismaPayments(f.db), body = bankPayment();
  body.components = [{ method: 'CASH', accountId: '11', amount: '100' }]; body.shiftId = '20';
  const first = await store.createPayment(body, f.actor);
  f.shifts[0]!.status = 'CONFIRMED'; f.shifts[0]!.countedCash = d('0');
  const closed = { ...f.shifts[0]! };
  f.shifts.push({ id: 21n, userId: 1n, accountId: 11n, status: 'OPEN', countedCash: null });
  const reversal = { shiftId: '21', reason: 'Corregir pago duplicado', idempotencyKey: 'outgoing-reverse-001' };
  const result = await store.reversePayment(first.payment.id, reversal, f.actor);
  assert(result.payment.reversedAt); assert.equal(f.payments[0].shiftId, 20n);
  assert.deepEqual(f.shifts[0], closed); assert.equal(f.movements[3].amount.toFixed(2), '100.00'); assert.equal(f.movements[3].shiftId, 21n);
  assert.equal(f.allocations.length, 1); assert.equal(f.payments[0].total.toFixed(2), '100.00');
  await store.reversePayment(first.payment.id, reversal, f.actor);
  assert.equal(f.movements.length, 4);
  await assert.rejects(store.reversePayment(first.payment.id, { ...reversal, idempotencyKey: 'outgoing-reverse-002' }, f.actor), code('OUTGOING_ALREADY_REVERSED'));
});
