import { Prisma, type PrismaClient } from '@prisma/client';
import { runOperation, type Actor } from '../treasury/operation.js';
import { DomainError, requireId, validReason } from '../treasury/money.js';
import { businessDate } from '../commerce/calculation.js';
import { lotBalance, syncLotState } from './stock.js';

// F2.6 · Baja por merma (RF-VTO-10, CA-VTO-10, `05` BAJA_MERMA, `08` §4.2 "Registrar baja por merma: ◐ V, ✔ A S"; D-16,
// D-122). La registran los tres roles; la vendedora nunca manda ni recibe el costo (S-ARQ-03, RN-COM-04, CP-SEG-01): el
// costo lo pone siempre el servidor y la respuesta se arma con lista blanca según el rol de la base. Una baja no se borra:
// administración la anula con un movimiento compensatorio y motivo (RNF-05).
//
// Orden de bloqueo (el de F2.3): User → Sku → StockWriteOff. El lote no se bloquea por separado (su saldo se lee con el
// SKU bloqueado). La carga del costo pendiente (receipts.ts) bloquea Sku → Receipt, como la anulación de la recepción:
// nadie bloquea Receipt y después Sku, así que no hay ciclos.

type Tx = Prisma.TransactionClient;
type Decimal = Prisma.Decimal;
const Decimal = Prisma.Decimal;
export type WriteOffReason = 'EXPIRED' | 'BROKEN';
export const WRITE_OFF_REASONS: readonly WriteOffReason[] = ['EXPIRED', 'BROKEN'];
export interface WriteOffInput { lotId: string; quantity: string; reason: string; note?: string; idempotencyKey: string }
export interface CancelWriteOffInput { reason: string; idempotencyKey: string }

function fail(status: number, code: string, message: string): never { throw new DomainError(status, code, message); }
const day = (value: Date) => value.toISOString().slice(0, 10);
const dateOf = (value: string) => new Date(`${value}T00:00:00.000Z`);

/** Cantidad de la baja: mayor que 0; entera para unidades, hasta 3 decimales para granel. */
export function writeOffQuantity(value: unknown, unit: string): Decimal {
  if (typeof value !== 'string' || !/^(?:0|[1-9]\d{0,11})(?:\.\d{1,3})?$/.test(value)) fail(400, 'INVALID_QUANTITY', 'Ingresá una cantidad mayor que 0, con hasta tres decimales.');
  const quantity = new Decimal(value as string);
  if (!quantity.gt(0)) fail(400, 'INVALID_QUANTITY', 'Ingresá una cantidad mayor que 0.');
  if (unit !== 'UNIT' && unit !== 'KG') fail(409, 'PRODUCT_UNIT_PENDING', 'Definí si el producto es por unidad o a granel antes de darlo de baja.');
  if (unit === 'UNIT' && !quantity.isInteger()) fail(400, 'INVALID_QUANTITY', 'Un producto por unidad se da de baja en unidades enteras.');
  return quantity;
}

/**
 * D-16 y D-126: el costo de la baja.
 * - Lote de una recepción: el costo de su renglón.
 * - Lote de apertura (stock migrado): el `sourceCost` del SKU.
 * - Lote del sobrante de un conteo (COUNT, D-17): el último costo de recepción del producto; si no hay, el `sourceCost`.
 * Sin costo: pendiente (null); se completa al cargar el del renglón o, A y S, en la misma baja (D-126).
 * El total se redondea a 2 decimales, medio hacia arriba (D-128): es una medición de pérdida, no un cobro.
 */
export function writeOffCost(origin: string, receiptCost: Decimal | null, sourceCost: Decimal | null, quantity: Decimal, lastReceiptCost: Decimal | null = null): { unitCost: Decimal | null; totalCost: Decimal | null } {
  const unitCost = origin === 'RECEIPT' ? receiptCost : origin === 'COUNT' ? lastReceiptCost ?? sourceCost : sourceCost;
  if (unitCost === null) return { unitCost: null, totalCost: null };
  return { unitCost: new Decimal(unitCost), totalCost: writeOffTotal(quantity, unitCost) };
}

