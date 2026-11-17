import { Prisma } from '@prisma/client';
import { DomainError } from '../treasury/money.js';
import { dateStatus, resolveExpiry } from './expiry.js';
import { categoryLevels, generalNearDays } from './expiry-store.js';
import { businessDate } from '../commerce/calculation.js';

// F2.3 · Stock por lote y FEFO (RF-VTO-08, RF-VTO-09, RN-VTO-01, RN-VTO-03, RF-VEN-05; `04` M-03; D-102 a D-105).
//
// Concurrencia y orden de bloqueo (plan, sección 5): el lote NO se bloquea por separado. Todo lo que lee o mueve el saldo
// de un lote lo hace con su SKU bloqueado (`SELECT … FROM Sku … FOR UPDATE`, por id ascendente), así que dos operaciones
// del mismo producto se serializan y la segunda ve el saldo que dejó la primera. Órdenes vigentes:
// - venta: User → cuentas → Shift → Person/Customer → Sku (ascendente); los lotes se leen después, sin bloquearlos;
// - recepción y su anulación: User → Person/Supplier → Sku → documentos;
// - anulación de venta: User → … → Sku (commerce/corrections.ts);
// - apertura, ajuste (F2.6) y venta importada (MIG-11): User → Sku.
// Nadie bloquea Sku y después cuentas o turnos: no hay ciclos.

type Tx = Prisma.TransactionClient;
type Decimal = Prisma.Decimal;
const Decimal = Prisma.Decimal;
export type StockWarning = 'NEAR' | 'EXPIRED' | 'NO_STOCK' | 'RETURNED_TO_WRITTEN_OFF';
export type LotState = 'ACTIVE' | 'EXHAUSTED' | 'WRITTEN_OFF';
export interface LotCandidate { id: bigint; expiresOn: string | null; receivedOn: string | null; balance: Decimal }
export interface FefoTake { lotId: bigint | null; quantity: Decimal; warning: StockWarning | null }

const day = (value: Date | null) => value ? value.toISOString().slice(0, 10) : null;

/**
 * Orden FEFO (M-03, decisión de Agus I-22):
 * 1. los lotes sin fecha primero, del más viejo al más nuevo (fecha de recepción; sin fecha de recepción, primero);
 * 2. después, por fecha de vencimiento ascendente;
 * 3. a igual vencimiento, por fecha de recepción ascendente;
 * 4. por último, por id del lote.
 */
