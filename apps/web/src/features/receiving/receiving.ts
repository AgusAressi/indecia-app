import type { AuditedChange } from '../settings/discountSettingsApi';
import type { ExpiryType, ProductExpiry } from '../expiry/expiry';
import { previousDay } from '../sales/saleRules';

/**
 * F2.2 (CU-04, M-06, RF-VTO-02, RF-COM-08, RN-COM-04): armado y control previo de la recepción de mercadería.
 * Lo que se controla acá es solo para avisar antes de enviar (falta la fecha, la fecha ya pasó, la cantidad); el
 * servidor vuelve a controlar todo y es el que manda (tipo de vencimiento que vale, producto disponible, permisos).
 * Nunca se calcula ni se manda un costo por la vendedora: el campo no existe en su formulario.
 */

/** Registrar una recepción (vendedora, administración y superadmin). */
export const RECEIVE_PERMISSION = 'receipts.write';
/** Cargar el costo (al recibir o después, el pendiente): solo administración y superadmin (D-14). */
export const COST_PERMISSION = 'receipts.cost';
export const canReceive = (permissions: readonly string[]) => permissions.includes(RECEIVE_PERMISSION);
export const canLoadCost = (permissions: readonly string[]) => permissions.includes(COST_PERMISSION);

/** Lo que trae `GET /products` y usa la recepción. `expiry` es el tipo que vale para el producto (lo resuelve la API). */
export type ReceivingProduct = { id: string; code: string; name: string; unit: 'UNIT' | 'KG' | 'PENDING'; active?: boolean; barcodes?: string[]; expiry?: ProductExpiry };
export type ReceivingRow = {
  key: string; skuId: string; code: string; name: string; unit: 'UNIT' | 'KG';
  /** Tipo de vencimiento que vale; null si la API no lo informó (entonces decide el servidor al confirmar). */
  expiryType: ExpiryType | null;
  quantity: string; lotCode: string; expiresOn: string; unitCost: string;
};
/** `reason` es el motivo de la fecha anterior (D-97): solo se pide y se manda si la recepción es de antes de hoy. */
export type ReceivingForm = { supplierId: string; reference: string; noReference: boolean; receivedOn: string; reason: string; rows: ReceivingRow[] };
export type RowErrors = { quantity?: string; expiresOn?: string; unitCost?: string; lotCode?: string };

/** Lo que devuelve la API. A la vendedora le llega sin costos ni marca de pendiente (lista blanca del servidor). */
export type ReceiptLineView = { id: string; skuId: string; code: string; name: string; unit: string; quantity: string; lotCode: string | null; internalLotCode: string | null; expiresOn: string | null; unitCost?: string | null; pendingCost?: boolean };
export type ReceiptView = { id: string; supplierId: string; supplierName: string; reference: string | null; receivedAt: string; receivedOn: string; confirmed: boolean; cancelledAt: string | null; pendingCost?: boolean; purchaseDocumentId?: string | null; purchaseDocumentReference?: string | null; lines: ReceiptLineView[] };

export const MAX_LINES = 100;

/** Se puede recibir un producto activo con modalidad definida (unidad o kg). */
export function canReceiveProduct(product: ReceivingProduct): boolean {
  return product.active !== false && (product.unit === 'UNIT' || product.unit === 'KG');
}
export function newRow(product: ReceivingProduct, key: string): ReceivingRow {
  if (!canReceiveProduct(product)) throw new Error('Ese producto no se puede recibir: está deshabilitado o le falta definir si es por unidad o a granel.');
  return { key, skuId: product.id, code: product.code, name: product.name, unit: product.unit as 'UNIT' | 'KG', expiryType: product.expiry?.type ?? null, quantity: '', lotCode: '', expiresOn: '', unitCost: '' };
}

/**
 * Campos de cada renglón según quién recibe. El de costo existe solo para quien carga costos (A y S): a la vendedora no
 * se le muestra ni el campo ni un texto sobre el costo (RN-COM-04).
 */
