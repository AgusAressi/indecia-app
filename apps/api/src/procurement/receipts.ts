import { Prisma, type PrismaClient } from '@prisma/client';
import { runOperation } from '../treasury/operation.js';
import { requireId, validReason } from '../treasury/money.js';
import { businessDate } from '../commerce/calculation.js';
import { dateOnly, day, fail } from './common.js';
import { resolveExpiry, type ExpiryType } from '../inventory/expiry.js';
import { lotBalance, syncLotState } from '../inventory/stock.js';
import { completePendingWriteOffCosts } from '../inventory/write-offs.js';
import { categoryLevels } from '../inventory/expiry-store.js';
import type { Actor, ReceiptInput, LinkReceiptInput, MutationInput, PageQuery, LineCostInput } from './types.js';
type Tx = Prisma.TransactionClient;
const receiptInclude = { supplier: { include: { person: true } }, purchaseDocument: { select: { id: true, reference: true } }, receiptLine_receipt: { include: { sku: { include: { product: true } }, lot: true }, orderBy: { position: 'asc' as const } } } satisfies Prisma.ReceiptInclude;
type ReceiptRow = Prisma.ReceiptGetPayload<{ include: typeof receiptInclude }>;
/** F2.2: lo mismo sin el costo de cada renglón ni el documento (deuda), para la vendedora. */
const sellerReceiptInclude = { supplier: { include: { person: true } }, receiptLine_receipt: { omit: { unitCost: true }, include: { sku: { include: { product: true } }, lot: true }, orderBy: { position: 'asc' as const } } } satisfies Prisma.ReceiptInclude;
function dto(row: ReceiptRow) {
  return { id: String(row.id), supplierId: String(row.supplierId), supplierName: row.supplier.person.name, reference: row.reference,
    receivedAt: row.receivedAt.toISOString(), receivedOn: day(row.receivedAt), confirmed: row.confirmed, cancelledAt: row.cancelledAt?.toISOString() ?? null,
    purchaseDocumentId: row.purchaseDocumentId ? String(row.purchaseDocumentId) : null, purchaseDocumentReference: row.purchaseDocument?.reference ?? null,
    lines: row.receiptLine_receipt.map(line => ({ id: String(line.id), skuId: String(line.skuId), code: line.sku.code,
      name: line.nameSnapshot ?? line.sku.product.name, unit: line.unitSnapshot ?? line.sku.unit, quantity: line.quantity.toString(),
      unitCost: line.unitCost?.toString() ?? null, lotCode: line.lot?.supplierCode ?? null, internalLotCode: line.lot?.internalCode ?? null,
      expiresOn: line.lot?.expiresOn ? day(line.lot.expiresOn) : null, pendingCost: line.unitCost === null })),
    pendingCost: row.receiptLine_receipt.some(line => line.unitCost === null) };
}
/**
 * F2.2 (RN-COM-04, CP-SEG-01): lo que recibe la vendedora. Lista blanca de campos: sin costo, sin documento (es deuda)
 * y sin marca de costo pendiente, aunque el objeto de origen los tenga.
 */
export function sellerReceiptDto(row: ReturnType<typeof dto>) {
  return { id: row.id, supplierId: row.supplierId, supplierName: row.supplierName, reference: row.reference, receivedAt: row.receivedAt, receivedOn: row.receivedOn,
    confirmed: row.confirmed, cancelledAt: row.cancelledAt,
    lines: row.lines.map(line => ({ id: line.id, skuId: line.skuId, code: line.code, name: line.name, unit: line.unit, quantity: line.quantity,
      lotCode: line.lotCode, internalLotCode: line.internalLotCode, expiresOn: line.expiresOn })) };
}
/** RF-VTO-02 (M-06): fecha obligatoria salvo "no vence"; nunca anterior a hoy (fecha del local). Una fecha igual a hoy vale. */
export function assertLineExpiry(type: ExpiryType, expiresOn: string | null, today: string, position: number, name: string): void {
  const where = `Renglón ${position + 1} (${name})`;
  if (expiresOn === null) { if (type !== 'NONE') fail(400, 'EXPIRY_REQUIRED', `${where}: falta la fecha de vencimiento.`); return; }
  if (expiresOn < today) fail(400, 'EXPIRY_PAST', `${where}: la fecha de vencimiento ya pasó.`);
}
/** RF-VTO-02, RT-26: lote interno cuando el envase no trae código. Único porque sale del número del lote. */
export function internalLotCode(receivedOn: string, lotId: bigint): string {
  return `INT-${receivedOn.replaceAll('-', '')}-${String(lotId).padStart(6, '0')}`;
}
const previousDay = (date: string) => new Date(Date.parse(`${date}T00:00:00.000Z`) - 86_400_000).toISOString().slice(0, 10);
/**
 * D-95 (como D-30 en ventas): fecha de recepción según el rol, leído de la base.
 * - Vendedora: hoy, o ayer con motivo. Más atrás, 403.
 * - Administración y superadmin: cualquier fecha igual o anterior a hoy; si no es hoy, con motivo.
 * Nunca futura.
 */
