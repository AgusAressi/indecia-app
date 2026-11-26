import type { Quote, SaleInput } from './newSale';

/**
 * RN-VEN-04 (modal "Cambió un precio"): compara la vista previa revisada con la que el servidor calcula después del 409
 * `QUOTE_CHANGED`. No recalcula nada: solo lee lo que ya cotizó el servidor. Trabaja sobre el texto decimal de la API,
 * sin punto flotante.
 *
 * `canConfirm` dice si se puede confirmar directo con el total nuevo (decisión de Agus, 26/11/2026): solo si el cobro
 * cargado sigue cerrando y no cambia el saldo a cuenta corriente. Si no, el modal solo ofrece "Revisar el cobro".
 */
export type QuoteLineChange = { skuId: string; name: string; before: string; after: string };
export type QuoteChanges = {
  /** Renglones con otro precio unitario. */
  prices: QuoteLineChange[];
  /** Renglones con otro porcentaje de descuento (por ejemplo, una regla que se apagó). */
  discounts: QuoteLineChange[];
  totalBefore: string;
  totalAfter: string;
  /** Vuelto del efectivo antes y después; null si la venta no tiene vuelto. */
  changeBefore: string | null;
  changeAfter: string | null;
  pendingBefore: string;
  pendingAfter: string;
  canConfirm: boolean;
  /** Por qué no se puede confirmar directo: el cobro ya no cierra o cambia la deuda del cliente. */
  blockedBy: 'payment' | 'account' | null;
  /** Cuánto le falta al efectivo entregado para el total nuevo, si ya no alcanza. */
  cashShortBy: string | null;
  /**
   * Si cambió algo que la vendedora tiene que ver: un precio, un descuento, el total o el saldo. El modal se abre solo
   * en ese caso (Agus, 26/11/2026): si la vendedora cargó menos efectivo del necesario sin que cambiara nada, va solo el
   * mensaje de efectivo insuficiente.
   */
  hasDifferences: boolean;
};

/**
 * Si lo entregado ya no alcanza, la vista previa da 400 `TENDERED_INSUFFICIENT` y no trae el total nuevo. Para
 * mostrarlo, se cotiza otra vez con este "Entregó" de sondeo en el efectivo: la vista previa no escribe nada, el
 * resultado solo se muestra y no se puede confirmar con él.
 */
export const TENDERED_PROBE = '999999999999';
export function withTenderedProbe(input: SaleInput): SaleInput {
  return { ...input, payments: input.payments.map(payment => payment.method === 'CASH' && payment.tendered !== undefined ? { ...payment, tendered: TENDERED_PROBE } : payment) };
}
/** Lo que falta: lo que el servidor aplicaría en efectivo con el total nuevo, menos lo que la vendedora cargó como entregado. */
export function cashShortfall(input: SaleInput, probe: Quote): string | null {
  let missing = 0n;
  input.payments.forEach((payment, index) => {
    if (payment.method !== 'CASH' || payment.tendered === undefined) return;
    const applied = scaled(probe.payments?.[index]?.amount), tendered = scaled(payment.tendered);
    if (applied !== null && tendered !== null && applied > tendered) missing += applied - tendered;
  });
  return missing > 0n ? text(missing) : null;
}
function text(value: bigint): string {
  const unit = 10n ** BigInt(SCALE), cents = value / (unit / 100n);
  return `${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`;
}

const SCALE = 6;
function scaled(value: string | null | undefined): bigint | null {
  const match = /^(-)?(\d+)(?:\.(\d{1,6}))?$/.exec(value ?? '');
  if (!match) return null;
  const amount = BigInt(match[2]!) * 10n ** BigInt(SCALE) + BigInt((match[3] ?? '').padEnd(SCALE, '0'));
  return match[1] ? -amount : amount;
}
/** Igualdad numérica de dos decimales de la API ("2000" y "2000.00" son iguales). Si alguno no es un número, compara el texto. */
function same(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = scaled(a), y = scaled(b);
  return x !== null && y !== null ? x === y : (a ?? null) === (b ?? null);
}
const isZero = (value: string | null | undefined) => scaled(value) === 0n;
/** El vuelto solo cuenta si es positivo. */
function changeOf(quote: Quote): string | null {
  const amount = scaled(quote.change);
  return amount !== null && amount > 0n ? quote.change! : null;
}