export type RowField = 'quantity' | 'lotCode' | 'expiresOn' | 'unitCost';
export function rowFields(withCost: boolean): RowField[] {
  return withCost ? ['quantity', 'lotCode', 'expiresOn', 'unitCost'] : ['quantity', 'lotCode', 'expiresOn'];
}

/** Fecha obligatoria salvo "no vence" (RF-VTO-02). Si la API no informó el tipo, no se bloquea: decide el servidor. */
export const expiryRequired = (row: Pick<ReceivingRow, 'expiryType'>) => row.expiryType !== null && row.expiryType !== 'NONE';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
/** Número escrito con coma o punto, sin signo ni ceros a la izquierda de más; null si no es válido. */
export function decimalText(value: string, decimals: number): string | null {
  const fraction = decimals > 0 ? `(?:\\.(\\d{1,${decimals}}))?` : '';
  const match = new RegExp(`^(\\d{1,12})${fraction}$`).exec(value.trim().replace(',', '.'));
  if (!match) return null;
  const whole = match[1]!.replace(/^0+(?=\d)/, '');
  return match[2] === undefined ? whole : `${whole}.${match[2]}`;
}
/** Cantidad recibida: unidades enteras o kg con hasta tres decimales, mayor que cero. */
export function quantityText(value: string, unit: ReceivingRow['unit']): string | null {
  const parsed = decimalText(value, unit === 'UNIT' ? 0 : 3);
  return parsed !== null && /[1-9]/.test(parsed) ? parsed : null;
}
/** Costo por unidad o kg: no negativo, hasta seis decimales (el mismo formato que acepta la API). */
export const costText = (value: string) => decimalText(value, 6);

/** Errores de un renglón, en lenguaje de mostrador. `today` es la fecha del local (AAAA-MM-DD). */
export function rowErrors(row: ReceivingRow, today: string, withCost: boolean): RowErrors {
  const errors: RowErrors = {};
  if (!row.quantity.trim()) errors.quantity = 'Ingresá la cantidad que llegó.';
  else if (quantityText(row.quantity, row.unit) === null) errors.quantity = row.unit === 'UNIT' ? 'Ingresá una cantidad entera mayor que cero.' : 'Ingresá los kg, mayor que cero y con hasta tres decimales.';
  if (!row.expiresOn) { if (expiryRequired(row)) errors.expiresOn = 'Falta la fecha de vencimiento. Este renglón no se puede confirmar.'; }
  else if (!ISO_DATE.test(row.expiresOn)) errors.expiresOn = 'Revisá la fecha de vencimiento.';
  else if (row.expiresOn < today) errors.expiresOn = 'La fecha de vencimiento ya pasó. Revisala: no se puede recibir mercadería vencida.';
  if (row.lotCode.trim().length > 191) errors.lotCode = 'El código de lote es demasiado largo.';
  if (withCost && row.unitCost.trim() && costText(row.unitCost) === null) errors.unitCost = 'Revisá el costo: un número con hasta seis decimales, sin signo.';
  return errors;
}

/**
 * D-95: fechas que se pueden elegir. La vendedora (sin `receipts.cost`), hoy o ayer; administración y superadmin,
 * cualquier fecha hasta hoy. Nunca futura. Es solo para el selector y el aviso: el servidor aplica la regla por rol.
 */
export function receiptDateRange(withCost: boolean, today: string): { min?: string; max: string } {
  return withCost ? { max: today } : { min: previousDay(today), max: today };
}
/** D-97: el motivo hace falta solo si la fecha de recepción es anterior a hoy (fecha del local). */
export function receiptDateReasonRequired(receivedOn: string, today: string): boolean {
  return ISO_DATE.test(receivedOn) && receivedOn < today;
}

