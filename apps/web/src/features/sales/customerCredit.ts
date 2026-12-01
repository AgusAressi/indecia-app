// F3.1 · Cuenta corriente del cliente en Vender. Reglas de pantalla separadas de React para poder probarlas; los importes
// y el rechazo los decide el servidor (409 CREDIT_SUSPENDED, aviso del límite en la vista previa).

/** Lo que llega de `GET /commerce/customers` (F1.6 y F3.1): sin documento ni correo, solo las pistas enmascaradas. */
export type SaleCustomer = {
  id: string;
  personId: string;
  name: string;
  creditEnabled: boolean;
  /** F3.1 (RF-CLI-11). */
  creditSuspended?: boolean;
  discountPercent: string;
  emailHint?: string | null;
  /** F3.1 (RF-CLI-05): "•••456", para distinguir homónimos. */
  documentHint?: string | null;
  /** F3.1 (RF-CLI-10): lo manda `/commerce/customers` (booleano, sin el correo). */
  messagingConsent?: boolean;
};

export const CREDIT_SUSPENDED_TEXT = 'La cuenta corriente de este cliente está suspendida: puede comprar al contado y pagar lo que debe, pero no sumar deuda.';
export const CREDIT_LIMIT_EXCEEDED_TEXT = 'Este cliente supera su límite de cuenta corriente';

/**
 * RF-CLI-11: con la cuenta suspendida no se ofrece "dejar a cuenta corriente". La suspendida sigue siendo cuenta
 * corriente para corregir cobros (D-47), pero eso no pasa por Vender.
 */
export function creditUsable(customer: Pick<SaleCustomer, 'creditEnabled' | 'creditSuspended'> | null | undefined): boolean {
  return !!customer?.creditEnabled && customer.creditSuspended !== true;
}

export function creditSuspended(customer: Pick<SaleCustomer, 'creditEnabled' | 'creditSuspended'> | null | undefined): boolean {
  return !!customer?.creditEnabled && customer.creditSuspended === true;
}

/** Texto corto del estado de la cuenta, en el buscador y en el cliente elegido. */
export function creditLabel(customer: Pick<SaleCustomer, 'creditEnabled' | 'creditSuspended'>): string {
  if (creditSuspended(customer)) return 'Cuenta corriente suspendida';
  return customer.creditEnabled ? 'Cuenta corriente habilitada' : 'Contado';
}

export type CreditLimitAmounts = { limit: string; currentDebt: string; after: string };
export type CreditLimitQuote = { creditLimitExceeded?: boolean; creditLimit?: CreditLimitAmounts | null };

/**
 * RF-CLI-09 (CA-CLI-09): aviso que no bloquea la confirmación. La vendedora recibe solo el booleano (RF-CLI-07, D-33),
 * así que ve el texto sin importes; A y S, con la deuda actual, el límite y cómo queda después de la venta.
 * Los importes los calcula el servidor: acá solo se eligen.
 */
export function creditLimitNotice(quote: CreditLimitQuote | null | undefined): { text: string; amounts: CreditLimitAmounts | null } | null {
  if (!quote?.creditLimitExceeded) return null;
  const amounts = quote.creditLimit;
  const valid = !!amounts && [amounts.limit, amounts.currentDebt, amounts.after].every(value => typeof value === 'string' && /^-?\d+(?:\.\d+)?$/.test(value));
  return { text: CREDIT_LIMIT_EXCEEDED_TEXT, amounts: valid ? { limit: amounts!.limit, currentDebt: amounts!.currentDebt, after: amounts!.after } : null };
}
