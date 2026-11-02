import assert from 'node:assert/strict';
import test from 'node:test';
import { Prisma, type PrismaClient } from '@prisma/client';
import { prismaDocuments } from '../src/procurement/documents.js';
import { prismaExpenses } from '../src/procurement/expenses.js';
import { DomainError } from '../src/treasury/money.js';
const actor = { id: 1n, role: { code: 'ADMIN' as const } };
const code = (expected: string) => (error: unknown) => error instanceof DomainError && error.code === expected;
const input = { reason: 'Corrección sintética revisada', idempotencyKey: 'procurement-test-0001' };
function fixture() {
 const audit: unknown[] = [], requests = new Map<string, any>();
 const purchase = { id: 3n, supplierId: 2n, reference: 'TEST-001', supplierNameSnapshot: 'Synthetic supplier', issuedOn: new Date('2026-11-01'), dueOn: new Date('2026-11-03'), total: new Prisma.Decimal('125.25'), cancelledAt: null as Date | null, payable: { id: 5n, amount: new Prisma.Decimal('125.25'), dueOn: new Date('2026-11-03'), supplierId: 2n, purchaseDocumentId: 3n, expenseId: null, allocations: [], purchaseDocument: null, expense: null, supplier: null }, _count: { receipts: 0 } };
 const expense = { id: 4n, supplierId: null, categoryId: 10n, reference: 'EXP-001', description: 'Synthetic expense', incurredOn: new Date('2026-11-01'), dueOn: new Date('2026-11-04'), total: new Prisma.Decimal('10.50'), cancelledAt: null as Date | null, supplier: null, category: { id: 10n, name: 'Synthetic expenses' }, payable: { ...purchase.payable, id: 6n, amount: new Prisma.Decimal('10.50'), purchaseDocumentId: null, expenseId: 4n } };
 let activeReceipts = 0, activePayments = 0, children = 0, persistedRole = 'ADMIN', updates = 0, duplicateCategory = false;
 const category = { id: 10n, name: 'Synthetic expenses', parentId: null, active: true, parent: null };
 const tx: any = {
  async $queryRaw() { return []; },
  async $executeRaw(_parts: unknown, ...values: any[]) { const [actorId, action, key, hash] = values; if (typeof action === 'string') { const k = `${actorId}:${action}:${key}`; if (!requests.has(k)) requests.set(k, { id: BigInt(requests.size + 1), actorId, action, requestKey: key, requestHash: hash, result: null }); } return 1; },
  user: { async findUnique() { return { id: 1n, active: true, mustChangePassword: false, role: { code: persistedRole } }; } },
  operationRequest: { async findUniqueOrThrow({ where }: any) { const w = where.actorId_action_requestKey; return requests.get(`${w.actorId}:${w.action}:${w.requestKey}`); }, async update({ where, data }: any) { const row = [...requests.values()].find(value => value.id === where.id); Object.assign(row, data); return row; } },
  purchaseDocument: { async findUnique() { return purchase; }, async update({ data }: any) { updates++; Object.assign(purchase, data); return purchase; } },
  expense: { async findUnique() { return expense; }, async update({ data }: any) { updates++; Object.assign(expense, data); return expense; } },
  receipt: { async count() { return activeReceipts; } },
  payableAllocation: { async count() { return activePayments; } },
  expenseCategory: { async create({ data }: any) { if (duplicateCategory) throw { code: 'P2002' }; return { ...category, ...data }; }, async findUnique() { return category; }, async findUniqueOrThrow() { return category; }, async count() { return children; }, async findFirst() { return null; }, async update({ data }: any) { updates++; Object.assign(category, data); return category; } },
  auditEvent: { async create({ data }: any) { audit.push(data); return data; } },
 };
 const db = { async $transaction(work: any) { return work(tx); } } as PrismaClient;
 return { db, audit, purchase, expense, category, updates: () => updates, receipts: (value: number) => { activeReceipts = value; }, payments: (value: number) => { activePayments = value; }, children: (value: number) => { children = value; }, role: (value: string) => { persistedRole = value; }, duplicateCategory: () => { duplicateCategory = true; } };
}

