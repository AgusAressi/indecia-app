import { Prisma, type PrismaClient } from '@prisma/client';
import { runOperation, type Actor } from '../treasury/operation.js';
import { DomainError, requireId, validReason } from '../treasury/money.js';
import { businessDate } from '../commerce/calculation.js';
import { activeLots, fefoCompare, lotBalance, stockBase, syncLotState, type LotCandidate } from './stock.js';

// F2.6 · Ajuste de stock por conteo (RF-VTO-15, CA-VTO-15, CU-06, `05` AJUSTE_STOCK; D-17, D-113, D-122). Solo A y S
// (`stock.adjust`), con motivo obligatorio y auditoría. Corrige DÓNDE está el stock (qué lote y cuánto) y lo deja igual a
// lo contado: nunca al número de Loguisoft (D-122, punto 4). Nada se borra: cada diferencia es un movimiento nuevo.
//
// Orden de bloqueo: User → Sku (ascendente, todos los del conteo al principio), como la apertura (stock.ts).

type Tx = Prisma.TransactionClient;
type Decimal = Prisma.Decimal;
const Decimal = Prisma.Decimal;
export const MAX_COUNT_LINES = 100;
export interface CountLineInput { skuId: string; lotId?: string; counted: string; reason?: string }
export interface CountInput { lines: CountLineInput[]; reason: string; idempotencyKey: string }

function fail(status: number, code: string, message: string): never { throw new DomainError(status, code, message); }

/** Lo contado: no negativo; entero para unidades, hasta 3 decimales para granel. */
export function countQuantity(value: unknown, unit: string): Decimal {
  if (typeof value !== 'string' || !/^(?:0|[1-9]\d{0,11})(?:\.\d{1,3})?$/.test(value)) fail(400, 'INVALID_COUNT', 'Lo contado tiene que ser un número no negativo, con hasta tres decimales.');
  if (unit !== 'UNIT' && unit !== 'KG') fail(409, 'PRODUCT_UNIT_PENDING', 'Definí si el producto es por unidad o a granel antes de contarlo.');
  const quantity = new Decimal(value as string);
  if (unit === 'UNIT' && !quantity.isInteger()) fail(400, 'INVALID_COUNT', 'Un producto por unidad se cuenta en unidades enteras.');
  return quantity;
}

export interface ProductCountPlan {
  system: Decimal; counted: Decimal; net: Decimal;
  /** Movimiento sin lote que deja el balde en 0 (null si ya estaba en 0). */
  bucketMove: Decimal | null;
  /** Lo que se descuenta de cada lote, en orden FEFO (cantidades negativas). */
  lotMoves: { lotId: bigint; quantity: Decimal }[];
  /** El sobrante que va a un lote nuevo de conteo (null si no hay). */
  surplus: Decimal | null;
}

/**
 * D-17, conteo del producto entero. (1) El balde sin lote vuelve a 0. (2) Los lotes pasan a sumar lo contado: si sobran
 * unidades en los lotes, se descuentan en orden FEFO (primero los que vencen antes, M-03); si faltan, el sobrante va a un
 * lote nuevo desconocido (sin fecha, origen COUNT). El total queda igual a lo contado y los lotes lo explican todo.
 */
export function planProductCount(bucket: Decimal, lots: LotCandidate[], counted: Decimal): ProductCountPlan {
  const withBalance = lots.filter(lot => lot.balance.gt(0)).sort(fefoCompare);
  const inLots = withBalance.reduce((sum, lot) => sum.plus(lot.balance), new Decimal(0));
  const system = inLots.plus(bucket);
  const lotMoves: { lotId: bigint; quantity: Decimal }[] = [];
  let excess = inLots.minus(counted);
  for (const lot of withBalance) {
    if (!excess.gt(0)) break;
    const take = Decimal.min(lot.balance, excess);
    lotMoves.push({ lotId: lot.id, quantity: take.negated() });
    excess = excess.minus(take);
  }
  return { system, counted, net: counted.minus(system), bucketMove: bucket.isZero() ? null : bucket.negated(), lotMoves, surplus: counted.gt(inLots) ? counted.minus(inLots) : null };
}