export function receiptDateRule(receivedOn: string, role: string, reason: unknown, today: string): { backdated: boolean } {
  if (receivedOn > today) fail(400, 'FUTURE_RECEIPT', 'La recepción física no puede tener fecha futura.');
  if (receivedOn === today) return { backdated: false };
  if (role === 'SELLER' && receivedOn < previousDay(today)) fail(403, 'RECEIPT_DATE_NOT_ALLOWED', 'Solo podés registrar recepciones de hoy o de ayer. Para otra fecha, pedíselo a administración.');
  if (typeof reason !== 'string' || reason.trim().length < 3 || reason.trim().length > 255) fail(400, 'RECEIPT_DATE_REASON_REQUIRED', 'Ingresá el motivo de la fecha anterior (entre 3 y 255 caracteres).');
  return { backdated: true };
}
/**
 * Inicio y fin (excluido) del día comercial `today` del local, como instantes. El `-03:00` fijo vale porque
 * Argentina no tiene horario de verano; si lo volviera a tener, esto tiene que salir de la misma zona que `businessDate()`.
 */
function localDayBounds(today: string): { gte: Date; lt: Date } {
  const gte = new Date(`${today}T00:00:00.000-03:00`);
  return { gte, lt: new Date(gte.getTime() + 86_400_000) };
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
  const where: Prisma.ReceiptWhereInput = { ...(query.supplierId ? { supplierId: requireId(query.supplierId) } : {}), ...(query.q ? { OR: [{ reference: { contains: query.q } }, { supplier: { person: { name: { contains: query.q } } } }] } : {}),
    ...(query.pendingCost ? { cancelledAt: null, receiptLine_receipt: { some: { unitCost: null } } } : {}) };
  const [rows, total] = await db.$transaction([db.receipt.findMany({ where, include: receiptInclude, orderBy: { id: 'desc' }, skip: (query.page - 1) * query.pageSize, take: query.pageSize }), db.receipt.count({ where })]);
  return { receipts: rows.map(dto), total, page: query.page, pageSize: query.pageSize };
}
/** Lista de proveedores para elegir al recibir (F2.2): solo id y nombre, nunca saldos ni deuda (RN-COM-04). */
export async function supplierOptions(db: PrismaClient) {
  const rows = await db.supplier.findMany({ where: { active: true, person: { active: true, deletedAt: null } }, select: { id: true, person: { select: { name: true } } }, orderBy: [{ person: { name: 'asc' } }, { id: 'asc' }], take: 500 });
  return { suppliers: rows.map(row => ({ id: String(row.id), name: row.person.name })) };
}
/** F2.2 (D-90): lo que registró la persona hoy (fecha del local). A la vendedora, sin costos. */
export async function myReceipts(db: PrismaClient, actor: Actor) {
  const where = { authorId: actor.id, createdAt: localDayBounds(businessDate()) };
  if (actor.role.code === 'SELLER') {
    // Segunda defensa (RN-COM-04): para la vendedora la consulta ni siquiera lee el costo ni el documento.
    const rows = await db.receipt.findMany({ where, include: sellerReceiptInclude, orderBy: { id: 'desc' }, take: 50 });
    return { receipts: rows.map(row => sellerReceiptDto(dto({ ...row, purchaseDocument: null, receiptLine_receipt: row.receiptLine_receipt.map(line => ({ ...line, unitCost: null })) } as ReceiptRow))) };
  }
  const rows = await db.receipt.findMany({ where, include: receiptInclude, orderBy: { id: 'desc' }, take: 50 });
  return { receipts: rows.map(dto) };
}
/** `today` solo se pasa en los tests (para probar un reintento después de medianoche); en uso real, la fecha del local. */
export async function createReceipt(db: PrismaClient, input: ReceiptInput, actor: Actor, today = businessDate()) {
  // D-97 (Agus, 16/11): la recepción no pide motivo; solo si la fecha es anterior a hoy (D-95) y en las correcciones.
  const supplierId = requireId(input.supplierId), reason = validReason(input.reason, false);
  // D-93: el remito es obligatorio salvo que se marque "Vino sin remito"; entonces queda nulo.
  if (input.noReference !== undefined && typeof input.noReference !== 'boolean') fail(400, 'INVALID_RECEIPT', 'Revisá si vino con remito.');
  const reference = input.noReference ? null : typeof input.reference === 'string' ? input.reference.trim() : '';
  if (input.noReference && input.reference !== undefined && input.reference !== null) fail(400, 'REFERENCE_CONFLICT', 'Si vino sin remito, dejá el número vacío.');
  const receivedAt = dateOnly(input.receivedOn);
  if (reference === '' || (reference !== null && reference.length > 191) || !Array.isArray(input.lines) || input.lines.length < 1 || input.lines.length > 100) fail(400, 'INVALID_RECEIPT', 'Ingresá el remito (o marcá que vino sin remito) y entre uno y cien renglones.');
  // Antes de mirar la clave solo se valida lo que nunca cambia con el tiempo (fecha futura). La regla por rol y motivo
  // (D-95) depende del día: va dentro de la operación, después de buscar la clave, para que un reintento después de
  // medianoche devuelva lo ya confirmado en lugar de rechazarlo y terminar en una recepción duplicada (`seguridad`, H-1).
  if (input.receivedOn > today) fail(400, 'FUTURE_RECEIPT', 'La recepción física no puede tener fecha futura.');
  // RN-COM-04: la vendedora no manda costos ni vincula documentos (son deuda). Se rechaza en lugar de ignorarlo.
  if (actor.role.code === 'SELLER') {
    if (input.lines.some(line => line.unitCost !== undefined)) fail(400, 'COST_NOT_ALLOWED', 'El costo lo carga la administración.');
    if (input.purchaseDocumentId !== undefined) fail(400, 'DOCUMENT_NOT_ALLOWED', 'El vínculo con la factura lo hace la administración.');
  }
  // D-89: el costo es opcional también para administración; si falta, el renglón queda pendiente de costo.
  const parsed = input.lines.map(line => ({ ...line, skuIdValue: requireId(line.skuId), cost: line.unitCost === undefined ? null : receiptUnitCost(line.unitCost), expiry: line.expiresOn ? dateOnly(line.expiresOn) : null }));
  for (const line of parsed) if (line.lotCode !== undefined && (typeof line.lotCode !== 'string' || line.lotCode.trim().length > 191)) fail(400, 'INVALID_LOT', 'Revisá el código de lote.');
  const documentId = input.purchaseDocumentId ? requireId(input.purchaseDocumentId) : null;
  // Vincular la factura es deuda: si viene en el alta, pide motivo, como el vínculo posterior (`seguridad`, H-4; D-98).
  if (documentId && !reason) fail(400, 'REASON_REQUIRED', 'Para vincular la factura al registrar la recepción, ingresá un motivo.');
  try { return await runOperation(db, actor, 'receipt.create', input.idempotencyKey, input, async (tx, ctx) => {
    await lockSupplier(tx, supplierId, true);
    await lockSkus(tx, parsed.map(line => line.skuIdValue));
    if (documentId) { await lockDocuments(tx, [documentId]); await assertDocument(tx, documentId, supplierId); }
    // El rol que vale es el de la base (runOperation), no el de la sesión.
    if (ctx.actor.role.code === 'SELLER' && (parsed.some(line => line.cost !== null) || documentId)) fail(400, 'COST_NOT_ALLOWED', 'El costo y la factura los carga la administración.');
    // D-95: la regla de la fecha se vuelve a aplicar con el rol de la base.
    const { backdated } = receiptDateRule(input.receivedOn, ctx.actor.role.code, reason, today);
    const expirySelect = { expiryType: true, nearExpiryDays: true } as const;
    const skus = await tx.sku.findMany({ where: { id: { in: parsed.map(line => line.skuIdValue) } }, include: { product: { include: { category: { select: { ...expirySelect, parent: { select: expirySelect } } } } } } });
    const byId = new Map(skus.map(sku => [String(sku.id), sku]));
    for (const line of parsed) {
      const sku = byId.get(line.skuId);
      if (!sku || !sku.active || sku.deletedAt || !sku.product.active || !sku.tracksStock) fail(409, 'PRODUCT_UNAVAILABLE', 'Uno de los productos no está disponible para recibir mercadería.');
      receiptQuantity(line.quantity, sku!.unit);
    }
    for (const [position, line] of parsed.entries()) {
      const product = byId.get(line.skuId)!.product, levels = categoryLevels(product.category);
      assertLineExpiry(resolveExpiry(product, levels.subcategory, levels.category, 1).type, line.expiresOn ? day(line.expiry!) : null, today, position, product.name);
    }
    const receipt = await tx.receipt.create({ data: { supplierId, authorId: ctx.actor.id, receivedAt, reference, confirmed: true, purchaseDocumentId: documentId, operationKey: ctx.operationKey } });
    await tx.$executeRaw`INSERT INTO Warehouse (name) VALUES ('Depósito principal') ON DUPLICATE KEY UPDATE id=id`;
    const warehouse = await tx.warehouse.findUniqueOrThrow({ where: { name: 'Depósito principal' } });
    for (const [position, line] of parsed.entries()) {
      const sku = byId.get(line.skuId)!;
      // Null expiry is explicit unknown data; no fake lot code or dates.
      const supplierCode = line.lotCode?.trim() || null;
      const created = await tx.lot.create({ data: { skuId: sku.id, origin: 'RECEIPT', supplierCode, expiresOn: line.expiry, receivedOn: receivedAt } });
      const lot = supplierCode ? created : await tx.lot.update({ where: { id: created.id }, data: { internalCode: internalLotCode(input.receivedOn, created.id) } });
      const row = await tx.receiptLine.create({ data: { receiptId: receipt.id, position, skuId: sku.id, quantity: receiptQuantity(line.quantity, sku.unit), unitCost: line.cost, nameSnapshot: sku.product.name, unitSnapshot: sku.unit, lotId: lot.id } });
      await tx.stockMovement.create({ data: { skuId: sku.id, warehouseId: warehouse.id, lotId: lot.id, receiptLineId: row.id, quantity: row.quantity, postedAt: new Date(), originKey: `receipt:${receipt.id}:line:${row.id}` } });
    }
    await tx.auditEvent.create({ data: { actorId: ctx.actor.id, action: 'receipt.created', entity: 'Receipt', entityId: String(receipt.id), reason, changes: { supplierId: input.supplierId, purchaseDocumentId: input.purchaseDocumentId ?? null, reference, receivedOn: input.receivedOn, backdated, withoutReference: reference === null, lines: input.lines.length, pendingCostLines: parsed.filter(line => line.cost === null).length, stockOnly: true } } });
    const full = dto(await tx.receipt.findUniqueOrThrow({ where: { id: receipt.id }, include: receiptInclude }));
    return { receipt: ctx.actor.role.code === 'SELLER' ? sellerReceiptDto(full) : full };
  }, 'receipts.write'); } catch (error) {
    // Solo el índice (proveedor, remito) es un remito repetido; `Lot.internalCode` también es único, pero sale del id del lote.
    const target = String((error as { meta?: { target?: unknown } }).meta?.target ?? '');
    if ((error as { code?: string }).code === 'P2002' && !target.includes('internalCode')) fail(409, 'RECEIPT_REFERENCE_USED', 'Esa referencia de recepción ya está registrada para el proveedor.');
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
    // D-127: con bajas vigentes en sus lotes, la recepción no se anula: primero se anulan las bajas. El SKU ya está
    // bloqueado, así que una baja nueva del mismo lote espera a que esto termine o ya está registrada acá.
    const lotIds = hint!.receiptLine_receipt.map(line => line.lotId).filter((lotId): lotId is bigint => lotId !== null);
    if (lotIds.length && await tx.stockWriteOff.count({ where: { lotId: { in: lotIds }, cancelledAt: null } })) fail(409, 'RECEIPT_HAS_WRITE_OFFS', 'Esa recepción tiene bajas por merma vigentes. Primero anulá las bajas.');
    const movements = await tx.stockMovement.findMany({ where: { receiptLine: { receiptId } } });
    // F2.3 (D-106): si el lote ya se vendió en parte, se compensa del lote solo hasta su saldo (ningún lote queda
    // negativo) y el resto sale sin lote, con NO_STOCK y el lote de origen, para el control de stock (F2.6). El total
    // del SKU queda igual que con la compensación completa.
    for (const movement of movements) {
      const postedAt = new Date(), base = `receipt-cancel:${receiptId}:movement:${movement.id}`;
      const available = movement.lotId === null ? new Prisma.Decimal(0) : Prisma.Decimal.max(await lotBalance(tx, movement.lotId), 0);
      const fromLot = Prisma.Decimal.min(available, movement.quantity), rest = movement.quantity.minus(fromLot);
      if (fromLot.gt(0)) await tx.stockMovement.create({ data: { skuId: movement.skuId, warehouseId: movement.warehouseId, lotId: movement.lotId, receiptLineId: movement.receiptLineId, quantity: fromLot.negated(), postedAt, originKey: base } });
      if (rest.gt(0)) await tx.stockMovement.create({ data: { skuId: movement.skuId, warehouseId: movement.warehouseId, lotId: null, sourceLotId: movement.lotId, warning: 'NO_STOCK', receiptLineId: movement.receiptLineId, quantity: rest.negated(), postedAt, originKey: `${base}:nolot` } });
      if (movement.lotId !== null) await syncLotState(tx, movement.lotId);
    }
    await tx.receipt.update({ where: { id: receiptId }, data: { cancelledAt: new Date() } });
    await tx.auditEvent.create({ data: { actorId: ctx.actor.id, action: 'receipt.cancelled', entity: 'Receipt', entityId: value, reason, changes: { originalReference: before.reference, stockCompensations: movements.map(movement => String(movement.id)), debtUnchanged: true } } });
    return { receipt: dto(await tx.receipt.findUniqueOrThrow({ where: { id: receiptId }, include: receiptInclude })) };
  }, 'procurement.manage');
}