export function quoteChanges(before: Quote, after: Quote, options: { creditEnabled: boolean; cashShortBy?: string | null }): QuoteChanges {
  const previous = new Map(before.lines.map(line => [line.skuId, line]));
  const prices: QuoteLineChange[] = [];
  const discounts: QuoteLineChange[] = [];
  for (const line of after.lines) {
    const old = previous.get(line.skuId);
    if (!old) continue;
    if (!same(old.unitPrice, line.unitPrice)) prices.push({ skuId: line.skuId, name: line.name, before: old.unitPrice, after: line.unitPrice });
    if (!same(old.discountPercent, line.discountPercent)) discounts.push({ skuId: line.skuId, name: line.name, before: old.discountPercent, after: line.discountPercent });
  }

  const paymentWarning = !!after.changeWarning || !!after.payments?.some(payment => payment.warning);
  const pendingChanged = !same(before.pending, after.pending);
  let blockedBy: QuoteChanges['blockedBy'] = null;
  if (options.cashShortBy || !isZero(after.overpaid) || paymentWarning) blockedBy = 'payment';
  // Cambia la deuda del cliente: aunque el cobro cierre, se revisa (decisión de Agus, 26/11/2026).
  else if (pendingChanged) blockedBy = options.creditEnabled && (!isZero(before.pending) || !isZero(after.pending)) ? 'account' : 'payment';
  else if (!isZero(after.pending) && !options.creditEnabled) blockedBy = 'payment';

  return {
    prices, discounts,
    totalBefore: before.total, totalAfter: after.total,
    changeBefore: changeOf(before), changeAfter: options.cashShortBy ? null : changeOf(after),
    pendingBefore: before.pending, pendingAfter: after.pending,
    canConfirm: blockedBy === null, blockedBy, cashShortBy: options.cashShortBy ?? null,
    hasDifferences: prices.length > 0 || discounts.length > 0 || !same(before.total, after.total) || pendingChanged,
  };
}

/**
 * Lo que se confirma con "Confirmar con el total nuevo": la vista previa nueva con una clave de idempotencia nueva (la
 * anterior quedó atada al pedido que dio 409 o 400). Devuelve null si no se puede confirmar directo, si no hay vista
 * previa "siguiente" (el sondeo nunca la deja) o si, por error, la entrada llevara el "Entregó" de relleno: el sondeo
 * nunca puede llegar a una confirmación (control de `seguridad`, 26/11/2026).
 */
export function nextConfirmation<T extends { input: SaleInput; quote: Quote }>(pending: { changes: QuoteChanges; next: T | null }, newKey: string): { target: T; idempotencyKey: string } | null {
  if (!pending.changes.canConfirm || !pending.next) return null;
  if (pending.next.input.payments.some(payment => payment.tendered === TENDERED_PROBE)) return null;
  return { target: pending.next, idempotencyKey: newKey };
}

/**
 * D-139 (Agus, 26/11/2026): si el servidor dio 409 `QUOTE_CHANGED` pero las dos vistas previas no muestran diferencias
 * (por ejemplo, cambió la fecha), no se abre el modal y va este texto neutro. Para otro error (efectivo de menos sin
 * cambios), null: se muestra el mensaje de siempre de ese código.
 */
export const QUOTE_CONDITIONS_CHANGED = 'Cambiaron las condiciones de la venta, por ejemplo la fecha. Revisá antes de confirmar.';
export function noDifferencesMessage(code: string | undefined): string | null {
  return code === 'QUOTE_CHANGED' ? QUOTE_CONDITIONS_CHANGED : null;
}
