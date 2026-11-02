import { Prisma, type PrismaClient } from '@prisma/client';
import { runOperation } from '../treasury/operation.js';
import { requireId, validReason } from '../treasury/money.js';
import { businessDate } from '../commerce/calculation.js';
import { dateOnly, day, fail } from './common.js';
import type { Actor, ReceiptInput, LinkReceiptInput, MutationInput, PageQuery } from './types.js';
type Tx = Prisma.TransactionClient;
const receiptInclude = { supplier: { include: { person: true } }, purchaseDocument: { select: { id: true, reference: true } }, receiptLine_receipt: { include: { sku: { include: { product: true } }, lot: true }, orderBy: { position: 'asc' as const } } } satisfies Prisma.ReceiptInclude;
type ReceiptRow = Prisma.ReceiptGetPayload<{ include: typeof receiptInclude }>;
function dto(row: ReceiptRow) {
  return { id: String(row.id), supplierId: String(row.supplierId), supplierName: row.supplier.person.name, reference: row.reference,
    receivedAt: row.receivedAt.toISOString(), receivedOn: day(row.receivedAt), confirmed: row.confirmed, cancelledAt: row.cancelledAt?.toISOString() ?? null,
    purchaseDocumentId: row.purchaseDocumentId ? String(row.purchaseDocumentId) : null, purchaseDocumentReference: row.purchaseDocument?.reference ?? null,
    lines: row.receiptLine_receipt.map(line => ({ id: String(line.id), skuId: String(line.skuId), code: line.sku.code,
      name: line.nameSnapshot ?? line.sku.product.name, unit: line.unitSnapshot ?? line.sku.unit, quantity: line.quantity.toString(),
      unitCost: line.unitCost?.toString() ?? null, lotCode: line.lot?.supplierCode ?? null, expiresOn: line.lot?.expiresOn ? day(line.lot.expiresOn) : null })) };
}
export function receiptQuantity(value: unknown, unit: string): Prisma.Decimal {
  if (typeof value !== 'string' || !/^(?:0|[1-9]\d{0,11})(?:\.\d{1,3})?$/.test(value)) fail(400, 'INVALID_QUANTITY', 'Ingresá una cantidad positiva con hasta tres decimales.');
  const quantity = new Prisma.Decimal(value as string);
  if (!quantity.gt(0) || (unit === 'UNIT' && !quantity.isInteger()) || !['UNIT', 'KG'].includes(unit)) fail(400, 'INVALID_QUANTITY', 'Las unidades deben ser enteras y los productos deben tener modalidad definida.');
  return quantity;
}
export function receiptUnitCost(value: unknown): Prisma.Decimal {
  if (typeof value !== 'string' || !/^(?:0|[1-9]\d{0,11})(?:\.\d{1,6})?$/.test(value)) fail(400, 'INVALID_COST', 'Ingresá un costo no negativo con hasta seis decimales.');
  return new Prisma.Decimal(value as string);
}
async function lockSupplier(tx: Tx, supplierId: bigint, active: boolean) {
  const hint = await tx.supplier.findUnique({ where: { id: supplierId }, select: { personId: true } });
  if (!hint) fail(404, 'SUPPLIER_NOT_FOUND', 'Proveedor no encontrado.');
  await tx.$queryRaw`SELECT id FROM Person WHERE id=${hint!.personId} FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM Supplier WHERE id=${supplierId} FOR UPDATE`;
  const supplier = await tx.supplier.findUniqueOrThrow({ where: { id: supplierId }, include: { person: true } });
  if (active && (!supplier.active || !supplier.person.active || supplier.person.deletedAt)) fail(409, 'SUPPLIER_UNAVAILABLE', 'El proveedor no está activo.');
  return supplier;
}
async function lockSkus(tx: Tx, values: bigint[]) {
  const ids = [...new Set(values)].sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
  if (ids.length) await tx.$queryRaw`SELECT id FROM Sku WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`;
}
async function lockDocuments(tx: Tx, values: bigint[]) {
  const ids = [...new Set(values)].sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
  if (ids.length) await tx.$queryRaw`SELECT id FROM PurchaseDocument WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`;
}
async function assertDocument(tx: Tx, documentId: bigint, supplierId: bigint) {
  const document = await tx.purchaseDocument.findUnique({ where: { id: documentId } });
  if (!document || document.cancelledAt || document.supplierId !== supplierId) fail(409, 'DOCUMENT_UNAVAILABLE', 'Elegí un documento vigente del mismo proveedor.');
}
export async function listReceipts(db: PrismaClient, query: PageQuery) {
  const where: Prisma.ReceiptWhereInput = { ...(query.supplierId ? { supplierId: requireId(query.supplierId) } : {}), ...(query.q ? { OR: [{ reference: { contains: query.q } }, { supplier: { person: { name: { contains: query.q } } } }] } : {}) };
  const [rows, total] = await db.$transaction([db.receipt.findMany({ where, include: receiptInclude, orderBy: { id: 'desc' }, skip: (query.page - 1) * query.pageSize, take: query.pageSize }), db.receipt.count({ where })]);
  return { receipts: rows.map(dto), total, page: query.page, pageSize: query.pageSize };
}
export async function createReceipt(db: PrismaClient, input: ReceiptInput, actor: Actor) {
  const supplierId = requireId(input.supplierId), reason = validReason(input.reason)!;
  const reference = input.reference.trim(), receivedAt = dateOnly(input.receivedOn);
  if (!reference || reference.length > 191 || !Array.isArray(input.lines) || input.lines.length < 1 || input.lines.length > 100) fail(400, 'INVALID_RECEIPT', 'Ingresá referencia y entre uno y cien renglones.');
  if (input.receivedOn > businessDate()) fail(400, 'FUTURE_RECEIPT', 'La recepción física no puede tener fecha futura.');
  const parsed = input.lines.map(line => ({ ...line, skuIdValue: requireId(line.skuId), cost: receiptUnitCost(line.unitCost), expiry: line.expiresOn ? dateOnly(line.expiresOn) : null }));
  for (const line of parsed) if (line.lotCode !== undefined && (typeof line.lotCode !== 'string' || line.lotCode.trim().length > 191)) fail(400, 'INVALID_LOT', 'Revisá el código de lote.');
  const documentId = input.purchaseDocumentId ? requireId(input.purchaseDocumentId) : null;
  try { return await runOperation(db, actor, 'receipt.create', input.idempotencyKey, input, async (tx, ctx) => {
    await lockSupplier(tx, supplierId, true);
    await lockSkus(tx, parsed.map(line => line.skuIdValue));
    if (documentId) { await lockDocuments(tx, [documentId]); await assertDocument(tx, documentId, supplierId); }
    const skus = await tx.sku.findMany({ where: { id: { in: parsed.map(line => line.skuIdValue) } }, include: { product: true } });
    const byId = new Map(skus.map(sku => [String(sku.id), sku]));
    for (const line of parsed) {
      const sku = byId.get(line.skuId);
      if (!sku || !sku.active || sku.deletedAt || !sku.product.active || !sku.tracksStock) fail(409, 'PRODUCT_UNAVAILABLE', 'Uno de los productos no está disponible para recibir mercadería.');
      receiptQuantity(line.quantity, sku!.unit);
    }
    const receipt = await tx.receipt.create({ data: { supplierId, authorId: ctx.actor.id, receivedAt, reference, confirmed: true, purchaseDocumentId: documentId, operationKey: ctx.operationKey } });
    await tx.$executeRaw`INSERT INTO Warehouse (name) VALUES ('Depósito principal') ON DUPLICATE KEY UPDATE id=id`;
    const warehouse = await tx.warehouse.findUniqueOrThrow({ where: { name: 'Depósito principal' } });
    for (const [position, line] of parsed.entries()) {
      const sku = byId.get(line.skuId)!;
      // Null expiry is explicit unknown data; no fake lot code or dates.
      const lot = await tx.lot.create({ data: { skuId: sku.id, origin: 'RECEIPT', supplierCode: line.lotCode?.trim() || null, expiresOn: line.expiry } });
      const row = await tx.receiptLine.create({ data: { receiptId: receipt.id, position, skuId: sku.id, quantity: receiptQuantity(line.quantity, sku.unit), unitCost: line.cost, nameSnapshot: sku.product.name, unitSnapshot: sku.unit, lotId: lot.id } });
      await tx.stockMovement.create({ data: { skuId: sku.id, warehouseId: warehouse.id, lotId: lot.id, receiptLineId: row.id, quantity: row.quantity, postedAt: new Date(), originKey: `receipt:${receipt.id}:line:${row.id}` } });
    }
    await tx.auditEvent.create({ data: { actorId: ctx.actor.id, action: 'receipt.created', entity: 'Receipt', entityId: String(receipt.id), reason, changes: { supplierId: input.supplierId, purchaseDocumentId: input.purchaseDocumentId ?? null, reference, lines: input.lines.length, stockOnly: true } } });
    return { receipt: dto(await tx.receipt.findUniqueOrThrow({ where: { id: receipt.id }, include: receiptInclude })) };
  }, 'procurement.manage'); } catch (error) {
    if ((error as { code?: string }).code === 'P2002') fail(409, 'RECEIPT_REFERENCE_USED', 'Esa referencia de recepción ya está registrada para el proveedor.');
    throw error;
  }
}
export async function linkReceipt(db: PrismaClient, value: string, input: LinkReceiptInput, actor: Actor) {
  const receiptId = requireId(value), documentId = input.purchaseDocumentId === null ? null : requireId(input.purchaseDocumentId), reason = validReason(input.reason)!;
  return runOperation(db, actor, 'receipt.link', input.idempotencyKey, { id: value, ...input }, async (tx, ctx) => {
    const hint = await tx.receipt.findUnique({ where: { id: receiptId } });
    if (!hint) fail(404, 'RECEIPT_NOT_FOUND', 'Recepción no encontrada.');
    await lockSupplier(tx, hint!.supplierId, documentId !== null);
    await lockDocuments(tx, [hint!.purchaseDocumentId, documentId].filter((id): id is bigint => id !== null));
    await tx.$queryRaw`SELECT id FROM Receipt WHERE id=${receiptId} FOR UPDATE`;
    const before = await tx.receipt.findUniqueOrThrow({ where: { id: receiptId } });
    if (before.cancelledAt || !before.confirmed) fail(409, 'RECEIPT_UNAVAILABLE', 'La recepción no está vigente.');
    if (before.purchaseDocumentId !== hint!.purchaseDocumentId) fail(409, 'RECEIPT_CHANGED', 'Cambió el vínculo de la recepción. Actualizá y volvé a revisar.');
    if (documentId) await assertDocument(tx, documentId, before.supplierId);
    await tx.receipt.update({ where: { id: receiptId }, data: { purchaseDocumentId: documentId } });
    await tx.auditEvent.create({ data: { actorId: ctx.actor.id, action: 'receipt.linked', entity: 'Receipt', entityId: value, reason, changes: { before: before.purchaseDocumentId ? String(before.purchaseDocumentId) : null, after: input.purchaseDocumentId, stockUnchanged: true, debtUnchanged: true } } });
    return { receipt: dto(await tx.receipt.findUniqueOrThrow({ where: { id: receiptId }, include: receiptInclude })) };
  }, 'procurement.manage');
}
export async function cancelReceipt(db: PrismaClient, value: string, input: MutationInput, actor: Actor) {
  const receiptId = requireId(value), reason = validReason(input.reason)!;
  return runOperation(db, actor, 'receipt.cancel', input.idempotencyKey, { id: value, ...input }, async (tx, ctx) => {
    const hint = await tx.receipt.findUnique({ where: { id: receiptId }, include: { receiptLine_receipt: true } });
    if (!hint) fail(404, 'RECEIPT_NOT_FOUND', 'Recepción no encontrada.');
    // Corrections remain possible after supplier retirement; no new commercial operation is created.
    await lockSupplier(tx, hint!.supplierId, false);
    await lockSkus(tx, hint!.receiptLine_receipt.map(line => line.skuId));
    if (hint!.purchaseDocumentId) await lockDocuments(tx, [hint!.purchaseDocumentId]);
    await tx.$queryRaw`SELECT id FROM Receipt WHERE id=${receiptId} FOR UPDATE`;
    const before = await tx.receipt.findUniqueOrThrow({ where: { id: receiptId } });
    if (before.cancelledAt || !before.confirmed) fail(409, 'RECEIPT_ALREADY_CANCELLED', 'La recepción ya está anulada o no está confirmada.');
    if (before.purchaseDocumentId !== hint!.purchaseDocumentId) fail(409, 'RECEIPT_CHANGED', 'Cambió el vínculo de la recepción. Actualizá y volvé a revisar.');
    const movements = await tx.stockMovement.findMany({ where: { receiptLine: { receiptId } } });
    for (const movement of movements) await tx.stockMovement.create({ data: { skuId: movement.skuId, warehouseId: movement.warehouseId, lotId: movement.lotId, receiptLineId: movement.receiptLineId, quantity: movement.quantity.negated(), postedAt: new Date(), originKey: `receipt-cancel:${receiptId}:movement:${movement.id}` } });
    await tx.receipt.update({ where: { id: receiptId }, data: { cancelledAt: new Date() } });
    await tx.auditEvent.create({ data: { actorId: ctx.actor.id, action: 'receipt.cancelled', entity: 'Receipt', entityId: value, reason, changes: { originalReference: before.reference, stockCompensations: movements.map(movement => String(movement.id)), debtUnchanged: true } } });
    return { receipt: dto(await tx.receipt.findUniqueOrThrow({ where: { id: receiptId }, include: receiptInclude })) };
  }, 'procurement.manage');
}

export function prismaReceipts(db: PrismaClient) {
  return { receipts: (query: PageQuery) => listReceipts(db, query), createReceipt: (input: ReceiptInput, actor: Actor) => createReceipt(db, input, actor), linkReceipt: (id: string, input: LinkReceiptInput, actor: Actor) => linkReceipt(db, id, input, actor), cancelReceipt: (id: string, input: MutationInput, actor: Actor) => cancelReceipt(db, id, input, actor) };
}