test('supplier document and expense reject invalid dates, amounts and blank reasons before writing', async () => {
 const docs = prismaDocuments({} as PrismaClient), expenses = prismaExpenses({} as PrismaClient);
 const purchase = { ...input, supplierId: '2', reference: 'TEST-001', issuedOn: '2026-11-01', dueOn: '2026-11-03', total: '100.25' };
 await assert.rejects(docs.createDocument({ ...purchase, issuedOn: '2026-02-30' }, actor), code('INVALID_DATE'));
 await assert.rejects(docs.createDocument({ ...purchase, total: '1e3' }, actor), code('INVALID_AMOUNT'));
 await assert.rejects(docs.createDocument({ ...purchase, dueOn: '2026-10-31' }, actor), code('INVALID_DUE_DATE'));
 await assert.rejects(docs.createDocument({ ...purchase, reason: '   ' }, actor), code('REASON_REQUIRED'));
 const expense = { ...input, categoryId: '1', reference: 'EXP-001', description: 'Synthetic invoice', incurredOn: '2026-11-01', dueOn: '2026-11-03', total: '10.50' };
 await assert.rejects(expenses.createExpense({ ...expense, total: '-1' }, actor), code('INVALID_AMOUNT'));
 await assert.rejects(expenses.createExpense({ ...expense, dueOn: '2026-10-31' }, actor), code('INVALID_DUE_DATE'));
 await assert.rejects(expenses.createExpense({ ...expense, description: '   ' }, actor), code('INVALID_EXPENSE'));
});

test('purchase cancellation blocks received goods and active payments, then preserves original debt with audited marker', async () => {
 const f = fixture(), store = prismaDocuments(f.db); f.receipts(1);
 await assert.rejects(store.cancelDocument('3', input, actor), code('DOCUMENT_HAS_RECEIPTS')); assert.equal(f.updates(), 0);
 f.receipts(0); f.payments(1);
 await assert.rejects(store.cancelDocument('3', { ...input, idempotencyKey: 'procurement-test-0002' }, actor), code('DOCUMENT_HAS_PAYMENTS')); assert.equal(f.updates(), 0);
 f.payments(0); const request = { ...input, idempotencyKey: 'procurement-test-0003' }; const response = await store.cancelDocument('3', request, actor);
 assert.equal(response.document.total, '125.25'); assert.equal(response.document.pending, '0.00'); assert.equal(f.purchase.payable.amount.toFixed(2), '125.25'); assert(f.purchase.cancelledAt);
 assert.deepEqual(await store.cancelDocument('3', request, actor), response); assert.equal(f.updates(), 1); assert.equal(f.audit.length, 1);
 await assert.rejects(store.cancelDocument('3', { ...input, idempotencyKey: 'procurement-test-0004' }, actor), code('DOCUMENT_ALREADY_CANCELLED'));
});

test('expense cancellation rejects paid obligations and preserves reference, amount and payable on correction', async () => {
 const f = fixture(), store = prismaExpenses(f.db); f.payments(1);
 await assert.rejects(store.cancelExpense('4', input, actor), code('EXPENSE_HAS_PAYMENTS')); assert.equal(f.updates(), 0);
 f.payments(0); const request = { ...input, idempotencyKey: 'procurement-expense-0001' }; const response = await store.cancelExpense('4', request, actor);
 assert.equal(response.expense.total, '10.50'); assert.equal(response.expense.pending, '0.00'); assert.equal(response.expense.reference, 'EXP-001'); assert.equal(f.expense.payable.amount.toFixed(2), '10.50');
 assert.deepEqual(await store.cancelExpense('4', request, actor), response); assert.equal(f.audit.length, 1); assert.equal(f.updates(), 1);
});

test('category retirement requires retiring children and stale sellers cannot mutate historical obligations', async () => {
 const f = fixture(), expenses = prismaExpenses(f.db); f.children(1);
 await assert.rejects(expenses.updateCategory('10', { ...input, active: false }, actor), code('CATEGORY_HAS_ACTIVE_CHILDREN')); assert(f.category.active); assert.equal(f.updates(), 0);
 f.children(0); await expenses.updateCategory('10', { ...input, active: false, idempotencyKey: 'procurement-category-0001' }, actor); assert.equal(f.category.active, false);
 f.role('SELLER'); await assert.rejects(prismaDocuments(f.db).cancelDocument('3', input, actor), code('OPERATION_PERMISSION_REQUIRED'));
 assert.equal(f.purchase.cancelledAt, null);
});


test('category uniqueness conflicts from a competing writer become a safe conflict without audit', async () => {
 const f = fixture(); f.duplicateCategory();
 await assert.rejects(prismaExpenses(f.db).createCategory({ ...input, name: 'Luz' }, actor), code('CATEGORY_NAME_USED'));
 assert.equal(f.audit.length, 0);
});