/** Cantidad × costo, a 2 decimales medio hacia arriba (D-128). Si no entra en la columna (16 enteros), 400 (`seguridad`). */
export function writeOffTotal(quantity: Decimal, unitCost: Decimal): Decimal {
  const total = quantity.times(unitCost).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  if (total.abs().gte('1e16')) fail(400, 'INVALID_COST', 'El costo total de la baja es demasiado grande. Revisá el costo.');
  return total;
}

type WriteOffRow = Prisma.StockWriteOffGetPayload<{ include: { lot: { select: { actionState: true } } } }>;
/** Lista blanca por rol (CP-SEG-01): la vendedora no recibe ningún campo de costo. */
export function writeOffDto(row: WriteOffRow, role: string) {
  const base = { id: String(row.id), lotId: String(row.lotId), skuId: String(row.skuId), quantity: row.quantity.toString(), reason: row.reason as WriteOffReason,
    businessDate: day(row.businessDate), lotState: row.lot.actionState, cancelled: row.cancelledAt !== null };
  if (role === 'SELLER') return base;
  return { ...base, unitCost: row.unitCost?.toString() ?? null, totalCost: row.totalCost?.toString() ?? null, costPending: row.unitCost === null };
}

/** D-126: el último costo de recepción del producto (recepción vigente, con costo cargado), o null. */
export async function lastReceiptCost(tx: Tx, skuId: bigint): Promise<Decimal | null> {
  const line = await tx.receiptLine.findFirst({ where: { skuId, unitCost: { not: null }, receipt: { cancelledAt: null, confirmed: true } }, orderBy: [{ receipt: { receivedAt: 'desc' } }, { id: 'desc' }], select: { unitCost: true } });
  return line?.unitCost ?? null;
}

async function lockSku(tx: Tx, skuId: bigint): Promise<void> {
  await tx.$queryRaw`SELECT id FROM Sku WHERE id=${skuId} FOR UPDATE`;
}

export async function registerWriteOff(db: PrismaClient, input: WriteOffInput, actor: Actor) {
  const lotId = requireId(input.lotId);
  if (!WRITE_OFF_REASONS.includes(input.reason as WriteOffReason)) fail(400, 'INVALID_REASON', 'Elegí el motivo: vencido o roto.');
  const note = validReason(input.note, false);
  return runOperation(db, actor, 'stock.writeoff', input.idempotencyKey, input, async (tx, ctx) => {
    const hint = await tx.lot.findUnique({ where: { id: lotId }, select: { skuId: true } });
    if (!hint) fail(404, 'LOT_NOT_FOUND', 'Lote no encontrado.');
    await lockSku(tx, hint!.skuId);
    const lot = await tx.lot.findUniqueOrThrow({ where: { id: lotId }, include: { sku: { select: { unit: true, sourceCost: true, tracksStock: true, deletedAt: true } }, receiptLine_lot: { select: { unitCost: true, receipt: { select: { cancelledAt: true } } } } } });
    if (lot.sku.deletedAt || !lot.sku.tracksStock) fail(409, 'PRODUCT_UNAVAILABLE', 'Ese producto no está vigente o no lleva stock.');
    if (lot.actionState === 'WRITTEN_OFF') fail(409, 'LOT_WRITTEN_OFF', 'Ese lote ya está dado de baja.');
    if (lot.receiptLine_lot.some(line => line.receipt.cancelledAt !== null)) fail(409, 'LOT_UNAVAILABLE', 'La recepción de ese lote está anulada.');
    const quantity = writeOffQuantity(input.quantity, lot.sku.unit);
    const balance = await lotBalance(tx, lotId);
    if (quantity.gt(balance)) fail(409, 'WRITE_OFF_EXCEEDS_BALANCE', `El lote tiene ${balance.toString()}. No se puede dar de baja más que eso.`);
    const cost = writeOffCost(lot.origin, lot.receiptLine_lot[0]?.unitCost ?? null, lot.sku.sourceCost, quantity, lot.origin === 'COUNT' ? await lastReceiptCost(tx, lot.skuId) : null);
    const today = businessDate();
    const writeOff = await tx.stockWriteOff.create({ data: { skuId: lot.skuId, lotId, quantity, reason: input.reason, unitCost: cost.unitCost, totalCost: cost.totalCost, businessDate: dateOf(today), note, authorId: ctx.actor.id } });
    const warehouse = await tx.warehouse.findUniqueOrThrow({ where: { name: 'Depósito principal' } });
    await tx.stockMovement.create({ data: { skuId: lot.skuId, warehouseId: warehouse.id, lotId, writeOffId: writeOff.id, quantity: quantity.negated(), postedAt: new Date(), originKey: `write-off:${writeOff.id}` } });
    // Si la baja deja el lote en 0, queda dado de baja: sale del FEFO y no se reactiva con anulaciones (D-105). Si queda
    // saldo, el lote sigue activo con lo que queda.
    if (balance.minus(quantity).isZero()) await tx.lot.update({ where: { id: lotId }, data: { actionState: 'WRITTEN_OFF' } });
    else await syncLotState(tx, lotId);
    // Auditoría sin el costo ni la observación (texto libre): qué lote, cuánto, por qué y si quedó con costo pendiente.
    await tx.auditEvent.create({ data: { actorId: ctx.actor.id, action: 'stock.write_off', entity: 'StockWriteOff', entityId: String(writeOff.id), changes: { lotId: String(lotId), quantity: quantity.toString(), reason: input.reason, costPending: cost.unitCost === null } } });
    const row = await tx.stockWriteOff.findUniqueOrThrow({ where: { id: writeOff.id }, include: { lot: { select: { actionState: true } } } });
    return { writeOff: writeOffDto(row, ctx.actor.role.code) };
  }, 'stock.writeoff');
}