/** Valida y normaliza el cuerpo fuera de la transacción (sin coerción de tipos). */
export function parseCount(input: CountInput): { lines: { skuId: bigint; lotId: bigint | null; counted: string; reason: string | null }[]; reason: string } {
  const reason = validReason(input.reason)!;
  if (!Array.isArray(input.lines) || input.lines.length < 1 || input.lines.length > MAX_COUNT_LINES) fail(400, 'INVALID_LINES', `Cargá entre 1 y ${MAX_COUNT_LINES} productos contados.`);
  const seen = new Set<string>();
  const lines = input.lines.map(line => {
    if (!line || typeof line !== 'object' || Array.isArray(line) || Object.entries(line).some(([k, v]) => !['skuId', 'lotId', 'counted', 'reason'].includes(k) || typeof v !== 'string')) fail(400, 'INVALID_FIELDS', 'Datos no válidos.');
    const skuId = requireId(line.skuId);
    // Un producto una sola vez por conteo: si no, el segundo renglón contaría sobre lo que dejó el primero.
    if (seen.has(String(skuId))) fail(400, 'DUPLICATE_PRODUCT', 'Cada producto va una sola vez en el conteo.');
    seen.add(String(skuId));
    return { skuId, lotId: line.lotId === undefined ? null : requireId(line.lotId), counted: line.counted, reason: validReason(line.reason, false) };
  });
  return { lines, reason };
}

async function movementSum(tx: Tx, where: Prisma.StockMovementWhereInput): Promise<Decimal> {
  const sum = await tx.stockMovement.aggregate({ where, _sum: { quantity: true } });
  return new Decimal(sum._sum.quantity ?? 0);
}

