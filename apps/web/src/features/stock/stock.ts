import type { AuditedChange } from '../settings/discountSettingsApi';
import { quantityWithUnit, type LotState, type StockUnit } from '../lots/lots';
import { salesDate, salesMoney } from '../sales/salesPresentation';

/**
 * F2.6 (RF-VTO-10, RF-VTO-15, CA-VTO-10, CA-VTO-15, D-16, D-17, D-113, D-122): presentación de la baja por merma, del
 * informe de pérdida, del control de stock y del ajuste por conteo, y armado de los cuerpos que se mandan. El costo, el
 * saldo, la diferencia del conteo y los totales del informe los calcula la API; acá solo se valida lo que se escribe
 * (para avisar antes de mandar) y se decide cómo mostrar la respuesta. La vendedora nunca ve costos (RN-COM-04).
 */
export type WriteOffReason = 'EXPIRED' | 'BROKEN';
export const WRITE_OFF_REASONS: readonly WriteOffReason[] = ['EXPIRED', 'BROKEN'];
export const WRITE_OFF_REASON_LABELS: Record<WriteOffReason, string> = { EXPIRED: 'Vencido', BROKEN: 'Roto' };

/** `stock.writeoff`: los tres roles registran bajas. `stock.adjust`: A y S (anular, informe, control y conteo). */
export const WRITE_OFF_PERMISSION = 'stock.writeoff';
export const ADJUST_PERMISSION = 'stock.adjust';
export const canWriteOff = (permissions: readonly string[]) => permissions.includes(WRITE_OFF_PERMISSION);
export const canAdjustStock = (permissions: readonly string[]) => permissions.includes(ADJUST_PERMISSION);
/** Solo quien tiene `stock.adjust` (A y S) ve el costo de una baja. El servidor tampoco se lo manda a la vendedora. */
export const canSeeWriteOffCost = canAdjustStock;

/** Lo que devuelve `POST /stock/write-offs`. Los campos de costo solo llegan a A y S. */
export type WriteOff = {
  id: string; lotId: string; skuId: string; quantity: string; reason: WriteOffReason; businessDate: string; lotState: LotState; cancelled: boolean;
  unitCost?: string | null; totalCost?: string | null; costPending?: boolean;
};
/** `GET /stock/write-offs?month=` (A y S). */
export type WriteOffReportRow = {
  id: string; businessDate: string; productName: string; productCode: string; unit: StockUnit; lotId: string; lotCode: string | null; expiresOn: string | null;
  quantity: string; reason: WriteOffReason; unitCost: string | null; totalCost: string | null; costPending: boolean; author: string; note: string | null;
  cancelled: boolean; cancelReason: string | null;
  /** D-132: lote de una recepción; su costo pendiente se completa desde la recepción, no a mano. */
  costFromReceipt?: boolean;
};
export type WriteOffReport = {
  month: string; truncated: boolean; totals: { EXPIRED: string; BROKEN: string; all: string }; pendingCostCount: number; writeOffs: WriteOffReportRow[];
};
/** `GET /stock/control` (A y S): el balde sin lote por producto (D-113). */
export type SourceCount = { quantity: string; count: number };
export type ControlProduct = {
  skuId: string; productCode: string; productName: string; unit: StockUnit; withoutLot: string; inLots: string; total: string;
  sources: { sales: SourceCount; returnsToWrittenOff: SourceCount; receiptCancellations: SourceCount; adjustments: SourceCount };
};
export type StockControl = { opened: boolean; truncated: boolean; products: ControlProduct[] };
/** `POST /stock/counts`: un ajuste por renglón. */
export type CountAdjustment = { adjustmentId: string; skuId: string; lotId: string | null; system: string; counted: string; net: string; countLotId: string | null };

// ---- Cantidades (sin pasar por float) ----

