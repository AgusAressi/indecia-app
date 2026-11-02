import { Prisma, type PrismaClient } from '@prisma/client';
import { businessDate } from '../commerce/calculation.js';
import { runOperation } from '../treasury/operation.js';
import { money, requireId, validReason } from '../treasury/money.js';
import { cents, dateOnly, day, fail } from './common.js';
import type { Actor, DocumentInput, MutationInput, PageQuery } from './types.js';

export const payableInclude = { purchaseDocument: true, expense: { include: { category: true } }, supplier: { include: { person: true } }, allocations: { where: { payment: { reversedAt: null } } } } as const;
type PayableRow = Prisma.PayableGetPayload<{ include: typeof payableInclude }>;
export function payableDto(row: PayableRow) {
 const paid = row.allocations.reduce((sum, allocation) => sum.plus(allocation.amount), new Prisma.Decimal(0));
 const cancelledAt = row.purchaseDocument?.cancelledAt ?? row.expense?.cancelledAt ?? null;
 return { id: String(row.id), kind: row.purchaseDocumentId ? 'PURCHASE' as const : 'EXPENSE' as const, supplierId: row.supplierId ? String(row.supplierId) : null,
  supplierName: row.purchaseDocument?.supplierNameSnapshot ?? row.supplier?.person.name ?? null, reference: row.purchaseDocument?.reference ?? row.expense?.reference ?? '',
  description: row.expense?.description ?? row.purchaseDocument?.reference ?? '', dueOn: day(row.dueOn), amount: cents(row.amount), paid: cents(paid),
  pending: cancelledAt ? '0.00' : cents(row.amount.minus(paid)), purchaseDocumentId: row.purchaseDocumentId ? String(row.purchaseDocumentId) : null,
  expenseId: row.expenseId ? String(row.expenseId) : null };
}
export async function activeSupplier(tx: Prisma.TransactionClient, value: string) {
 const supplierId = requireId(value);
 const hint = await tx.supplier.findUnique({ where: { id: supplierId }, select: { personId: true } });
 if (!hint) fail(404, 'SUPPLIER_UNAVAILABLE', 'Proveedor no disponible.');
 await tx.$queryRaw`SELECT id FROM Person WHERE id=${hint!.personId} FOR UPDATE`;
 await tx.$queryRaw`SELECT id FROM Supplier WHERE id=${supplierId} FOR UPDATE`;
 const supplier = await tx.supplier.findUnique({ where: { id: supplierId }, include: { person: true } });
 if (!supplier?.active || !supplier.person.active || supplier.person.deletedAt) fail(409, 'SUPPLIER_UNAVAILABLE', 'El proveedor debe estar activo para registrar nuevas obligaciones.');
 return supplier!;
}
export function documentDto(row: Prisma.PurchaseDocumentGetPayload<{ include: { payable: { include: typeof payableInclude }; _count: { select: { receipts: true } } } }>) {
 const payable = row.payable ? payableDto(row.payable) : null;
 return { id: String(row.id), supplierId: String(row.supplierId), supplierName: row.supplierNameSnapshot, reference: row.reference, issuedOn: day(row.issuedOn), dueOn: day(row.dueOn), total: cents(row.total),
  paid: payable?.paid ?? '0.00', pending: row.cancelledAt ? '0.00' : payable?.pending ?? cents(row.total), cancelledAt: row.cancelledAt?.toISOString() ?? null, payableId: row.payable ? String(row.payable.id) : null, receiptCount: row._count.receipts };
}
export const documentInclude = { payable: { include: payableInclude }, _count: { select: { receipts: true } } } as const;
// Aggregate before LIMIT: fully settled history must not hide later outstanding obligations.
export function payableFilters(query: PageQuery, kind?: 'PURCHASE' | 'EXPENSE', onlyLive = true): Prisma.Sql[] {
 const filters: Prisma.Sql[] = [];
 if (kind === 'PURCHASE') filters.push(Prisma.sql`p.purchaseDocumentId IS NOT NULL`);
 if (kind === 'EXPENSE') filters.push(Prisma.sql`p.expenseId IS NOT NULL`);
 if (onlyLive) filters.push(Prisma.sql`((p.purchaseDocumentId IS NOT NULL AND d.cancelledAt IS NULL) OR (p.expenseId IS NOT NULL AND e.cancelledAt IS NULL))`);
 if (query.supplierId) filters.push(Prisma.sql`p.supplierId=${requireId(query.supplierId)}`);
 if (query.dueBefore) filters.push(Prisma.sql`p.dueOn <= ${dateOnly(query.dueBefore)}`);
 if (query.q?.trim()) { const text = '%' + query.q.trim().replace(/[\\%_]/g, value => '\\' + value) + '%'; filters.push(Prisma.sql`(COALESCE(d.reference,e.reference) LIKE ${text} OR COALESCE(d.supplierNameSnapshot,person.name,'') LIKE ${text} OR COALESCE(e.description,'') LIKE ${text})`); }
 if (query.pendingOnly) filters.push(Prisma.sql`p.amount > COALESCE((SELECT SUM(a.amount) FROM PayableAllocation a JOIN OutgoingPayment payment ON payment.id=a.paymentId WHERE a.payableId=p.id AND payment.reversedAt IS NULL),0)`);
 return filters;
}
export async function selectPayables(tx: Prisma.TransactionClient, query: PageQuery, kind?: 'PURCHASE' | 'EXPENSE', onlyLive = true) {
 const filters = payableFilters(query, kind, onlyLive);
 const where = filters.length ? Prisma.sql`WHERE ${Prisma.join(filters, ' AND ')}` : Prisma.empty;
 const from = Prisma.sql`FROM Payable p LEFT JOIN PurchaseDocument d ON d.id=p.purchaseDocumentId LEFT JOIN Expense e ON e.id=p.expenseId LEFT JOIN Supplier supplier ON supplier.id=p.supplierId LEFT JOIN Person person ON person.id=supplier.personId`;
 const count = await tx.$queryRaw<{ total: bigint }[]>(Prisma.sql`SELECT COUNT(*) total ${from} ${where}`);
 const selected = await tx.$queryRaw<{ id: bigint }[]>(Prisma.sql`SELECT p.id ${from} ${where} ORDER BY p.dueOn ASC,p.id ASC LIMIT ${query.pageSize} OFFSET ${(query.page - 1) * query.pageSize}`);
 return { ids: selected.map(row => row.id), total: Number(count[0]?.total ?? 0) };
}
function duplicate(error: unknown): never { if ((error as { code?: string }).code === 'P2002') fail(409, 'DOCUMENT_REFERENCE_USED', 'Ya existe un documento con esa referencia para este proveedor.'); throw error; }