export async function registerCount(db: PrismaClient, input: CountInput, actor: Actor) {
  const parsed = parseCount(input);
  return runOperation(db, actor, 'stock.count', input.idempotencyKey, input, async (tx, ctx) => {
    // Antes de la apertura (D-103) el stock es `sourceStock` + movimientos y los lotes no lo explican: no hay qué conciliar.
    if (await stockBase(tx) !== 'MOVEMENTS_ONLY') fail(409, 'STOCK_NOT_OPENED', 'Todavía no se cargó la apertura de stock (el conteo inicial). El ajuste por conteo se usa después.');
    const ids = parsed.lines.map(line => line.skuId).sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
    await tx.$queryRaw`SELECT id FROM Sku WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`;
    const skus = new Map((await tx.sku.findMany({ where: { id: { in: ids } }, select: { id: true, code: true, unit: true, tracksStock: true, deletedAt: true } })).map(sku => [String(sku.id), sku]));
    const warehouse = await tx.warehouse.findUniqueOrThrow({ where: { name: 'Depósito principal' } });
    const today = businessDate(), postedAt = new Date();
    const results = [];
    for (const line of parsed.lines) {
      // `revisor` M-3: si un renglón falla, el mensaje dice de qué producto es (mismo código de error; nada se guarda).
      try {
        const sku = skus.get(String(line.skuId));
        if (!sku) fail(404, 'PRODUCT_NOT_FOUND', 'Producto no encontrado.');
        if (sku!.deletedAt || !sku!.tracksStock) fail(409, 'PRODUCT_UNAVAILABLE', 'Ese producto no está vigente o no lleva stock.');
        const counted = countQuantity(line.counted, sku!.unit);
        const reason = line.reason ?? parsed.reason;
        if (line.lotId !== null) {
          // Conteo de un lote concreto: solo ese lote pasa a lo contado.
          const lot = await tx.lot.findUnique({ where: { id: line.lotId }, select: { skuId: true, actionState: true, receiptLine_lot: { select: { receipt: { select: { cancelledAt: true } } } } } });
          if (!lot || lot.skuId !== line.skuId) fail(400, 'LOT_NOT_IN_PRODUCT', 'Ese lote no es de ese producto.');
          if (lot!.actionState === 'WRITTEN_OFF') fail(409, 'LOT_WRITTEN_OFF', 'Ese lote está dado de baja. Contá el producto entero.');
          if (lot!.receiptLine_lot.some(row => row.receipt.cancelledAt !== null)) fail(409, 'LOT_UNAVAILABLE', 'La recepción de ese lote está anulada. Contá el producto entero.');
          const balance = await lotBalance(tx, line.lotId);
          const net = counted.minus(balance);
          const adjustment = await tx.stockAdjustment.create({ data: { skuId: line.skuId, lotId: line.lotId, quantity: net, systemQuantity: balance, countedQuantity: counted, reason, authorId: ctx.actor.id } });
          if (!net.isZero()) {
            await tx.stockMovement.create({ data: { skuId: line.skuId, warehouseId: warehouse.id, lotId: line.lotId, adjustmentId: adjustment.id, quantity: net, postedAt, originKey: `adjustment:${adjustment.id}:lot:${line.lotId}` } });
            await syncLotState(tx, line.lotId);
          }
          await tx.auditEvent.create({ data: { actorId: ctx.actor.id, action: 'stock.adjusted', entity: 'StockAdjustment', entityId: String(adjustment.id), reason, changes: { skuId: String(line.skuId), lotId: String(line.lotId), system: balance.toString(), counted: counted.toString(), net: net.toString() } } });
          results.push({ adjustmentId: String(adjustment.id), skuId: String(line.skuId), lotId: String(line.lotId), system: balance.toString(), counted: counted.toString(), net: net.toString(), countLotId: null as string | null });
          continue;
        }
        // Conteo del producto entero (D-17).
        const bucket = await movementSum(tx, { skuId: line.skuId, lotId: null });
        const lots = await activeLots(tx, line.skuId);
        const total = await movementSum(tx, { skuId: line.skuId });
        const plan = planProductCount(bucket, lots, counted);
        // Defensa: el total tiene que ser lotes activos + balde. Si un lote no activo tuviera saldo, el conteo no lo vería.
        if (!plan.system.eq(total)) fail(409, 'STOCK_INCONSISTENT', 'El stock de ese producto no cierra entre lotes y faltantes. Avisale a Agus antes de contarlo.');
        const adjustment = await tx.stockAdjustment.create({ data: { skuId: line.skuId, quantity: plan.net, systemQuantity: plan.system, countedQuantity: counted, reason, authorId: ctx.actor.id } });
        const base = `adjustment:${adjustment.id}`;
        if (plan.bucketMove) await tx.stockMovement.create({ data: { skuId: line.skuId, warehouseId: warehouse.id, lotId: null, adjustmentId: adjustment.id, quantity: plan.bucketMove, postedAt, originKey: `${base}:nolot` } });
        for (const move of plan.lotMoves) {
          await tx.stockMovement.create({ data: { skuId: line.skuId, warehouseId: warehouse.id, lotId: move.lotId, adjustmentId: adjustment.id, quantity: move.quantity, postedAt, originKey: `${base}:lot:${move.lotId}` } });
          await syncLotState(tx, move.lotId);
        }
        let countLotId: bigint | null = null;
        if (plan.surplus) {
          const lot = await tx.lot.create({ data: { skuId: line.skuId, origin: 'COUNT', expiresOn: null, receivedOn: new Date(`${today}T00:00:00.000Z`), actionState: 'ACTIVE' } });
          countLotId = lot.id;
          await tx.stockMovement.create({ data: { skuId: line.skuId, warehouseId: warehouse.id, lotId: lot.id, adjustmentId: adjustment.id, quantity: plan.surplus, postedAt, originKey: `${base}:lot:${lot.id}` } });
        }
        await tx.auditEvent.create({ data: { actorId: ctx.actor.id, action: 'stock.adjusted', entity: 'StockAdjustment', entityId: String(adjustment.id), reason, changes: { skuId: String(line.skuId), lotId: null, system: plan.system.toString(), counted: counted.toString(), net: plan.net.toString(), withoutLot: bucket.toString(), countLot: countLotId === null ? null : String(countLotId) } } });
        results.push({ adjustmentId: String(adjustment.id), skuId: String(line.skuId), lotId: null as string | null, system: plan.system.toString(), counted: counted.toString(), net: plan.net.toString(), countLotId: countLotId === null ? null : String(countLotId) });
      } catch (error) {
        if (!(error instanceof DomainError)) throw error;
        const product = skus.get(String(line.skuId))?.code ?? String(line.skuId);
        throw new DomainError(error.statusCode, error.code, `Producto ${product}: ${error.message}`);
      }
    }
    return { adjustments: results };
  }, 'stock.adjust');
}