/** Lo que escribió la persona: sin espacios, con coma o punto decimal y sin ceros a la izquierda. */
export function normalizeQuantity(raw: string): string {
  return raw.trim().replace(',', '.').replace(/^0+(?=\d)/, '');
}
const QUANTITY = /^(?:0|[1-9]\d{0,11})(?:\.\d{1,3})?$/;
/** Decimal en milésimas (bigint), para comparar sin float. null si no es un número con hasta 3 decimales significativos. */
export function toMilli(value: string): bigint | null {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value.trim());
  if (!match) return null;
  const fraction = match[3] ?? '';
  if (/[1-9]/.test(fraction.slice(3))) return null;
  const milli = BigInt(match[2]!) * 1000n + BigInt(fraction.slice(0, 3).padEnd(3, '0'));
  return match[1] ? -milli : milli;
}
const hasDecimals = (value: string) => /\.\d*[1-9]/.test(value);
export const positive = (value: string) => (toMilli(value) ?? 0n) > 0n;

export type QuantityCheck = { value: string; error: null } | { value: null; error: string };
/**
 * Cantidad de la baja: mayor que 0, como máximo el saldo del lote, entera para unidades y hasta 3 decimales para granel.
 * Con la unidad desconocida (`PENDING`: la tarea de vencimientos no la trae) solo se controla el formato y el saldo; el
 * servidor decide.
 */
export function checkWriteOffQuantity(raw: string, unit: StockUnit, balance: string): QuantityCheck {
  const value = normalizeQuantity(raw);
  if (!value) return { value: null, error: 'Ingresá la cantidad a dar de baja.' };
  if (!QUANTITY.test(value)) return { value: null, error: 'Ingresá una cantidad mayor que 0, con hasta tres decimales.' };
  if (!positive(value)) return { value: null, error: 'La cantidad tiene que ser mayor que 0.' };
  if (unit === 'UNIT' && hasDecimals(value)) return { value: null, error: 'Este producto es por unidad: ingresá unidades enteras.' };
  const max = toMilli(balance);
  if (max !== null && toMilli(value)! > max) return { value: null, error: `El lote tiene ${quantityWithUnit(balance, unit)}. No se puede dar de baja más que eso.` };
  return { value, error: null };
}
/** Lo contado: 0 o más; entero para unidades, hasta 3 decimales para granel. Sin unidad definida no se puede contar. */
export function checkCountQuantity(raw: string, unit: StockUnit): QuantityCheck {
  const value = normalizeQuantity(raw);
  if (!value) return { value: null, error: 'Ingresá lo que contaste (0 si no hay ninguno).' };
  if (unit === 'PENDING') return { value: null, error: 'El producto todavía no tiene definido si es por unidad o a granel. Definilo antes de contarlo.' };
  if (!QUANTITY.test(value)) return { value: null, error: 'Ingresá un número de 0 en adelante, con hasta tres decimales.' };
  if (unit === 'UNIT' && hasDecimals(value)) return { value: null, error: 'Este producto es por unidad: contá unidades enteras.' };
  return { value, error: null };
}

/** Motivo obligatorio (anular, conteo): entre 3 y 255 caracteres, como valida la API (REASON_REQUIRED). */
export function reasonError(reason: string): string | null {
  const length = reason.trim().length;
  if (length < 3) return 'Escribí el motivo con al menos 3 caracteres.';
  if (length > 255) return 'El motivo puede tener hasta 255 caracteres.';
  return null;
}
/** Observación opcional de la baja: hasta 255 caracteres. */
export function noteError(note: string): string | null {
  return note.trim().length > 255 ? 'La observación puede tener hasta 255 caracteres.' : null;
}

// ---- Cuerpos (un reintento reenvía el mismo objeto, con la misma clave) ----

/**
 * "Dar de baja": solo el lote, la cantidad, el motivo, la observación (si hay) y la clave. Nunca el costo: lo pone el
 * servidor (D-16) y un campo de más da 400 (CP-SEG-01). Todos los valores son texto.
 */
export function writeOffChange(input: { lotId: string; quantity: string; reason: WriteOffReason; note: string }, key: string): AuditedChange {
  const body: Record<string, unknown> = { lotId: input.lotId, quantity: input.quantity, reason: input.reason };
  const note = input.note.trim();
  if (note) body.note = note;
  body.idempotencyKey = key;
  return { method: 'POST', path: '/stock/write-offs', body };
}
export function cancelWriteOffChange(id: string, reason: string, key: string): AuditedChange {
  return { method: 'POST', path: `/stock/write-offs/${encodeURIComponent(id)}/cancel`, body: { reason: reason.trim(), idempotencyKey: key } };
}
/**
 * D-126: costo unitario de una baja con costo pendiente (A y S). En pesos, no negativo, hasta 6 decimales, como valida la
 * API (INVALID_COST). Se acepta coma decimal y el signo "$"; no se pasa por float.
 */