export function prismaDocuments(db: PrismaClient) { return {
 async suppliers(query: PageQuery) {
  const where: Prisma.SupplierWhereInput = query.q?.trim() ? { person: { OR: [{ name: { contains: query.q.trim() } }, { document: { contains: query.q.trim() } }] } } : {};
  const [rows, total] = await db.$transaction([db.supplier.findMany({ where, include: { person: true }, orderBy: [{ person: { name: 'asc' } }, { id: 'asc' }], take: query.pageSize, skip: (query.page - 1) * query.pageSize }), db.supplier.count({ where })]);
  return { suppliers: rows.map(row => ({ id: String(row.id), personId: String(row.personId), name: row.person.name, active: row.active && row.person.active && !row.person.deletedAt })), total, page: query.page, pageSize: query.pageSize };
 },
 async documents(query: PageQuery) {
  return db.$transaction(async tx => {
   const selected = await selectPayables(tx, query, 'PURCHASE', !!query.pendingOnly);
   const rows = await tx.purchaseDocument.findMany({ where: { payable: { id: { in: selected.ids } } }, include: documentInclude });
   const byPayable = new Map(rows.map(row => [row.payable!.id, row]));
   return { documents: selected.ids.flatMap(id => { const row = byPayable.get(id); return row ? [documentDto(row)] : []; }), total: selected.total, page: query.page, pageSize: query.pageSize };
  }, { isolationLevel: 'RepeatableRead' });
 },
 async createDocument(input: DocumentInput, actor: Actor) {
  const reference = input.reference.trim(), issuedOn = dateOnly(input.issuedOn), dueOn = dateOnly(input.dueOn), total = money(input.total, { positive: true }), reason = validReason(input.reason)!;
  if (!reference || reference.length > 191) fail(400, 'INVALID_REFERENCE', 'Ingresá una referencia de documento.');
  if (dueOn < issuedOn) fail(400, 'INVALID_DUE_DATE', 'El vencimiento no puede ser anterior al documento.');
  try { return await runOperation(db, actor, 'purchase.document.create', input.idempotencyKey, input, async (tx, context) => {
   const supplier = await activeSupplier(tx, input.supplierId);
   const row = await tx.purchaseDocument.create({ data: { operationKey: context.operationKey, reference, supplierNameSnapshot: supplier.person.name, issuedOn, dueOn, total, supplierId: supplier.id, authorId: context.actor.id,
    payable: { create: { amount: total, dueOn, supplierId: supplier.id } } }, include: documentInclude });
   await tx.auditEvent.create({ data: { actorId: context.actor.id, action: 'purchase.document.created', entity: 'PurchaseDocument', entityId: String(row.id), reason, changes: { supplierId: String(supplier.id), total: cents(total), payableId: String(row.payable!.id), stockChanged: false, cashChanged: false } } });
   return { document: documentDto(row) };
  }, 'procurement.manage'); } catch (error) { duplicate(error); }
 },
 async cancelDocument(value: string, input: MutationInput, actor: Actor) {
  const id = requireId(value), reason = validReason(input.reason)!;
  return runOperation(db, actor, 'purchase.document.cancel', input.idempotencyKey, { id: value, ...input }, async (tx, context) => {
   await tx.$queryRaw`SELECT id FROM PurchaseDocument WHERE id=${id} FOR UPDATE`;
   const row = await tx.purchaseDocument.findUnique({ where: { id }, include: { payable: true } });
   if (!row) fail(404, 'DOCUMENT_NOT_FOUND', 'Documento no encontrado.');
   if (row!.cancelledAt) fail(409, 'DOCUMENT_ALREADY_CANCELLED', 'El documento ya está anulado.');
   if (row!.payable) await tx.$queryRaw`SELECT id FROM Payable WHERE id=${row!.payable.id} FOR UPDATE`;
   if (await tx.receipt.count({ where: { purchaseDocumentId: id, cancelledAt: null } })) fail(409, 'DOCUMENT_HAS_RECEIPTS', 'Desvinculá o corregí las recepciones antes de anular el documento.');
   if (row!.payable && await tx.payableAllocation.count({ where: { payableId: row!.payable.id, payment: { reversedAt: null } } })) fail(409, 'DOCUMENT_HAS_PAYMENTS', 'Revertí primero los pagos vinculados.');
   const updated = await tx.purchaseDocument.update({ where: { id }, data: { cancelledAt: new Date() }, include: documentInclude });
   await tx.auditEvent.create({ data: { actorId: context.actor.id, action: 'purchase.document.cancelled', entity: 'PurchaseDocument', entityId: value, reason, changes: { originalTotal: cents(row!.total), payableId: row!.payable ? String(row!.payable.id) : null, historicalReferencesPreserved: true } } });
   return { document: documentDto(updated) };
  }, 'procurement.manage');
 },
 async payables(query: PageQuery) {
  return db.$transaction(async tx => {
   const selected = await selectPayables(tx, query);
   const rows = await tx.payable.findMany({ where: { id: { in: selected.ids } }, include: payableInclude });
   const mapped = new Map(rows.map(row => [row.id, payableDto(row)]));
   return { payables: selected.ids.flatMap(id => { const row = mapped.get(id); return row ? [row] : []; }), total: selected.total, page: query.page, pageSize: query.pageSize };
  }, { isolationLevel: 'RepeatableRead' });
 },
 async supplierLedger(value: string, query: PageQuery) {
  const id = requireId(value);
  return db.$transaction(async tx => {
   const supplier = await tx.supplier.findUnique({ where: { id }, include: { person: true } });
   if (!supplier) fail(404, 'SUPPLIER_NOT_FOUND', 'Proveedor no encontrado.');
   // History reads retained rows even when the supplier is no longer available for new purchases.
   const docs = await tx.purchaseDocument.findMany({ where: { supplierId: id }, include: documentInclude });
   const expenses = await tx.expense.findMany({ where: { supplierId: id }, include: { payable: { include: payableInclude } } });
   const payments = await tx.outgoingPayment.findMany({ where: { supplierId: id } });
   const entries = [
    ...docs.map(row => ({ id: `purchase:${row.id}`, kind: 'PURCHASE' as const, reference: row.reference, date: day(row.issuedOn), dueOn: day(row.dueOn), amount: cents(row.total), debit: row.cancelledAt ? '0.00' : cents(row.total), credit: '0.00', pending: row.cancelledAt ? '0.00' : row.payable ? payableDto(row.payable).pending : cents(row.total), cancelledAt: row.cancelledAt?.toISOString() ?? null })),
    ...expenses.map(row => ({ id: `expense:${row.id}`, kind: 'EXPENSE' as const, reference: row.reference, date: day(row.incurredOn), dueOn: day(row.dueOn), amount: cents(row.total), debit: row.cancelledAt ? '0.00' : cents(row.total), credit: '0.00', pending: row.cancelledAt ? '0.00' : row.payable ? payableDto(row.payable).pending : cents(row.total), cancelledAt: row.cancelledAt?.toISOString() ?? null })),
    ...payments.map(row => ({ id: `payment:${row.id}`, kind: 'PAYMENT' as const, reference: row.reference ?? `Pago ${row.id}`, date: businessDate(row.paidAt), amount: cents(row.total), debit: '0.00', credit: row.reversedAt ? '0.00' : cents(row.total), reversedAt: row.reversedAt?.toISOString() ?? null })),
   ].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
   const balance = entries.reduce((sum, row) => sum.plus(row.debit).minus(row.credit), new Prisma.Decimal(0));
   return { supplier: { id: value, personId: String(supplier!.personId), name: supplier!.person.name, active: supplier!.active && supplier!.person.active && !supplier!.person.deletedAt }, entries: entries.slice((query.page - 1) * query.pageSize, query.page * query.pageSize), balance: cents(balance), total: entries.length, page: query.page, pageSize: query.pageSize };
  }, { isolationLevel: 'RepeatableRead' });
 },
}; }