const CONTROL_LIMIT = 500;
/**
 * D-113: el control de stock (A y S). Los productos con el balde sin lote distinto de 0, buscados por movimiento sin lote
 * (`lotId` nulo), no por la advertencia: así entran también los faltantes de D-109, que no llevan NO_STOCK. Con de
 * dónde viene: ventas sin lote, anulaciones de recepciones (D-106), devoluciones a un lote dado de baja (D-105) y ajustes.
 */
export async function stockControl(db: PrismaClient) {
  const opened = await stockBase(db as unknown as Tx) === 'MOVEMENTS_ONLY';
  const buckets = await db.stockMovement.groupBy({ by: ['skuId'], where: { lotId: null }, _sum: { quantity: true }, having: { quantity: { _sum: { not: 0 } } }, orderBy: { skuId: 'asc' }, take: CONTROL_LIMIT });
  if (!buckets.length) return { opened, truncated: false, products: [] };
  const skuIds = buckets.map(row => row.skuId);
  const bySource = async (where: Prisma.StockMovementWhereInput) => new Map((await db.stockMovement.groupBy({ by: ['skuId'], where: { lotId: null, skuId: { in: skuIds }, ...where }, _sum: { quantity: true }, _count: { _all: true } }))
    .map(row => [String(row.skuId), { quantity: new Decimal(row._sum.quantity ?? 0).toString(), count: row._count._all }]));
  const [sales, returns, receipts, adjustments, inLots, skus] = await Promise.all([
    bySource({ saleLineId: { not: null }, quantity: { lt: 0 } }),
    bySource({ warning: 'RETURNED_TO_WRITTEN_OFF' }),
    bySource({ receiptLineId: { not: null } }),
    bySource({ adjustmentId: { not: null } }),
    db.stockMovement.groupBy({ by: ['skuId'], where: { lotId: { not: null }, skuId: { in: skuIds } }, _sum: { quantity: true } }),
    db.sku.findMany({ where: { id: { in: skuIds } }, select: { id: true, code: true, unit: true, product: { select: { name: true } } } }),
  ]);
  const lotTotals = new Map(inLots.map(row => [String(row.skuId), new Decimal(row._sum.quantity ?? 0)]));
  const skuById = new Map(skus.map(sku => [String(sku.id), sku]));
  const empty = { quantity: '0', count: 0 };
  return {
    opened, truncated: buckets.length === CONTROL_LIMIT,
    products: buckets.map(row => {
      const key = String(row.skuId), sku = skuById.get(key)!, withoutLot = new Decimal(row._sum.quantity ?? 0), lots = lotTotals.get(key) ?? new Decimal(0);
      return { skuId: key, productCode: sku.code, productName: sku.product.name, unit: sku.unit, withoutLot: withoutLot.toString(), inLots: lots.toString(), total: lots.plus(withoutLot).toString(),
        sources: { sales: sales.get(key) ?? empty, returnsToWrittenOff: returns.get(key) ?? empty, receiptCancellations: receipts.get(key) ?? empty, adjustments: adjustments.get(key) ?? empty } };
    }),
  };
}