export type FormProblems = { supplier?: string; reference?: string; receivedOn?: string; reason?: string; lines?: string; rows: Record<string, RowErrors> };
export function formProblems(form: ReceivingForm, today: string, withCost: boolean): FormProblems {
  const problems: FormProblems = { rows: {} };
  if (!form.supplierId) problems.supplier = 'Elegí el proveedor.';
  if (!form.noReference && !form.reference.trim()) problems.reference = 'Ingresá el número de remito o marcá "Vino sin remito".';
  else if (!form.noReference && form.reference.trim().length > 191) problems.reference = 'El número de remito es demasiado largo.';
  if (!ISO_DATE.test(form.receivedOn)) problems.receivedOn = 'Elegí la fecha en que llegó la mercadería.';
  else if (form.receivedOn > today) problems.receivedOn = 'La fecha de recepción no puede ser futura.';
  else if (!withCost && form.receivedOn < receiptDateRange(withCost, today).min!) problems.receivedOn = 'Solo podés registrar recepciones de hoy o de ayer. Para otra fecha, pedíselo a administración.';
  if (!problems.receivedOn && receiptDateReasonRequired(form.receivedOn, today) && (form.reason.trim().length < 3 || form.reason.trim().length > 255)) problems.reason = 'Escribí el motivo de la fecha anterior, de 3 a 255 caracteres.';
  if (!form.rows.length) problems.lines = 'Agregá al menos un producto.';
  else if (form.rows.length > MAX_LINES) problems.lines = `Una recepción admite hasta ${MAX_LINES} renglones.`;
  for (const row of form.rows) { const errors = rowErrors(row, today, withCost); if (Object.keys(errors).length) problems.rows[row.key] = errors; }
  return problems;
}
export const hasProblems = (problems: FormProblems) => Boolean(problems.supplier || problems.reference || problems.receivedOn || problems.reason || problems.lines || Object.keys(problems.rows).length);

/** Una línea que dice qué falta para poder confirmar (DESIGN.md §7, "Error que bloquea"). */
export function missingText(problems: FormProblems, rows: ReceivingRow[]): string {
  const parts: string[] = [];
  if (problems.supplier) parts.push('el proveedor');
  if (problems.reference) parts.push('el remito');
  if (problems.receivedOn) parts.push('la fecha de recepción');
  if (problems.reason) parts.push('el motivo de la fecha anterior');
  if (problems.lines) parts.push('al menos un producto');
  rows.forEach((row, index) => {
    const errors = problems.rows[row.key];
    if (!errors) return;
    const fields = [errors.quantity && 'cantidad', errors.expiresOn && 'vencimiento', errors.lotCode && 'lote', errors.unitCost && 'costo'].filter(Boolean);
    parts.push(`${fields.join(' y ')} del renglón ${index + 1}`);
  });
  return parts.length ? `Para confirmar, revisá: ${parts.join('; ')}.` : '';
}

/**
 * Cuerpo de `POST /procurement/receipts`. Todos los valores de renglón van como texto. La vendedora (`withCost` en
 * false) nunca manda `unitCost` ni `purchaseDocumentId` (RN-COM-04): la API los rechaza. Sin remito: `noReference`
 * en true y sin `reference`. `reason` va solo si la fecha es anterior a hoy (D-97). Devuelve null si el formulario tiene
 * algo para corregir.
 */
export function receiptChange(form: ReceivingForm, options: { today: string; withCost: boolean }, idempotencyKey: string): AuditedChange | null {
  if (hasProblems(formProblems(form, options.today, options.withCost))) return null;
  const lines = form.rows.map(row => {
    const cost = options.withCost && row.unitCost.trim() ? costText(row.unitCost) : null;
    return { skuId: row.skuId, quantity: quantityText(row.quantity, row.unit)!, ...(row.lotCode.trim() ? { lotCode: row.lotCode.trim() } : {}), ...(row.expiresOn ? { expiresOn: row.expiresOn } : {}), ...(cost !== null ? { unitCost: cost } : {}) };
  });
  return { method: 'POST', path: '/procurement/receipts', body: {
    supplierId: form.supplierId,
    ...(form.noReference ? { noReference: true } : { reference: form.reference.trim() }),
    receivedOn: form.receivedOn, lines, ...(receiptDateReasonRequired(form.receivedOn, options.today) ? { reason: form.reason.trim() } : {}), idempotencyKey,
  } };
}

