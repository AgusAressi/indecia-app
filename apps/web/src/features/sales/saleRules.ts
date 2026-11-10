import type { Role } from '../../api';
import type { Quote } from './newSale';

/**
 * F1.4 (RF-PRE-04, D-30, D-40, D-41): reglas de presentación de la venta. Solo deciden qué pedir y qué mostrar;
 * los porcentajes, el tope y la fecha permitida los valida y calcula siempre el servidor.
 */

/** Motivo de texto libre: el mismo rango que valida el servidor (3 a 255 caracteres sin los espacios de los bordes). */
export function validReason(value: string): boolean {
  const length = value.trim().length;
  return length >= 3 && length <= 255;
}

/** Hay descuento manual si algún renglón o el descuento a toda la venta es mayor que cero (sin pasar por float). */
export function manualDiscountUsed(lineDiscounts: string[], saleDiscount: string): boolean {
  return [...lineDiscounts, saleDiscount].some(value => /[1-9]/.test(value.trim().replace(',', '.')));
}

/** Día anterior de una fecha de calendario `AAAA-MM-DD`. */
export function previousDay(date: string): string {
  return new Date(Date.parse(`${date}T00:00:00.000Z`) - 86400000).toISOString().slice(0, 10);
}

/** D-30: la vendedora elige hoy o ayer; administración cualquier fecha hasta hoy. Nunca futura. */
export function saleDateRange(role: Role, today: string): { min: string; max: string } {
  return { min: role === 'SELLER' ? previousDay(today) : '1000-01-01', max: today };
}
export function saleDateAllowed(date: string, role: Role, today: string): boolean {
  const { min, max } = saleDateRange(role, today);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= min && date <= max;
}
/** Una fecha que no es hoy pide motivo (los dos roles). */
export function saleDateReasonRequired(date: string, today: string): boolean { return !!date && date !== today; }

const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const WEEKDAYS_SHORT = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
export function weekdayName(day: number): string { return WEEKDAYS[day] ?? ''; }
/** Días de una regla, en orden de semana que empieza el lunes (como el local). */
export function weekdaysLabel(days: number[]): string {
  return [1, 2, 3, 4, 5, 6, 0].filter(day => days.includes(day)).map(day => WEEKDAYS_SHORT[day]).join(', ');
}

/** Porcentaje con coma decimal y sin ceros sobrantes: "5", "7,5". */
export function percentText(value: string): string {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(value);
  if (!match) return value;
  const decimals = (match[2] ?? '').replace(/0+$/, '');
  return decimals ? `${match[1]},${decimals}` : match[1]!;
}
/** Importe en pesos, sin decimales si son cero ("$ 30.000"); con coma si los hay ("$ 30.000,50"). */
export function pesosText(value: string): string {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value);
  if (!match) return value;
  const integer = match[1]!.replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const decimals = (match[2] ?? '').padEnd(2, '0');
  return `$ ${integer}${decimals === '00' ? '' : `,${decimals}`}`;
}
const positiveAmount = (value: string) => /^\d+(?:\.\d+)?$/.test(value) && /[1-9]/.test(value);

/** "jueves 5 %" o "miércoles 10 % si supera $ 30.000". */
export function paymentRuleLabel(rule: NonNullable<Quote['paymentMethodRule']>): string {
  return `${weekdayName(rule.weekday)} ${percentText(rule.percent)} %${positiveAmount(rule.minGross) ? ` si supera ${pesosText(rule.minGross)}` : ''}`;
}

const NOT_QUALIFYING: Record<Quote['paymentGroup'], string> = {
  OTHER: 'todo el pago tiene que ser en efectivo o transferencia',
  CASH_OR_TRANSFER: 'el efectivo o la transferencia tienen que cubrir el total',
  NONE: 'la venta no tiene un pago en efectivo o transferencia',
};

/**
 * Texto del descuento por medio de pago a partir de lo que cotizó el servidor (D-5, D-41).
 * `live`: vista previa del carrito, donde todavía puede no haber medios elegidos.
 */
export function paymentRuleText(quote: Pick<Quote, 'paymentGroup' | 'paymentMethodRule' | 'cashDiscountEligible' | 'lines'>, options: { live?: boolean; today?: boolean; onAccount?: boolean } = {}): string {
  // D-44: al dejar saldo a cuenta corriente lo cobrado no cubre el total, y el descuento por medio de pago (D-5) no corresponde.
  if (options.onAccount && quote.paymentMethodRule && !quote.cashDiscountEligible) return `Al dejar saldo a cuenta corriente se pierde el descuento por medio de pago (${paymentRuleLabel(quote.paymentMethodRule)}). Para conservarlo, cobrá todo.`;
  if (options.live && quote.paymentGroup === 'NONE') return 'Sin descuento por medio de pago todavía.';
  const rule = quote.paymentMethodRule;
  if (!rule) return 'Sin descuento por medio de pago para esta fecha.';
  const label = paymentRuleLabel(rule);
  if (quote.cashDiscountEligible) {
    // Participó, pero por renglón gana el mayor sin acumular (RN-PRE-01): puede haber ganado otro descuento.
    return quote.lines.some(line => line.discountSource === 'CASH_POLICY')
      ? `Descuento por medio de pago: ${label}.`
      : `Descuento por medio de pago: ${label}. Se aplicó otro descuento mayor, sin acumular.`;
  }
  return `${options.today === false ? 'Ese día' : 'Hoy'} hay descuento por efectivo o transferencia (${label}), pero el pago no califica: ${NOT_QUALIFYING[quote.paymentGroup]}.`;
}

/** Suma exacta de importes en pesos con hasta dos decimales (presentación; los importes los calcula el servidor). */
export function sumPesos(values: string[]): string | null {
  let total = 0n;
  for (const value of values) {
    const match = /^(\d{1,15})(?:\.(\d{1,2}))?$/.exec(value);
    if (!match) return null;
    total += BigInt(match[1]!) * 100n + BigInt((match[2] ?? '').padEnd(2, '0'));
  }
  return `${total / 100n}.${String(total % 100n).padStart(2, '0')}`;
}

const positivePesos = (value: string | undefined) => !!value && /^\d+(?:\.\d+)?$/.test(value) && /[1-9]/.test(value);
/** F1.5 (M-13, D-6): resumen previo a anular. Con cobros, se revierten en la misma operación. */
export function cancellationSummary(paid: string | undefined, money: (value: string) => string): string {
  return positivePesos(paid)
    ? `Se revierten los cobros por ${money(paid!)} en la misma operación, con movimientos compensatorios. Si un cobro también pagó otras ventas o saldos iniciales, el sistema te avisa cuál revertir antes desde Cobros.`
    : 'La venta no tiene cobros vigentes.';
}
/** Resultado de la anulación con lo que informó el servidor (cuánto se revirtió y cuánto efectivo devuelve la caja). */
export function cancellationResultText(reversed: { total: string; cash: string }[], money: (value: string) => string): string {
  const base = 'Venta anulada con motivo y movimientos compensatorios. Se conserva el comprobante original.';
  if (!reversed.length) return base;
  const total = sumPesos(reversed.map(payment => payment.total)), cash = sumPesos(reversed.map(payment => payment.cash));
  if (total === null || cash === null) return `${base} Se revirtieron ${reversed.length === 1 ? 'su cobro' : `sus ${reversed.length} cobros`}.`;
  return `${base} Se ${reversed.length === 1 ? 'revirtió 1 cobro' : `revirtieron ${reversed.length} cobros`} por ${money(total)}; ${positivePesos(cash) ? `la caja devuelve ${money(cash)} en efectivo` : 'no hay efectivo para devolver'}.`;
}