export function checkUnitCost(raw: string): { value: string; error: null } | { value: null; error: string } {
  const value = raw.trim().replace(/^\$\s*/, '').replace(',', '.').replace(/^0+(?=\d)/, '');
  if (!value) return { value: null, error: 'Ingresá el costo unitario.' };
  if (!/^(?:0|[1-9]\d{0,11})(?:\.\d{1,6})?$/.test(value)) return { value: null, error: 'Ingresá un costo de 0 en adelante, con hasta seis decimales y sin separador de miles.' };
  return { value, error: null };
}
/** "Cargar costo": solo el costo unitario, el motivo y la clave. El total lo calcula el servidor. */
export function writeOffCostChange(id: string, unitCost: string, reason: string, key: string): AuditedChange {
  return { method: 'POST', path: `/stock/write-offs/${encodeURIComponent(id)}/cost`, body: { unitCost, reason: reason.trim(), idempotencyKey: key } };
}
export type CountLine = { skuId: string; lotId?: string | null; counted: string };
export const MAX_COUNT_LINES = 100;
/** Ajuste por conteo: renglones con el producto, el lote (si se contó uno) y lo contado; un motivo general obligatorio. */
export function countChange(lines: readonly CountLine[], reason: string, key: string): AuditedChange {
  return { method: 'POST', path: '/stock/counts', body: {
    lines: lines.map(line => line.lotId ? { skuId: line.skuId, lotId: line.lotId, counted: line.counted } : { skuId: line.skuId, counted: line.counted }),
    reason: reason.trim(), idempotencyKey: key,
  } };
}

// ---- Baja: resultado ----

/**
 * Aviso después de dar de baja. El costo solo se menciona si `showCost` (A y S) y vino en la respuesta: aunque la
 * respuesta de la vendedora trajera algo de más, no llega a la pantalla (RN-COM-04, CP-SEG-01).
 */
export function writeOffDoneText(writeOff: WriteOff, lot: { code: string; unit: StockUnit }, showCost: boolean): string {
  const reason = WRITE_OFF_REASON_LABELS[writeOff.reason] ?? 'el motivo elegido';
  let text = `Baja registrada: ${quantityWithUnit(writeOff.quantity, lot.unit)} del lote ${lot.code} por ${reason.toLocaleLowerCase('es-AR')}.`;
  if (writeOff.lotState === 'WRITTEN_OFF') text += ' El lote quedó dado de baja y ya no se vende.';
  if (showCost) {
    if (writeOff.costPending === true) text += ' Costo pendiente: se completa con el costo de la recepción o con "Cargar costo" en Pérdida por mermas.';
    else if (typeof writeOff.totalCost === 'string') text += ` Pérdida: ${salesMoney(writeOff.totalCost)}.`;
  }
  return text;
}

// ---- Informe de pérdida ----