/** Carga del costo pendiente de un renglón (A y S). Null si el costo no es válido o falta el motivo. */
export function lineCostChange(receiptId: string, lineId: string, unitCost: string, reason: string, idempotencyKey: string): AuditedChange | null {
  const cost = costText(unitCost);
  if (cost === null || reason.trim().length < 3 || reason.trim().length > 255) return null;
  return { method: 'PATCH', path: `/procurement/receipts/${encodeURIComponent(receiptId)}/lines/${encodeURIComponent(lineId)}/cost`, body: { unitCost: cost, reason: reason.trim(), idempotencyKey } };
}
/** "Cargar costo" solo para quien tiene el permiso, en renglones pendientes de recepciones vigentes. */
export function costActionVisible(permissions: readonly string[], receipt: Pick<ReceiptView, 'cancelledAt'>, line: Pick<ReceiptLineView, 'pendingCost'>): boolean {
  return canLoadCost(permissions) && !receipt.cancelledAt && line.pendingCost === true;
}

/** Listado de recepciones de Compras (A y S), con el filtro de costo pendiente. */
export function receiptsListPath(options: { page: number; pageSize?: number; supplierId?: string; pendingCost?: boolean }): string {
  const params = new URLSearchParams({ page: String(options.page), pageSize: String(options.pageSize ?? 25) });
  if (options.supplierId) params.set('supplierId', options.supplierId);
  if (options.pendingCost) params.set('pendingCost', 'true');
  return `/procurement/receipts?${params}`;
}

const count = (value: number, one: string, many: string) => value === 1 ? one : `${value} ${many}`;
/**
 * Mensaje de confirmación a partir de la respuesta del servidor (no de lo que se mandó). La cantidad de costos
 * pendientes solo se muestra a quien carga costos; a la vendedora no le llega ni se le menciona el costo.
 */
export function confirmationText(receipt: Pick<ReceiptView, 'lines'>, withCost: boolean): { title: string; details: string[] } {
  const total = receipt.lines.length, internal = receipt.lines.filter(line => line.internalLotCode).length;
  const details: string[] = [];
  if (internal) details.push(internal === 1 ? 'Uno quedó con lote interno porque el envase no traía código.' : `${internal} quedaron con lote interno porque el envase no traía código.`);
  if (withCost) {
    const pending = receipt.lines.filter(line => line.pendingCost).length;
    if (pending) details.push(`${pending === 1 ? 'Uno quedó' : `${pending} quedaron`} con costo pendiente: cargalo desde Compras y proveedores, en Recepciones.`);
  }
  return { title: `Recepción confirmada: ${count(total, '1 producto ingresó', 'productos ingresaron')} al stock.`, details };
}

/** Fecha AAAA-MM-DD como dd/mm/aaaa, sin pasar por `Date` (no se corre por la zona horaria). */
export function dayText(value: string | null | undefined): string {
  return value && ISO_DATE.test(value) ? `${value.slice(8, 10)}/${value.slice(5, 7)}/${value.slice(0, 4)}` : 'Sin dato';
}
export function lotText(line: Pick<ReceiptLineView, 'lotCode' | 'internalLotCode'>): string {
  if (line.lotCode) return line.lotCode;
  if (line.internalLotCode) return `${line.internalLotCode} (interno)`;
  return 'Sin lote';
}
/**
 * Número de renglón (desde 1) de un error del servidor ya traducido por `errorMessage` ("Renglón 2: …", ver
 * EXPIRY_REQUIRED y EXPIRY_PAST en `api.ts`), para marcarlo también en el renglón. null si el error no es de un renglón.
 */
export function errorRow(message: string): number | null {
  const match = /^Renglón (\d{1,3}):/.exec(message);
  return match ? Number(match[1]) : null;
}
export const unitText = (unit: string) => unit === 'KG' ? 'kg' : 'u.';
export const referenceText = (reference: string | null) => reference ?? 'Sin remito';
