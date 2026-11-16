import { Prisma, type PrismaClient } from '@prisma/client';
import { CommerceError, businessDate, cents } from './calculation.js';
import type { Actor, SalesQuery } from './types.js';

function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value && value >= '1000-01-01';
}
const MAX_PERIOD_DAYS = 366;
/** D-52: filtros que la búsqueda exacta puede ignorar (la web usa los mismos nombres en `ignoredFiltersText`). */
type SalesFilterName = 'customer' | 'seller' | 'state';
/** Punto de venta de las ventas del sistema (D-34). */
export const SYSTEM_POINT_OF_SALE = '0002';
/** Punto de venta del histórico de Loguisoft: uno solo, confirmado por Agus en el local (385 ventas). */
export const ARCHIVE_POINT_OF_SALE = '0001';
/**
 * D-44: "1234", "2-1234" y "0002-00001234" son el mismo comprobante. Completa con ceros y, si falta, usa el punto de venta
 * dado (la pantalla repite esta regla y los puntos de venta en `exactSaleNumber` y `salesPointOfSale`, apps/web/src/features/sales/salesPresentation.ts). Devuelve null si no tiene la forma de un número de comprobante (entonces solo vale la búsqueda parcial con período).
 */
export function normalizeSaleNumber(value: string | undefined, pointOfSale: string): string | null {
  const match = /^(?:(\d{1,4})-)?(\d{1,8})$/.exec(value?.trim() ?? '');
  if (!match) return null;
  return `${(match[1] ?? pointOfSale).padStart(4, '0')}-${match[2]!.padStart(8, '0')}`;
}
/** Los filtros del navegador nunca pueden ampliar el alcance del vendedor. */
export function salesScope(query: SalesQuery, actor: Actor, today = businessDate()) {
  if ((query.from && !validDate(query.from)) || (query.to && !validDate(query.to)) || (query.from && query.to && query.from > query.to)) throw new CommerceError(400, 'INVALID_SALES_PERIOD', 'Revisá el período de consulta.');
  if (actor.role.code === 'SELLER' && query.source === 'archive') throw new CommerceError(403, 'FORBIDDEN', 'El histórico externo es exclusivo de administración.');
  // D-36: administración consulta siempre un período acotado (hasta un año), así los totales nunca recorren toda la tabla.
  if (actor.role.code !== 'SELLER') {
    // D-44: sin período, solo la coincidencia exacta de un comprobante, sobre el índice único de Sale.number o, en el
    // histórico, de HistoricalSale (source, number). Sin punto de venta: 0002 en el sistema y 0001 en el histórico.
    const source = query.source ?? 'system';
    const exactNumber = !query.from && !query.to ? normalizeSaleNumber(query.number, source === 'archive' ? ARCHIVE_POINT_OF_SALE : SYSTEM_POINT_OF_SALE) : null;
    // D-52: la búsqueda exacta ignora los demás filtros (cliente, vendedor, estado), así el comprobante aparece igual.
    // Solo es para administración: la vendedora nunca llega acá y sigue con su alcance (lo suyo de hoy).
    if (exactNumber) {
      const ignoredFilters: SalesFilterName[] = [...(query.customer?.trim() ? ['customer' as const] : []), ...(query.seller?.trim() ? ['seller' as const] : []), ...(query.state && query.state !== 'all' ? ['state' as const] : [])];
      return { ...query, number: undefined, customer: undefined, seller: undefined, exactNumber, ignoredFilters, source, state: 'all' as const, ownSellerId: undefined };
    }
    if (!query.from || !query.to) throw new CommerceError(400, 'SALES_PERIOD_REQUIRED', 'Elegí el período de consulta (desde y hasta). Sin período solo se busca un número de comprobante completo, por ejemplo 0002-00001234 o 1234.');
    const days = (Date.parse(`${query.to}T00:00:00Z`) - Date.parse(`${query.from}T00:00:00Z`)) / 86400000;
    // Las dos puntas cuentan: un año bisiesto completo son 366 días; uno más ya es demasiado.
    if (days + 1 > MAX_PERIOD_DAYS) throw new CommerceError(400, 'SALES_PERIOD_TOO_LONG', 'El período de consulta puede ser de hasta un año.');
  }
  return { ...query, exactNumber: undefined as string | undefined, ignoredFilters: [] as SalesFilterName[], source: query.source ?? 'system', state: query.state ?? 'all',
    ...(actor.role.code === 'SELLER' ? { from: today, to: today, ownSellerId: actor.id } : { ownSellerId: undefined }),
  };
}
// LIKE literal: %, _ y el carácter de escape no se interpretan como comodines.
const like = (value: string) => `%${value.replace(/[!%_]/g, match => `!${match}`)}%`;
type Totals = { records: bigint; activeCount: bigint; cancelledCount: bigint; activeTotal: Prisma.Decimal; cancelledTotal: Prisma.Decimal; pendingTotal: Prisma.Decimal };