/** Mes comercial actual `AAAA-MM`, a partir de la fecha del local. */
export const monthOf = (today: string) => today.slice(0, 7);
export const isMonth = (value: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export function monthLabel(month: string): string {
  if (!isMonth(month)) return month;
  return `${MONTHS[Number(month.slice(5, 7)) - 1]} de ${month.slice(0, 4)}`;
}
export type ReportRowView = {
  id: string; date: string; product: string; lot: string; quantity: string; reason: string; cost: string; author: string;
  note: string | null; cancelled: boolean; cancelReason: string | null; costPending: boolean;
  /** D-132: "Cargar costo" a mano solo en bajas pendientes de lotes de conteo o de apertura. */
  canSetCost: boolean;
};
/** Fila del informe, con la cantidad y su unidad (u. / kg). */
export function reportRow(row: WriteOffReportRow): ReportRowView {
  return {
    id: row.id, date: salesDate(row.businessDate), product: `${row.productName} (${row.productCode})`,
    lot: row.lotCode ?? 'Sin código', quantity: quantityWithUnit(row.quantity, row.unit === 'UNIT' || row.unit === 'KG' ? row.unit : 'PENDING'), reason: WRITE_OFF_REASON_LABELS[row.reason] ?? 'Otro',
    cost: row.costPending || row.totalCost === null ? 'Pendiente' : salesMoney(row.totalCost), author: row.author,
    note: row.note, cancelled: row.cancelled, cancelReason: row.cancelReason, costPending: row.costPending || row.totalCost === null,
    canSetCost: !row.cancelled && (row.costPending || row.totalCost === null) && row.costFromReceipt !== true,
  };
}
/** CA-VTO-10: las bajas con costo suman; las de costo pendiente van aparte y sin sumar (los totales los manda la API). */
export function splitReport(rows: readonly WriteOffReportRow[]): { withCost: ReportRowView[]; pending: ReportRowView[] } {
  const views = rows.map(reportRow);
  return { withCost: views.filter(row => !row.costPending), pending: views.filter(row => row.costPending) };
}
export function pendingCostText(count: number): string {
  if (count === 1) return '1 baja con costo pendiente: no suma al total hasta que se cargue su costo (con su recepción o con "Cargar costo").';
  return `${count} bajas con costo pendiente: no suman al total hasta que se cargue su costo (con su recepción o con "Cargar costo").`;
}

// ---- Control de stock y conteo ----

/** Cantidad con signo (− U+2212 y +) y unidad. */
export function signedQuantity(value: string, unit: StockUnit): string {
  const milli = toMilli(value);
  if (milli === null) return quantityWithUnit(value, unit);
  if (milli === 0n) return quantityWithUnit('0', unit);
  return `${milli < 0n ? '−' : '+'}${quantityWithUnit(value.replace(/^-/, ''), unit)}`;
}
/** El balde sin lote: negativo = los lotes muestran más de lo que hay; positivo = hay unidades fuera de los lotes. */
export function withoutLotHint(value: string): string {
  const milli = toMilli(value) ?? 0n;
  if (milli < 0n) return 'Faltante: los lotes muestran más de lo que hay';
  if (milli > 0n) return 'Sobrante: hay unidades que no están en ningún lote';
  return 'Sin diferencia';
}
const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
/** De dónde viene el balde (D-113). Solo los orígenes con movimientos. */
export function sourceTexts(product: ControlProduct): string[] {
  const { sales, receiptCancellations, returnsToWrittenOff, adjustments } = product.sources;
  const texts: string[] = [];
  const add = (source: SourceCount, one: string, many: string) => { if (source.count > 0) texts.push(`${plural(source.count, one, many)} (${signedQuantity(source.quantity, product.unit)})`); };
  add(sales, 'venta sin lote', 'ventas sin lote');
  add(receiptCancellations, 'anulación de recepción con unidades ya descontadas', 'anulaciones de recepciones con unidades ya descontadas');
  add(returnsToWrittenOff, 'devolución a un lote dado de baja', 'devoluciones a lotes dados de baja');
  add(adjustments, 'ajuste anterior', 'ajustes anteriores');
  return texts;
}
/** Diferencia del conteo que devolvió la API. */
export function differenceText(net: string, unit: StockUnit): string {
  return (toMilli(net) ?? 0n) === 0n ? 'Sin diferencia' : signedQuantity(net, unit);
}
export type CountRow = { key: string; skuId: string; code: string; name: string; unit: StockUnit; counted: string };
/** Conteo de varios productos: entre 1 y 100 renglones, cada producto una vez y cada cantidad válida. */
export function checkCountRows(rows: readonly CountRow[]): { lines: CountLine[]; error: null } | { lines: null; error: string } {
  if (rows.length === 0) return { lines: null, error: 'Agregá al menos un producto contado.' };
  if (rows.length > MAX_COUNT_LINES) return { lines: null, error: `Se pueden contar hasta ${MAX_COUNT_LINES} productos por vez.` };
  const seen = new Set<string>(), lines: CountLine[] = [];
  for (const row of rows) {
    if (seen.has(row.skuId)) return { lines: null, error: `${row.name} está dos veces. Dejá un solo renglón por producto.` };
    seen.add(row.skuId);
    const check = checkCountQuantity(row.counted, row.unit);
    if (check.error !== null) return { lines: null, error: `${row.name}: ${check.error}` };
    lines.push({ skuId: row.skuId, counted: check.value });
  }
  return { lines, error: null };
}