/**
 * Anula una baja (A y S): un movimiento compensatorio por la misma cantidad, con motivo; la baja queda con quién, cuándo
 * y por qué (RNF-05). Las unidades vuelven al lote y el lote se reactiva si recupera saldo, porque la baja fue un error.
 * Si la recepción del lote se anuló, vuelven sin lote (RETURNED_TO_WRITTEN_OFF), como en D-105 y D-106.
 */
export async function cancelWriteOff(db: PrismaClient, value: string, input: CancelWriteOffInput, actor: Actor) {
  const writeOffId = requireId(value);
  const reason = validReason(input.reason)!;
  return runOperation(db, actor, 'stock.writeoff.cancel', input.idempotencyKey, { id: value, ...input }, async (tx, ctx) => {
    const hint = await tx.stockWriteOff.findUnique({ where: { id: writeOffId }, select: { skuId: true } });
    if (!hint) fail(404, 'WRITE_OFF_NOT_FOUND', 'Baja no encontrada.');
    await lockSku(tx, hint!.skuId);
    await tx.$queryRaw`SELECT id FROM StockWriteOff WHERE id=${writeOffId} FOR UPDATE`;
    const writeOff = await tx.stockWriteOff.findUniqueOrThrow({ where: { id: writeOffId }, include: { lot: { select: { receiptLine_lot: { select: { receipt: { select: { cancelledAt: true } } } } } } } });
    if (writeOff.cancelledAt) fail(409, 'WRITE_OFF_ALREADY_CANCELLED', 'Esa baja ya está anulada.');
    const receiptCancelled = writeOff.lot.receiptLine_lot.some(line => line.receipt.cancelledAt !== null);
    const warehouse = await tx.warehouse.findUniqueOrThrow({ where: { name: 'Depósito principal' } });
    await tx.stockMovement.create({ data: { skuId: writeOff.skuId, warehouseId: warehouse.id, writeOffId, quantity: writeOff.quantity,
      lotId: receiptCancelled ? null : writeOff.lotId, sourceLotId: receiptCancelled ? writeOff.lotId : null, warning: receiptCancelled ? 'RETURNED_TO_WRITTEN_OFF' : null,
      postedAt: new Date(), originKey: `write-off:${writeOffId}:cancel` } });
    if (!receiptCancelled) {
      const balance = await lotBalance(tx, writeOff.lotId);
      await tx.lot.update({ where: { id: writeOff.lotId }, data: { actionState: balance.gt(0) ? 'ACTIVE' : 'EXHAUSTED' } });
    }
    await tx.stockWriteOff.update({ where: { id: writeOffId }, data: { cancelledAt: new Date(), cancelReason: reason, cancelledById: ctx.actor.id } });
    await tx.auditEvent.create({ data: { actorId: ctx.actor.id, action: 'stock.write_off.cancelled', entity: 'StockWriteOff', entityId: value, reason, changes: { lotId: String(writeOff.lotId), quantity: writeOff.quantity.toString(), returnedToLot: !receiptCancelled } } });
    const row = await tx.stockWriteOff.findUniqueOrThrow({ where: { id: writeOffId }, include: { lot: { select: { actionState: true } } } });
    return { writeOff: writeOffDto(row, ctx.actor.role.code) };
  }, 'stock.adjust');
}