/** Conteo y totales de toda la consulta, en la misma instantánea que la página. */
export async function readSales(db: PrismaClient, query: SalesQuery, actor: Actor) {
  const scope = salesScope(query, actor);
  const archive = scope.source === 'archive';
  const clauses: Prisma.Sql[] = archive ? [Prisma.sql`s.source='loguisoft'`] : [Prisma.sql`s.status='CONFIRMED'`];
  const cancelled = archive ? Prisma.sql`s.cancelled` : Prisma.sql`(s.cancelledAt IS NOT NULL)`;
  // SELLER consulta lo registrado por él hoy, aun con fecha de comprobante anterior.
  if (scope.ownSellerId !== undefined) {
    const start = new Date(`${scope.from}T03:00:00.000Z`);
    clauses.push(Prisma.sql`s.createdAt>=${start}`, Prisma.sql`s.createdAt<${new Date(start.getTime()+86400000)}`);
  } else {
    if (scope.from) clauses.push(Prisma.sql`s.businessDate>=${new Date(`${scope.from}T00:00:00.000Z`)}`);
    if (scope.to) clauses.push(Prisma.sql`s.businessDate<=${new Date(`${scope.to}T00:00:00.000Z`)}`);
  }
  if (scope.ownSellerId !== undefined) clauses.push(Prisma.sql`s.sellerId=${scope.ownSellerId}`);
  if (scope.state !== 'all') clauses.push(scope.state === 'cancelled' ? Prisma.sql`${cancelled}=TRUE` : Prisma.sql`${cancelled}=FALSE`);
  if (scope.exactNumber) clauses.push(Prisma.sql`s.number=${scope.exactNumber}`);
  if (scope.number?.trim()) clauses.push(Prisma.sql`s.number LIKE ${like(scope.number.trim())} ESCAPE '!'`);
  if (scope.customer?.trim()) clauses.push(archive ? Prisma.sql`s.customerName LIKE ${like(scope.customer.trim())} ESCAPE '!'` : Prisma.sql`COALESCE(p.name,'Consumidor final') LIKE ${like(scope.customer.trim())} ESCAPE '!'`);
  if (scope.seller?.trim()) clauses.push(archive ? Prisma.sql`s.sellerName LIKE ${like(scope.seller.trim())} ESCAPE '!'` : Prisma.sql`COALESCE(sp.name,u.login) LIKE ${like(scope.seller.trim())} ESCAPE '!'`);
  const table = archive ? Prisma.sql`HistoricalSale s` : Prisma.sql`Sale s LEFT JOIN Customer c ON c.id=s.customerId LEFT JOIN Person p ON p.id=c.personId JOIN User u ON u.id=s.sellerId LEFT JOIN Person sp ON sp.id=u.personId`;
  // Las asignaciones revertidas no cuentan como pagos vigentes.
  const paid = Prisma.sql`COALESCE((SELECT SUM(pa.amount) FROM Collectible co JOIN PaymentAllocation pa ON pa.collectibleId=co.id JOIN PaymentReceipt pr ON pr.id=pa.receiptId WHERE co.saleId=s.id AND pr.reversedAt IS NULL),0)`;
  const pending = archive ? Prisma.sql`s.pendingReported` : Prisma.sql`(s.total-${paid})`;
  const where = Prisma.join(clauses, ' AND ');
  const ordering = archive ? Prisma.sql`s.businessDate DESC,s.number DESC,s.id DESC` : Prisma.sql`s.businessDate DESC,s.id DESC`;
  return db.$transaction(async tx => {
    const totals = await tx.$queryRaw<Totals[]>(Prisma.sql`SELECT COUNT(*) AS records, COALESCE(SUM(NOT ${cancelled}),0) AS activeCount, COALESCE(SUM(${cancelled}),0) AS cancelledCount, COALESCE(SUM(IF(${cancelled},0,s.total)),0) AS activeTotal, COALESCE(SUM(IF(${cancelled},s.total,0)),0) AS cancelledTotal, COALESCE(SUM(IF(${cancelled},0,${pending})),0) AS pendingTotal FROM ${table} WHERE ${where}`);
    const ids = await tx.$queryRaw<{ id: bigint }[]>(Prisma.sql`SELECT s.id FROM ${table} WHERE ${where} ORDER BY ${ordering} LIMIT ${query.pageSize} OFFSET ${(query.page - 1) * query.pageSize}`);
    const wanted = ids.map(row => row.id);
    const sales = archive
      ? (await tx.historicalSale.findMany({ where: { id: { in: wanted } }, orderBy: [{ businessDate: 'desc' }, { number: 'desc' }, { id: 'desc' }] })).map(row => ({ id: String(row.id), source: 'archive', sourceId: String(row.sourceId), number: row.number, businessDate: row.businessDate.toISOString().slice(0, 10), customerName: row.customerName, sellerName: row.sellerName, paymentCondition: row.paymentCondition, total: cents(row.total), pending: row.cancelled ? '0.00' : cents(row.pendingReported), cancelled: row.cancelled, readOnly: true, hasLineDetails: false }))
      : (await tx.sale.findMany({ where: { id: { in: wanted } }, orderBy: [{ businessDate: 'desc' }, { id: 'desc' }], include: { ticket: { select: { saleId: true } }, customer: { include: { person: true } }, seller: { include: { person: true } }, saleLine_sale: { include: { stockMovement_saleLine: { where: { originKey: { startsWith: 'sale:' } }, orderBy: { id: 'asc' }, select: { quantity: true, warning: true, lotId: true, lot: { select: { supplierCode: true, internalCode: true, expiresOn: true, origin: true } } } } } }, collectible_sale: { include: { paymentAllocation_collectible: { where: { receipt: { reversedAt: null } } } } } } })).map(row => {
        const paidAmount = row.collectible_sale?.paymentAllocation_collectible.reduce((sum, allocation) => sum.plus(allocation.amount), new Prisma.Decimal(0)) ?? new Prisma.Decimal(0);
        return { id: String(row.id), source: 'system', hasTicket: !!row.ticket, number: row.number, businessDate: row.businessDate.toISOString().slice(0, 10), createdAt: row.createdAt.toISOString(), customerId: row.customerId ? String(row.customerId) : null, customerName: row.customer?.person.name ?? 'Consumidor final', sellerId: String(row.sellerId), sellerName: row.seller.person?.name ?? row.seller.login, shiftId: String(row.shiftId), total: cents(row.total), paid: cents(paidAmount), pending: row.cancelledAt ? '0.00' : cents(row.total.minus(paidAmount)), cancelled: row.cancelledAt !== null, cancelledAt: row.cancelledAt?.toISOString() ?? null, readOnly: false, hasLineDetails: true,
          lines: row.saleLine_sale.map(line => ({ skuId: String(line.skuId), name: line.nameSnapshot, unit: line.unitSnapshot, quantity: line.quantity.toString(), unitPrice: line.unitPrice.toString(), netAmount: line.netAmount.toFixed(), discountAmount: line.quantity.mul(line.unitPrice).minus(line.netAmount).toFixed(),
            // F2.3 (RF-VTO-09): de qué lote salió y con qué advertencia. El código del lote no es sensible (D-104).
            // hasLot y origin distinguen un lote de apertura (sin código ni fecha) de una venta anterior a F2.3 o de un faltante.
            lots: line.stockMovement_saleLine.map(movement => ({ hasLot: movement.lotId !== null, origin: movement.lot?.origin ?? null, lotCode: movement.lot?.supplierCode ?? movement.lot?.internalCode ?? null, expiresOn: movement.lot?.expiresOn?.toISOString().slice(0, 10) ?? null, quantity: movement.quantity.negated().toString(), warning: movement.warning })) })),
        };
      });
    const result = totals[0]!;
    return { sales, total: Number(result.records), page: query.page, pageSize: query.pageSize, source: scope.source, ...(scope.ignoredFilters.length ? { ignoredFilters: scope.ignoredFilters } : {}),
      summary: { activeCount: Number(result.activeCount), cancelledCount: Number(result.cancelledCount), activeTotal: cents(result.activeTotal), cancelledTotal: cents(result.cancelledTotal), pendingTotal: cents(result.pendingTotal) },
    };
  }, { isolationLevel: 'RepeatableRead' });
}
