import { salesDate } from '../sales/salesPresentation';

/**
 * F2.3 (RF-VTO-08, RF-VTO-09, RN-VTO-03, RF-VEN-05, D-104): presentación del stock por lote y de las advertencias del
 * FEFO. El lote lo elige el servidor y las advertencias las calcula la API; acá solo se decide cómo mostrarlas. Nada de
 * esto bloquea la venta. Sin costos: la vendedora ve el código del lote, el vencimiento y el saldo, nunca el costo.
 */
export type LotWarning = 'NEAR' | 'EXPIRED' | 'NO_STOCK';
export type StockUnit = 'UNIT' | 'KG' | 'PENDING';

/** Lo que trae cada renglón de `GET /sales`: de qué lote salió (lotCode null + NO_STOCK = faltante sin lote). */
export type SaleLineLot = { lotCode: string | null; expiresOn: string | null; quantity: string; warning: LotWarning | null; /** F2.3: si el movimiento salió de un lote, y su origen (un lote de apertura no tiene código ni fecha). */ hasLot?: boolean; origin?: 'RECEIPT' | 'OPENING' | null };

/** Lo que trae `GET /products/:id/lots`. */
export type LotState = 'ACTIVE' | 'EXHAUSTED' | 'WRITTEN_OFF';
/** NOT_APPLICABLE (D-129): producto "no vence". */
export type LotDateStatus = 'UNKNOWN' | 'VALID' | 'NEAR' | 'EXPIRED' | 'NOT_APPLICABLE';
export type ProductLot = {
  id: string; code: string | null; internal: boolean; origin: 'RECEIPT' | 'OPENING' | 'COUNT';
  expiresOn: string | null; receivedOn: string | null; balance: string; state: LotState; dateStatus: LotDateStatus;
};

/** El servidor pide `inventory.read` (los tres roles); la acción "Lotes" usa el mismo permiso. */
export const LOTS_PERMISSION = 'inventory.read';
export const canViewLots = (permissions: readonly string[]) => permissions.includes(LOTS_PERMISSION);

/** Orden de gravedad: primero lo vencido, después lo que vence pronto y al final el faltante. */
const WARNING_ORDER: LotWarning[] = ['EXPIRED', 'NEAR', 'NO_STOCK'];
export const LOT_WARNING_TEXT: Record<LotWarning, string> = {
  EXPIRED: 'Se descuenta de un lote vencido: avisale al cliente o revisá la góndola.',
  NEAR: 'Se descuenta de un lote que vence pronto.',
  NO_STOCK: 'No alcanza el stock de los lotes: el resto queda sin lote para el próximo control.',
};
/** Etiqueta corta de la advertencia en el detalle de la venta. */
export const LOT_WARNING_LABEL: Record<LotWarning, string> = { EXPIRED: 'Vencido', NEAR: 'Vence pronto', NO_STOCK: 'Sin lote' };

const isWarning = (value: unknown): value is LotWarning => value === 'NEAR' || value === 'EXPIRED' || value === 'NO_STOCK';

/**
 * Avisos de un renglón de la vista previa (`POST /sales/quote`). El de stock negativo ya existía: si además no alcanzan
 * los lotes, se integra en el mismo aviso en lugar de repetir dos veces que falta stock.
 */
export function quoteLineNotes(line: { lotWarnings?: readonly string[]; negativeStock?: boolean; stockAfter?: string }, negativeText: (stockAfter: string) => string): string[] {
  const warnings = new Set((line.lotWarnings ?? []).filter(isWarning));
  const notes: string[] = [];
  for (const warning of WARNING_ORDER) {
    if (!warnings.has(warning)) continue;
    notes.push(warning === 'NO_STOCK' && line.negativeStock && line.stockAfter !== undefined ? `${LOT_WARNING_TEXT.NO_STOCK} Stock posterior: ${quantityText(line.stockAfter)}.` : LOT_WARNING_TEXT[warning]);
  }
  if (line.negativeStock && line.stockAfter !== undefined && !warnings.has('NO_STOCK')) notes.push(negativeText(quantityText(line.stockAfter)));
  return notes;
}

/** Cantidad tal como la manda la API, con coma decimal y sin ceros de más; sin pasar por float. */
export function quantityText(value: string): string {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value);
  if (!match) return value;
  const fraction = (match[3] ?? '').replace(/0+$/, '');
  return `${match[1]}${match[2]!.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}${fraction ? `,${fraction}` : ''}`;
}
export function quantityWithUnit(value: string, unit: StockUnit): string {
  return `${quantityText(value)}${unit === 'KG' ? ' kg' : unit === 'UNIT' ? ' u.' : ''}`;
}