export interface WriteOffCostInput { unitCost: string; reason: string; idempotencyKey: string }
/** Costo unitario: no negativo, hasta 6 decimales (como el de la recepción). */
export function writeOffUnitCost(value: unknown): Decimal {
  if (typeof value !== 'string' || !/^(?:0|[1-9]\d{0,11})(?:\.\d{1,6})?$/.test(value)) fail(400, 'INVALID_COST', 'Ingresá un costo no negativo con hasta seis decimales.');
  return new Decimal(value as string);
}

/**
 * D-126: A y S completan el costo de una baja que quedó pendiente, con motivo y auditoría. Solo si está pendiente y no
 * anulada; corregir un costo ya cargado no entra (como D-92 en la recepción). D-132: solo lotes de conteo y de apertura.
 */
export async function setWriteOffCost(db: PrismaClient, value: string, input: WriteOffCostInput, actor: Actor) {
  const writeOffId = requireId(value);
  const reason = validReason(input.reason)!;
  const unitCost = writeOffUnitCost(input.unitCost);
  return runOperation(db, actor, 'stock.writeoff.cost', input.idempotencyKey, { id: value, ...input }, async (tx, ctx) => {
    const hint = await tx.stockWriteOff.findUnique({ where: { id: writeOffId }, select: { skuId: true } });
    if (!hint) fail(404, 'WRITE_OFF_NOT_FOUND', 'Baja no encontrada.');
    await lockSku(tx, hint!.skuId);
    await tx.$queryRaw`SELECT id FROM StockWriteOff WHERE id=${writeOffId} FOR UPDATE`;
    const writeOff = await tx.stockWriteOff.findUniqueOrThrow({ where: { id: writeOffId } });
    if (writeOff.cancelledAt) fail(409, 'WRITE_OFF_ALREADY_CANCELLED', 'Esa baja está anulada.');
    if (writeOff.unitCost !== null) fail(409, 'WRITE_OFF_COST_SET', 'Esa baja ya tiene costo.');
    // D-132: a mano solo en lotes de conteo y de apertura; en un lote de recepción el costo viene del renglón (D-16).
    const lot = await tx.lot.findUniqueOrThrow({ where: { id: writeOff.lotId }, select: { origin: true } });
    // Lista blanca (`seguridad`): un origen nuevo (por ejemplo, de una importación) no queda habilitado sin decidirlo.
    if (lot.origin !== 'COUNT' && lot.origin !== 'OPENING') fail(409, 'WRITE_OFF_COST_FROM_RECEIPT', 'El costo de esta baja se completa al cargar el costo de su recepción.');
    const totalCost = writeOffTotal(writeOff.quantity, unitCost);
    await tx.stockWriteOff.update({ where: { id: writeOffId }, data: { unitCost, totalCost } });
    await tx.auditEvent.create({ data: { actorId: ctx.actor.id, action: 'stock.write_off.cost.set', entity: 'StockWriteOff', entityId: value, reason, changes: { from: null, to: unitCost.toString(), totalCost: totalCost.toString() } } });
    const row = await tx.stockWriteOff.findUniqueOrThrow({ where: { id: writeOffId }, include: { lot: { select: { actionState: true } } } });
    return { writeOff: writeOffDto(row, ctx.actor.role.code) };
  }, 'stock.adjust');
}

