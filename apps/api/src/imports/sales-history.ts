import { createHash } from 'node:crypto';
import { Prisma, type PrismaClient } from '@prisma/client';

export const HISTORY_SOURCE = 'loguisoft';
const hash = (text: string) => createHash('sha256').update(text).digest('hex');
type Row = Record<string, unknown>;
const object = (value: unknown): value is Row => value !== null && typeof value === 'object' && !Array.isArray(value);
function text(value: unknown, max: number): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) throw new Error('Invalid historical text.');
  return value.trim();
}
function identity(value: unknown): string {
  if (!Number.isSafeInteger(value) || (value as number) <= 0) throw new Error('Invalid historical identity.');
  return String(value);
}
function money(value: unknown): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error('Invalid historical amount.');
  const amount = new Prisma.Decimal(String(value));
  if (amount.isNegative() || amount.decimalPlaces() > 2 || amount.gte('10000000000000000')) throw new Error('Invalid historical amount precision.');
  return amount.toFixed(2);
}
export function sourceDate(value: unknown): string {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(typeof value === 'string' ? value : '');
  if (!match) throw new Error('Invalid historical date.');
  const iso = `${match[3]}-${match[2]}-${match[1]}`;
  const date = new Date(`${iso}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== iso || iso < '1900-01-01') throw new Error('Invalid historical date.');
  return iso;
}

/** Valida cabeceras; nunca inventa renglones, cobros ni relaciones con usuarios. */
export function prepareSalesHistory(input: string) {
  if (Buffer.byteLength(input, 'utf8') > 16 * 1024 * 1024) throw new Error('Historical source exceeds 16 MiB.');
  const data: unknown = JSON.parse(input.replace(/^\uFEFF/, ''));
  if (!object(data) || !Array.isArray(data.ListadoNotaVentas) || !data.ListadoNotaVentas.length || data.ListadoNotaVentas.length > 10000) throw new Error('Invalid historical source.');
  const rows = data.ListadoNotaVentas.map((value: unknown) => {
    if (!object(value)) throw new Error('Invalid historical row.');
    // Esta importación está limitada a la exportación de cabeceras sin productos.
    if (value.DetalleNotaVentaT !== null) throw new Error('Unexpected sale lines: review another import format.');
    if (!((value.EstadoNotaVenta === 1 && value.EstadoNotaVentaNombre === 'FINALIZADO') || (value.EstadoNotaVenta === 3 && value.EstadoNotaVentaNombre === 'ANULADO'))) throw new Error('Unknown historical state.');
    if (!['CONTADO', 'CTA. CTE.'].includes(String(value.FormaDePagoString))) throw new Error('Unknown historical payment condition.');
    const point = text(value.PtoVta, 4), number = text(value.NroComprobante, 8);
    if (!/^\d{4}$/.test(point) || !/^\d{8}$/.test(number)) throw new Error('Invalid historical number.');
    const row = {
      source: HISTORY_SOURCE, sourceId: identity(value.NotaVentaID), businessDate: sourceDate(value.Fecha),
      number: `${point}-${number}`, customerSourceId: identity(value.PersonaID), customerName: text(value.PersonaNombre, 191),
      sellerSourceId: identity(value.VendedorID), sellerName: text(value.VendedorNombre, 191),
      paymentCondition: text(value.FormaDePagoString, 40), cancelled: value.EstadoNotaVenta === 3,
      total: money(value.Total), pendingReported: money(value.RestaCobrar),
    };
    if (new Prisma.Decimal(row.pendingReported).gt(row.total)) throw new Error('Historical pending exceeds total.');
    return { ...row, sourceHash: hash(JSON.stringify(row)) };
  });
  if (new Set(rows.map(row => row.sourceId)).size !== rows.length || new Set(rows.map(row => row.number)).size !== rows.length) throw new Error('Repeated historical identity or number.');
  const sum = (cancelled: boolean) => rows.filter(row => row.cancelled === cancelled).reduce((total, row) => total.plus(row.total), new Prisma.Decimal(0)).toFixed(2);
  const confirmedTotal = sum(false), cancelledTotal = sum(true);
  if (money(data.Sumatoria) !== confirmedTotal) throw new Error('Historical declared total does not match finalized sales.');
  const dates = rows.map(row => row.businessDate).sort();
  return { rows, summary: {
    checksum: hash(input), records: rows.length, confirmed: rows.filter(row => !row.cancelled).length,
    cancelled: rows.filter(row => row.cancelled).length, from: dates[0]!, to: dates[dates.length - 1]!,
    confirmedTotal, cancelledTotal, allTotal: new Prisma.Decimal(confirmedTotal).plus(cancelledTotal).toFixed(2),
    missingLineDetails: rows.length, stockMovements: 0, financialMovements: 0, createdUsers: 0,
  } };
}

/** Repetible y atómica: jamás sobreescribe una cabecera existente diferente. */
export async function importSalesHistory(db: PrismaClient, input: string, expectedChecksum: string) {
  const plan = prepareSalesHistory(input);
  if (plan.summary.checksum !== expectedChecksum) throw new Error('Source differs from reviewed checksum.');
  return db.$transaction(async tx => {
    const existing = await tx.historicalSale.findMany({ where: { source: HISTORY_SOURCE, sourceId: { in: plan.rows.map(row => BigInt(row.sourceId)) } }, select: { sourceId: true, sourceHash: true } });
    const lookup = new Map(existing.map(row => [String(row.sourceId), row.sourceHash]));
    if (plan.rows.some(row => lookup.has(row.sourceId) && lookup.get(row.sourceId) !== row.sourceHash)) throw new Error('Historical identity conflicts with an existing record.');
    const fresh = plan.rows.filter(row => !lookup.has(row.sourceId));
    if (fresh.length) await tx.historicalSale.createMany({ data: fresh.map(row => ({ ...row, sourceId: BigInt(row.sourceId), customerSourceId: BigInt(row.customerSourceId), sellerSourceId: BigInt(row.sellerSourceId), businessDate: new Date(`${row.businessDate}T00:00:00.000Z`) })) });
    return { ...plan.summary, inserted: fresh.length, unchanged: existing.length };
  }, { isolationLevel: 'Serializable', timeout: 30000 });
}
