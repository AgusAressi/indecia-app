import { Prisma, type PrismaClient } from '@prisma/client';
import { runOperation } from '../treasury/operation.js';
import { money, requireId, validReason } from '../treasury/money.js';
import { cents, dateOnly, day, fail } from './common.js';
import { activeSupplier, payableDto, payableInclude, selectPayables } from './documents.js';
import type { Actor, CategoryInput, CategoryPatch, ExpenseInput, MutationInput, PageQuery } from './types.js';

const expenseInclude = { category: true, supplier: { include: { person: true } }, payable: { include: payableInclude } } as const;
function categoryDto(row: { id: bigint; name: string; parentId: bigint | null; active: boolean }) { return { id: String(row.id), name: row.name, parentId: row.parentId ? String(row.parentId) : null, active: row.active }; }
const categoryKey = (parentId: bigint | null, name: string) => `${parentId ?? 0n}:${name.toLocaleLowerCase('es')}`;
function duplicateCategory(error: unknown): never { if ((error as { code?: string }).code === 'P2002') fail(409, 'CATEGORY_NAME_USED', 'Ya existe un rubro con ese nombre en este nivel.'); throw error; }
function expenseDto(row: Prisma.ExpenseGetPayload<{ include: typeof expenseInclude }>) {
 const payable = row.payable ? payableDto(row.payable) : null;
 return { id: String(row.id), supplierId: row.supplierId ? String(row.supplierId) : null, supplierName: row.supplier?.person.name ?? null, categoryId: String(row.categoryId), categoryName: row.category.name,
  reference: row.reference, description: row.description, incurredOn: day(row.incurredOn), dueOn: day(row.dueOn), total: cents(row.total), paid: payable?.paid ?? '0.00',
  pending: row.cancelledAt ? '0.00' : payable?.pending ?? cents(row.total), cancelledAt: row.cancelledAt?.toISOString() ?? null, payableId: row.payable ? String(row.payable.id) : null };
}
export function prismaExpenses(db: PrismaClient) { return {
 async categories() {
  const rows = await db.expenseCategory.findMany({ orderBy: [{ parentId: 'asc' }, { name: 'asc' }, { id: 'asc' }] });
  return { categories: rows.map(categoryDto) };
 },
 async createCategory(input: CategoryInput, actor: Actor) {
  const name = input.name.trim(), reason = validReason(input.reason)!;
  if (!name || name.length > 100) fail(400, 'INVALID_CATEGORY', 'Ingresá un nombre de rubro válido.');
  try { return await runOperation(db, actor, 'expense.category.create', input.idempotencyKey, input, async (tx, context) => {
   const parentId = input.parentId ? requireId(input.parentId) : null;
   if (parentId) {
    await tx.$queryRaw`SELECT id FROM ExpenseCategory WHERE id=${parentId} FOR UPDATE`;
    const parent = await tx.expenseCategory.findUnique({ where: { id: parentId } });
    if (!parent?.active || parent.parentId) fail(409, 'CATEGORY_UNAVAILABLE', 'Elegí un rubro principal activo para crear el subrubro.');
   }
   // Parent rows serialize subcategory creation; the actor lock handles same-user retries.
   // A database collation-aware equality check prevents case-only duplicates in the same level.
   if (await tx.expenseCategory.findFirst({ where: { parentId, name } })) fail(409, 'CATEGORY_NAME_USED', 'Ya existe un rubro con ese nombre en este nivel.');
   const row = await tx.expenseCategory.create({ data: { name, parentId, nameKey: categoryKey(parentId, name) } });
   await tx.auditEvent.create({ data: { actorId: context.actor.id, action: 'expense.category.created', entity: 'ExpenseCategory', entityId: String(row.id), reason, changes: { name, parentId: parentId ? String(parentId) : null } } });
   return { category: categoryDto(row) };
  }, 'procurement.manage'); } catch (error) { duplicateCategory(error); }
 },
 async updateCategory(value: string, input: CategoryPatch, actor: Actor) {
  const id = requireId(value), reason = validReason(input.reason)!, name = input.name?.trim();
  if (input.name !== undefined && (!name || name.length > 100)) fail(400, 'INVALID_CATEGORY', 'Ingresá un nombre de rubro válido.');
  if (input.active !== undefined && typeof input.active !== 'boolean') fail(400, 'INVALID_CATEGORY', 'Ingresá un estado de rubro válido.');
  if (input.name === undefined && input.active === undefined) fail(400, 'EMPTY_CATEGORY_UPDATE', 'Indicá el cambio de rubro.');
  try { return await runOperation(db, actor, 'expense.category.update', input.idempotencyKey, { id: value, ...input }, async (tx, context) => {
   const hint = await tx.expenseCategory.findUnique({ where: { id }, select: { parentId: true } });
   if (!hint) fail(404, 'CATEGORY_NOT_FOUND', 'Rubro no encontrado.');
   // Always take parent before child, matching expense creation and parent retirement.
   if (hint!.parentId) await tx.$queryRaw`SELECT id FROM ExpenseCategory WHERE id=${hint!.parentId} FOR UPDATE`;
   await tx.$queryRaw`SELECT id FROM ExpenseCategory WHERE id=${id} FOR UPDATE`;
   const before = await tx.expenseCategory.findUniqueOrThrow({ where: { id }, include: { parent: true } });
   if (input.active === true && before.parent && !before.parent.active) fail(409, 'CATEGORY_UNAVAILABLE', 'Reactivá primero el rubro principal.');
   if (name && await tx.expenseCategory.findFirst({ where: { parentId: before.parentId, name, id: { not: id } } })) fail(409, 'CATEGORY_NAME_USED', 'Ya existe un rubro con ese nombre en este nivel.');
   if (input.active === false && await tx.expenseCategory.count({ where: { parentId: id, active: true } })) fail(409, 'CATEGORY_HAS_ACTIVE_CHILDREN', 'Deshabilitá primero los subrubros activos.');
   const row = await tx.expenseCategory.update({ where: { id }, data: { ...(name !== undefined ? { name, nameKey: categoryKey(before.parentId, name) } : {}), ...(input.active !== undefined ? { active: input.active } : {}) } });
   await tx.auditEvent.create({ data: { actorId: context.actor.id, action: 'expense.category.updated', entity: 'ExpenseCategory', entityId: value, reason, changes: { before: { name: before.name, active: before.active }, after: { name: row.name, active: row.active } } } });
   return { category: categoryDto(row) };
  }, 'procurement.manage'); } catch (error) { duplicateCategory(error); }
 },
 async expenses(query: PageQuery) {
  return db.$transaction(async tx => {
   const selected = await selectPayables(tx, query, 'EXPENSE', !!query.pendingOnly);
   const rows = await tx.expense.findMany({ where: { payable: { id: { in: selected.ids } } }, include: expenseInclude });
   const byPayable = new Map(rows.map(row => [row.payable!.id, row]));
   return { expenses: selected.ids.flatMap(id => { const row = byPayable.get(id); return row ? [expenseDto(row)] : []; }), total: selected.total, page: query.page, pageSize: query.pageSize };
  }, { isolationLevel: 'RepeatableRead' });
 },
 async createExpense(input: ExpenseInput, actor: Actor) {
  const reference = input.reference.trim(), description = input.description.trim(), incurredOn = dateOnly(input.incurredOn), dueOn = dateOnly(input.dueOn), total = money(input.total, { positive: true }), reason = validReason(input.reason)!, categoryId = requireId(input.categoryId);
  if (!reference || reference.length > 191 || !description || description.length > 255) fail(400, 'INVALID_EXPENSE', 'Ingresá referencia y descripción de gasto.');
  if (dueOn < incurredOn) fail(400, 'INVALID_DUE_DATE', 'El vencimiento no puede ser anterior al gasto.');
  try { return await runOperation(db, actor, 'expense.create', input.idempotencyKey, input, async (tx, context) => {
   const supplier = input.supplierId ? await activeSupplier(tx, input.supplierId) : null;
   const categoryHint = await tx.expenseCategory.findUnique({ where: { id: categoryId }, select: { parentId: true } });
   if (!categoryHint) fail(404, 'CATEGORY_NOT_FOUND', 'Rubro no encontrado.');
   if (categoryHint!.parentId) await tx.$queryRaw`SELECT id FROM ExpenseCategory WHERE id=${categoryHint!.parentId} FOR UPDATE`;
   await tx.$queryRaw`SELECT id FROM ExpenseCategory WHERE id=${categoryId} FOR UPDATE`;
   const category = await tx.expenseCategory.findUnique({ where: { id: categoryId }, include: { parent: true } });
   if (!category?.active || (category.parent && !category.parent.active)) fail(409, 'CATEGORY_UNAVAILABLE', 'Elegí un rubro o subrubro activo.');
   const row = await tx.expense.create({ data: { operationKey: context.operationKey, reference, description, incurredOn, dueOn, total, categoryId, supplierId: supplier?.id ?? null, authorId: context.actor.id,
    payable: { create: { amount: total, dueOn, supplierId: supplier?.id ?? null } } }, include: expenseInclude });
   await tx.auditEvent.create({ data: { actorId: context.actor.id, action: 'expense.created', entity: 'Expense', entityId: String(row.id), reason, changes: { categoryId: String(categoryId), total: cents(total), payableId: String(row.payable!.id), stockChanged: false, cashChanged: false } } });
   return { expense: expenseDto(row) };
  }, 'procurement.manage'); } catch (error) { if ((error as { code?: string }).code === 'P2002') fail(409, 'EXPENSE_REFERENCE_USED', 'Ya existe un gasto con esa referencia.'); throw error; }
 },
 async cancelExpense(value: string, input: MutationInput, actor: Actor) {
  const id = requireId(value), reason = validReason(input.reason)!;
  return runOperation(db, actor, 'expense.cancel', input.idempotencyKey, { id: value, ...input }, async (tx, context) => {
   await tx.$queryRaw`SELECT id FROM Expense WHERE id=${id} FOR UPDATE`;
   const before = await tx.expense.findUnique({ where: { id }, include: { payable: true } });
   if (!before) fail(404, 'EXPENSE_NOT_FOUND', 'Gasto no encontrado.');
   if (before!.cancelledAt) fail(409, 'EXPENSE_ALREADY_CANCELLED', 'El gasto ya está anulado.');
   if (before!.payable) await tx.$queryRaw`SELECT id FROM Payable WHERE id=${before!.payable.id} FOR UPDATE`;
   if (before!.payable && await tx.payableAllocation.count({ where: { payableId: before!.payable.id, payment: { reversedAt: null } } })) fail(409, 'EXPENSE_HAS_PAYMENTS', 'Revertí primero los pagos vinculados.');
   const row = await tx.expense.update({ where: { id }, data: { cancelledAt: new Date() }, include: expenseInclude });
   await tx.auditEvent.create({ data: { actorId: context.actor.id, action: 'expense.cancelled', entity: 'Expense', entityId: value, reason, changes: { originalTotal: cents(before!.total), payableId: before!.payable ? String(before!.payable.id) : null, historicalReferencesPreserved: true } } });
   return { expense: expenseDto(row) };
  }, 'procurement.manage');
 },
}; }