/** Los códigos internos los genera la recepción como `INT-AAAAMMDD-NNNNNN` (F2.2, RT-26). */
const INTERNAL_CODE = /^INT-/;

export type SaleLotView = { key: string; text: string; warning: LotWarning | null; missing: boolean };
/**
 * Lotes descontados de un renglón: "3 u. · Lote L-123 · vence 30/11/2026" y el faltante como "N u. sin lote (faltante)".
 * Un movimiento sin lote y sin advertencia es de un producto todavía sin seguimiento por lote, de una venta anterior a
 * F2.3 o el faltante de un producto sin apertura (D-109: sin el aviso NO_STOCK): no se muestra, para no inventar un lote.
 */
export function saleLotLines(lots: readonly SaleLineLot[] | undefined, unit: StockUnit): SaleLotView[] {
  const views: SaleLotView[] = [];
  (lots ?? []).forEach((lot, index) => {
    const amount = quantityWithUnit(lot.quantity, unit);
    const warning = isWarning(lot.warning) ? lot.warning : null;
    if (lot.lotCode === null) {
      if (warning === 'NO_STOCK') views.push({ key: `missing-${index}`, text: `${amount} sin lote (faltante)`, warning, missing: true });
      // Lote de apertura (conteo de la dueña, D-102): tiene lote, pero sin código ni fecha.
      else if (lot.hasLot && lot.origin === 'OPENING') views.push({ key: `lot-${index}`, text: `${amount} · Lote de apertura · sin fecha`, warning, missing: false });
      return;
    }
    const name = INTERNAL_CODE.test(lot.lotCode) ? `Lote interno ${lot.lotCode}` : `Lote ${lot.lotCode}`;
    views.push({ key: `lot-${index}`, text: `${amount} · ${name} · ${lot.expiresOn ? `vence ${salesDate(lot.expiresOn)}` : 'sin fecha'}`, warning, missing: false });
  });
  return views;
}

export const LOT_STATE_LABELS: Record<LotState, string> = { ACTIVE: 'Activo', EXHAUSTED: 'Agotado', WRITTEN_OFF: 'Dado de baja' };
export const LOT_DATE_LABELS: Record<LotDateStatus, string> = { VALID: 'Vigente', NEAR: 'Vence pronto', EXPIRED: 'Vencido', UNKNOWN: 'Sin fecha', NOT_APPLICABLE: 'No aplica' };

/** Por defecto, solo los lotes con saldo; el interruptor suma los agotados y los dados de baja. */
export function visibleLots<T extends { state: LotState }>(lots: readonly T[], showAll: boolean): T[] {
  return showAll ? [...lots] : lots.filter(lot => lot.state === 'ACTIVE');
}

/** Fila de la tabla de lotes. Solo copia los campos que se muestran: si la respuesta trajera algo más, no llega a la vista. */
export type LotRowView = { id: string; code: string; codeKind: 'supplier' | 'internal' | 'opening' | 'none'; expires: string; received: string; balance: string; state: LotState; stateLabel: string; dateStatus: LotDateStatus; dateLabel: string };
export function lotRow(lot: ProductLot, unit: StockUnit): LotRowView {
  const codeKind = lot.code === null ? (lot.origin === 'OPENING' ? 'opening' : 'none') : lot.internal ? 'internal' : 'supplier';
  const code = lot.code === null ? (lot.origin === 'OPENING' ? 'Apertura' : lot.origin === 'COUNT' ? 'Conteo' : 'Sin código') : lot.internal ? `Interno ${lot.code}` : lot.code;
  const dateStatus = lot.dateStatus in LOT_DATE_LABELS ? lot.dateStatus : 'UNKNOWN';
  const state = lot.state in LOT_STATE_LABELS ? lot.state : 'ACTIVE';
  return {
    id: lot.id, code, codeKind,
    expires: lot.expiresOn ? salesDate(lot.expiresOn) : 'Sin fecha',
    received: lot.receivedOn ? salesDate(lot.receivedOn) : 'Sin dato',
    balance: quantityWithUnit(lot.balance, unit),
    state, stateLabel: LOT_STATE_LABELS[state], dateStatus, dateLabel: LOT_DATE_LABELS[dateStatus],
  };
}
/** Encabezados de la tabla de lotes: los mismos para los tres roles, sin costo (RN-COM-04). */
export const LOT_COLUMNS = ['Lote', 'Vence', 'Recibido', 'Saldo', 'Estado', 'Por fecha'] as const;

/** Texto del estado vacío según el filtro. */
export function lotsEmptyText(total: number, showAll: boolean): string {
  if (total === 0 || showAll) return 'Este producto no tiene lotes todavía.';
  return 'No hay lotes con saldo. Activá "Ver también agotados y dados de baja" para ver los anteriores.';
}