/** D-14 (F2.2): A y S cargan el costo pendiente de un renglón. Solo si está vacío; corregir uno ya cargado es D-92. */
export async function setLineCost(db: PrismaClient, value: string, lineValue: string, input: LineCostInput, actor: Actor) {
  const receiptId = requireId(value), lineId = requireId(lineValue), reason = validReason(input.reason)!, unitCost = receiptUnitCost(input.unitCost);
  return runOperation(db, actor, 'receipt.cost.set', input.idempotencyKey, { id: value, lineId: lineValue, ...input }, async (tx, ctx) => {
    // F2.6: el SKU del renglón se bloquea antes que la recepción, en el mismo orden que la anulación (Sku → Receipt), así
    // una baja del mismo lote que se registra a la vez o ya ve el costo o ya está confirmada al completar las pendientes.
    const lineHint = await tx.receiptLine.findUnique({ where: { id: lineId }, select: { skuId: true } });
    if (lineHint) await tx.$queryRaw`SELECT id FROM Sku WHERE id=${lineHint.skuId} FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM Receipt WHERE id=${receiptId} FOR UPDATE`;
    const receipt = await tx.receipt.findUnique({ where: { id: receiptId } });
    if (!receipt) fail(404, 'RECEIPT_NOT_FOUND', 'Recepción no encontrada.');
    if (receipt!.cancelledAt || !receipt!.confirmed) fail(409, 'RECEIPT_UNAVAILABLE', 'La recepción no está vigente.');
    await tx.$queryRaw`SELECT id FROM ReceiptLine WHERE id=${lineId} FOR UPDATE`;
    const line = await tx.receiptLine.findUnique({ where: { id: lineId } });
    if (!line || line.receiptId !== receiptId) fail(404, 'RECEIPT_LINE_NOT_FOUND', 'Renglón no encontrado en esa recepción.');
    if (line!.unitCost !== null) fail(409, 'COST_ALREADY_SET', 'Ese renglón ya tiene costo. Corregirlo es otro cambio (D-92).');
    await tx.receiptLine.update({ where: { id: lineId }, data: { unitCost } });
    // F2.6 (D-16): las bajas de ese lote que quedaron con costo pendiente se completan con este costo.
    const writeOffsCompleted = line!.lotId === null ? 0 : await completePendingWriteOffCosts(tx, line!.lotId, unitCost);
    await tx.auditEvent.create({ data: { actorId: ctx.actor.id, action: 'receipt.cost.set', entity: 'ReceiptLine', entityId: lineValue, reason, changes: { receiptId: value, from: null, to: unitCost.toString(), stockUnchanged: true, writeOffsCompleted } } });
    return { receipt: dto(await tx.receipt.findUniqueOrThrow({ where: { id: receiptId }, include: receiptInclude })) };
  }, 'receipts.cost');
}

export function prismaReceipts(db: PrismaClient) {
  return { receipts: (query: PageQuery) => listReceipts(db, query), myReceipts: (actor: Actor) => myReceipts(db, actor), supplierOptions: () => supplierOptions(db),
    setLineCost: (id: string, lineId: string, input: LineCostInput, actor: Actor) => setLineCost(db, id, lineId, input, actor), createReceipt: (input: ReceiptInput, actor: Actor) => createReceipt(db, input, actor), linkReceipt: (id: string, input: LinkReceiptInput, actor: Actor) => linkReceipt(db, id, input, actor), cancelReceipt: (id: string, input: MutationInput, actor: Actor) => cancelReceipt(db, id, input, actor) };
}