export function fefoCompare(a: LotCandidate, b: LotCandidate): number {
  if ((a.expiresOn === null) !== (b.expiresOn === null)) return a.expiresOn === null ? -1 : 1;
  if (a.expiresOn !== b.expiresOn) return a.expiresOn! < b.expiresOn! ? -1 : 1;
  const ra = a.receivedOn ?? '', rb = b.receivedOn ?? '';
  if (ra !== rb) return ra < rb ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Advertencia por lote descontado (RF-VTO-09): vencido o vence pronto según la fecha del comprobante. Sin fecha, ninguna. */
export function lotWarning(expiresOn: string | null, saleDate: string, nearDays: number | null): StockWarning | null {
  // D-121: un producto "no vence" (sin umbral) no avisa al vender, ni siquiera "vencido" si el lote tiene una fecha pasada
  // (coherente con D-119 en la revisión diaria).
  if (nearDays === null) return null;
  const status = dateStatus(expiresOn, saleDate, nearDays);
  return status === 'EXPIRED' ? 'EXPIRED' : status === 'NEAR' ? 'NEAR' : null;
}

/**
 * Plan FEFO puro: qué se descuenta de cada lote y cuánto falta. Los lotes deben venir con saldo > 0. El faltante no
 * inventa un lote: queda sin lote con NO_STOCK (M-03, RF-VEN-05).
 */
/**
 * D-109: `shortageWarning` false para un producto sin apertura propia; el faltante se registra igual, sin el aviso.
 */
export function planFefo(lots: LotCandidate[], quantity: Decimal, saleDate: string, nearDays: number | null, shortageWarning = true): FefoTake[] {
  if (!quantity.gt(0)) return [];
  const takes: FefoTake[] = [];
  let remaining = new Decimal(quantity);
  for (const lot of [...lots].filter(candidate => candidate.balance.gt(0)).sort(fefoCompare)) {
    if (!remaining.gt(0)) break;
    const take = Decimal.min(lot.balance, remaining);
    takes.push({ lotId: lot.id, quantity: take, warning: lotWarning(lot.expiresOn, saleDate, nearDays) });
    remaining = remaining.minus(take);
  }
  if (remaining.gt(0)) takes.push({ lotId: null, quantity: remaining, warning: shortageWarning ? 'NO_STOCK' : null });
  return takes;
}

/** Lotes ACTIVE del SKU con su saldo (> 0). Se llama con el SKU ya bloqueado. */
export async function activeLots(tx: Tx, skuId: bigint): Promise<LotCandidate[]> {
  const lots = await tx.lot.findMany({ where: { skuId, actionState: 'ACTIVE' }, select: { id: true, expiresOn: true, receivedOn: true }, take: 1000 });
  if (!lots.length) return [];
  const sums = await tx.stockMovement.groupBy({ by: ['lotId'], where: { lotId: { in: lots.map(lot => lot.id) } }, _sum: { quantity: true } });
  const balance = new Map(sums.map(row => [String(row.lotId), row._sum.quantity ?? new Decimal(0)]));
  return lots.map(lot => ({ id: lot.id, expiresOn: day(lot.expiresOn), receivedOn: day(lot.receivedOn), balance: new Decimal(balance.get(String(lot.id)) ?? 0) }))
    .filter(lot => lot.balance.gt(0));
}

/** Saldo de un lote (suma de sus movimientos). */
export async function lotBalance(tx: Tx, lotId: bigint): Promise<Decimal> {
  const sum = await tx.stockMovement.aggregate({ where: { lotId }, _sum: { quantity: true } });
  return new Decimal(sum._sum.quantity ?? 0);
}

/** Pone el estado del lote según su saldo, sin tocar WRITTEN_OFF (D-105). Misma transacción que el movimiento. */
export async function syncLotState(tx: Tx, lotId: bigint): Promise<void> {
  const lot = await tx.lot.findUniqueOrThrow({ where: { id: lotId }, select: { actionState: true } });
  if (lot.actionState === 'WRITTEN_OFF') return;
  const next: LotState = (await lotBalance(tx, lotId)).gt(0) ? 'ACTIVE' : 'EXHAUSTED';
  if (next !== lot.actionState) await tx.lot.update({ where: { id: lotId }, data: { actionState: next } });
}

/**
 * D-109 y D-112: SKU con base de stock, es decir, con apertura propia (al menos una línea del conteo, D-111) o con al
 * menos un lote recibido. Solo los que no tienen ninguna base quedan sin el aviso NO_STOCK.
 */
export async function skusWithStockBase(tx: Tx, skuIds: bigint[]): Promise<Set<string>> {
  if (!skuIds.length) return new Set();
  const [openings, lots] = await Promise.all([
    tx.stockOpening.findMany({ where: { skuId: { in: skuIds } }, select: { skuId: true }, distinct: ['skuId'] }),
    tx.lot.findMany({ where: { skuId: { in: skuIds }, origin: 'RECEIPT' }, select: { skuId: true }, distinct: ['skuId'] }),
  ]);
  return new Set([...openings, ...lots].map(row => String(row.skuId)));
}

/** Umbral de "vence pronto" que vale para cada SKU (F2.1). null = "no vence" (D-87). */
export async function nearDaysBySku(tx: Tx, skuIds: bigint[]): Promise<Map<string, number | null>> {
  const level = { expiryType: true, nearExpiryDays: true } as const;
  const rows = await tx.sku.findMany({ where: { id: { in: skuIds } }, select: { id: true, product: { select: { ...level, category: { select: { ...level, parent: { select: level } } } } } } });
  const general = await generalNearDays(tx);
  return new Map(rows.map(row => { const levels = categoryLevels(row.product.category); return [String(row.id), resolveExpiry(row.product, levels.subcategory, levels.category, general).nearDays]; }));
}

/**
 * Descuenta por FEFO dentro de la transacción de la venta (o de la venta importada, MIG-11). El SKU tiene que estar
 * bloqueado. Crea un movimiento por lote (y uno sin lote por el faltante) y deja el estado de cada lote al día.
 */
export async function allocateFefo(tx: Tx, input: { skuId: bigint; warehouseId: bigint; quantity: Decimal; saleDate: string; nearDays: number | null; originKey: string; saleLineId: bigint; postedAt: Date; hasOpening: boolean }): Promise<FefoTake[]> {
  const takes = planFefo(await activeLots(tx, input.skuId), input.quantity, input.saleDate, input.nearDays, input.hasOpening);
  for (const take of takes) {
    await tx.stockMovement.create({ data: { skuId: input.skuId, warehouseId: input.warehouseId, lotId: take.lotId, saleLineId: input.saleLineId, quantity: take.quantity.negated(), postedAt: input.postedAt, warning: take.warning, originKey: `${input.originKey}:${take.lotId === null ? 'nolot' : `lot:${take.lotId}`}` } });
    if (take.lotId !== null) await syncLotState(tx, take.lotId);
  }
  return takes;
}

/**
 * Compensa movimientos (anulación de una venta): cada unidad vuelve a su lote, y el lote se reactiva si estaba agotado.
 * Si el lote está dado de baja, no se reactiva (D-105): la compensación queda sin lote, con RETURNED_TO_WRITTEN_OFF y el
 * lote de origen, para el control de stock de F2.6. El SKU tiene que estar bloqueado.
 */
export async function compensateMovements(tx: Tx, movements: { id: bigint; skuId: bigint; warehouseId: bigint; lotId: bigint | null; saleLineId: bigint | null; quantity: Decimal }[], originPrefix: string, postedAt: Date): Promise<void> {
  const touched = new Set<bigint>();
  for (const movement of movements) {
    const lot = movement.lotId === null ? null : await tx.lot.findUniqueOrThrow({ where: { id: movement.lotId }, select: { actionState: true, receiptLine_lot: { select: { receipt: { select: { cancelledAt: true } } } } } });
    // Tampoco vuelve a un lote cuya recepción se anuló (D-106; `seguridad` B-2): ese lote no tiene que volver a venderse.
    const writtenOff = lot?.actionState === 'WRITTEN_OFF' || !!lot?.receiptLine_lot.some(line => line.receipt.cancelledAt !== null);
    await tx.stockMovement.create({ data: { skuId: movement.skuId, warehouseId: movement.warehouseId, lotId: writtenOff ? null : movement.lotId, sourceLotId: writtenOff ? movement.lotId : null,
      warning: writtenOff ? 'RETURNED_TO_WRITTEN_OFF' : null, saleLineId: movement.saleLineId, quantity: movement.quantity.negated(), postedAt, originKey: `${originPrefix}:movement:${movement.id}` } });
    if (movement.lotId !== null && !writtenOff) touched.add(movement.lotId);
  }
  for (const lotId of touched) await syncLotState(tx, lotId);
}

/**
 * D-103: base del stock de cada SKU. Antes de la apertura (no hay ninguna `StockOpening`), `sourceStock` + movimientos,
 * como hasta ahora. Desde la apertura, solo los movimientos: `sourceStock` es evidencia de origen y deja de sumarse
 * (INV-02: nunca dos veces); un SKU no contado arranca en 0.
 */
export async function stockBase(tx: Tx): Promise<'SOURCE_STOCK' | 'MOVEMENTS_ONLY'> {
  return (await tx.stockOpening.findFirst({ select: { id: true } })) ? 'MOVEMENTS_ONLY' : 'SOURCE_STOCK';
}
export async function stockOf(tx: Tx, skus: { id: bigint; sourceStock: Decimal | null }[]): Promise<Map<string, Decimal>> {
  if (!skus.length) return new Map();
  const base = await stockBase(tx);
  const sums = await tx.stockMovement.groupBy({ by: ['skuId'], where: { skuId: { in: skus.map(sku => sku.id) } }, _sum: { quantity: true } });
  const moved = new Map(sums.map(row => [String(row.skuId), new Decimal((row._sum.quantity ?? 0).toString())]));
  return new Map(skus.map(sku => [String(sku.id), (base === 'SOURCE_STOCK' ? new Decimal((sku.sourceStock ?? 0).toString()) : new Decimal(0)).plus(moved.get(String(sku.id)) ?? 0)]));
}

/** Cantidad del conteo: entera para unidades, hasta 3 decimales para granel; nunca negativa (D-102). */
export function openingQuantity(value: unknown, unit: string): Decimal {
  if (typeof value !== 'string' || !/^(?:0|[1-9]\d{0,11})(?:\.\d{1,3})?$/.test(value)) throw new DomainError(400, 'INVALID_OPENING_QUANTITY', 'El conteo tiene que ser un número no negativo, con hasta tres decimales.');
  const quantity = new Decimal(value);
  if (unit === 'UNIT' && !quantity.isInteger()) throw new DomainError(400, 'INVALID_OPENING_QUANTITY', 'Un producto por unidad se cuenta en unidades enteras.');
  if (unit !== 'UNIT' && unit !== 'KG') throw new DomainError(409, 'PRODUCT_UNIT_PENDING', 'Definí si el producto es por unidad o a granel antes de cargar su apertura.');
  return quantity;
}

/**
 * D-102 (INV-02): apertura de stock de un SKU a partir del conteo de la dueña. Idempotente por `sourceKey`. Crea la
 * `StockOpening` y, si la cantidad es mayor que 0, un lote de apertura sin fecha (desconocido, RN-VTO-01) con su
 * movimiento. Con 0, el SKU queda inicializado sin lote. El SKU tiene que estar bloqueado. Lo usa F3.7.
 */
export async function openStock(tx: Tx, input: { skuId: bigint; quantity: string; cutoff: Date; sourceKey: string; warehouseId: bigint }): Promise<{ openingId: bigint; lotId: bigint | null; created: boolean }> {
  // Bloquea el SKU acá mismo, para no depender de quien la llame (`revisor` M5).
  await tx.$queryRaw`SELECT id FROM Sku WHERE id=${input.skuId} FOR UPDATE`;
  const existing = await tx.stockOpening.findUnique({ where: { sourceKey: input.sourceKey }, include: { stockMovement_opening: { select: { lotId: true } } } });
  if (existing) {
    if (existing.skuId !== input.skuId) throw new DomainError(409, 'OPENING_KEY_CONFLICT', 'Ese renglón del conteo ya se usó para otro producto.');
    return { openingId: existing.id, lotId: existing.stockMovement_opening[0]?.lotId ?? null, created: false };
  }
  const sku = await tx.sku.findUniqueOrThrow({ where: { id: input.skuId }, select: { unit: true } });
  const quantity = openingQuantity(input.quantity, sku.unit);
  const opening = await tx.stockOpening.create({ data: { skuId: input.skuId, warehouseId: input.warehouseId, quantity, cutoff: input.cutoff, sourceKey: input.sourceKey } });
  if (quantity.isZero()) return { openingId: opening.id, lotId: null, created: true };
  const lot = await tx.lot.create({ data: { skuId: input.skuId, origin: 'OPENING', expiresOn: null, receivedOn: new Date(`${businessDate(input.cutoff)}T00:00:00.000Z`), actionState: 'ACTIVE' } });
  await tx.stockMovement.create({ data: { skuId: input.skuId, warehouseId: input.warehouseId, lotId: lot.id, openingId: opening.id, quantity, postedAt: input.cutoff, originKey: `opening:${opening.id}` } });
  return { openingId: opening.id, lotId: lot.id, created: true };
}