/**
 * D-16: al cargar el costo pendiente de un renglón de recepción (F2.2), se completan en la misma transacción las bajas
 * de su lote que quedaron con costo pendiente. Quien la llama ya bloqueó el SKU (setLineCost lo bloquea antes que la
 * recepción): así una baja que se registra al mismo tiempo o ya ve el costo nuevo o ya está confirmada acá.
 */
export async function completePendingWriteOffCosts(tx: Tx, lotId: bigint, unitCost: Decimal): Promise<number> {
  const pending = await tx.stockWriteOff.findMany({ where: { lotId, unitCost: null }, select: { id: true, quantity: true } });
  for (const row of pending) {
    await tx.stockWriteOff.update({ where: { id: row.id }, data: { unitCost, totalCost: writeOffTotal(row.quantity, unitCost) } });
  }
  return pending.length;
}

/** Mes `AAAA-MM` válido → primer día y primer día del mes siguiente (fechas comerciales). */
export function monthRange(month: string): { from: string; to: string } {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (!match) fail(400, 'INVALID_MONTH', 'Elegí un mes válido.');
  const year = Number(match![1]), index = Number(match![2]);
  const next = index === 12 ? `${year + 1}-01` : `${year}-${String(index + 1).padStart(2, '0')}`;
  return { from: `${month}-01`, to: `${next}-01` };
}

const REPORT_LIMIT = 2000;
/** CA-VTO-10: informe mensual de pérdida (A y S, con costos). Las anuladas se listan aparte y no suman. */
export async function writeOffReport(db: PrismaClient, month: string) {
  const range = monthRange(month);
  const rows = await db.stockWriteOff.findMany({ where: { businessDate: { gte: dateOf(range.from), lt: dateOf(range.to) } }, orderBy: [{ businessDate: 'asc' }, { id: 'asc' }], take: REPORT_LIMIT,
    include: { lot: { select: { supplierCode: true, internalCode: true, expiresOn: true, origin: true } }, sku: { select: { code: true, unit: true, product: { select: { name: true } } } }, author: { select: { login: true, person: { select: { name: true } } } } } });
  // Los totales se calculan en la base, sin el tope del listado (`seguridad`): si el listado se corta, los totales no.
  const inMonth = { businessDate: { gte: dateOf(range.from), lt: dateOf(range.to) }, cancelledAt: null };
  const [sums, pendingCount] = await Promise.all([
    db.stockWriteOff.groupBy({ by: ['reason'], where: { ...inMonth, totalCost: { not: null } }, _sum: { totalCost: true } }),
    db.stockWriteOff.count({ where: { ...inMonth, unitCost: null } }),
  ]);
  const totals: Record<WriteOffReason, Decimal> = { EXPIRED: new Decimal(0), BROKEN: new Decimal(0) };
  for (const row of sums) totals[row.reason as WriteOffReason] = new Decimal(row._sum.totalCost ?? 0);
  return {
    month, truncated: rows.length === REPORT_LIMIT,
    totals: { EXPIRED: totals.EXPIRED.toFixed(2), BROKEN: totals.BROKEN.toFixed(2), all: totals.EXPIRED.plus(totals.BROKEN).toFixed(2) },
    pendingCostCount: pendingCount,
    writeOffs: rows.map(row => ({ id: String(row.id), businessDate: day(row.businessDate), productName: row.sku.product.name, productCode: row.sku.code, unit: row.sku.unit,
      lotId: String(row.lotId), lotCode: row.lot.supplierCode ?? row.lot.internalCode, expiresOn: row.lot.expiresOn ? day(row.lot.expiresOn) : null,
      quantity: row.quantity.toString(), reason: row.reason, unitCost: row.unitCost?.toString() ?? null, totalCost: row.totalCost?.toString() ?? null,
      costPending: row.unitCost === null, costFromReceipt: row.lot.origin === 'RECEIPT', author: row.author.person?.name ?? row.author.login, note: row.note, cancelled: row.cancelledAt !== null, cancelReason: row.cancelReason })),
  };
}
