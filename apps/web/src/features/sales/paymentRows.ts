// Filas del editor de cobros y el cuerpo que se manda al servidor. Separado de Commerce.tsx para poder probarlo.
export type Method = 'CASH' | 'TRANSFER' | 'DEBIT' | 'CREDIT' | 'QR';
/** `onAccount` (D-44): con un único efectivo y cliente con cuenta corriente, la vendedora indica cuánto aplica y el resto queda a cuenta. */
export type PaymentRow = { key: string; method: Method; accountId: string; amount: string; tendered: string; reference: string; installments: string; onAccount?: boolean };
// F1.3 (RF-COB-03): `amount` es lo aplicado; en efectivo `tendered` es lo entregado. Un efectivo sin importe aplica lo que falta.
export type Component = { method: Method; accountId: string; amount?: string; tendered?: string; reference?: string; installments?: number };
export const decimal = (value: string) => value.trim().replace(',', '.');
/** D-44: importe aplicado vacío o en cero (en modo cuenta corriente: la venta va entera a cuenta, sin cobro). */
export const noAmount = (value: string) => /^(?:0+(?:\.0+)?)?$/.test(decimal(value));

/** D-44: el modo cuenta corriente solo vale con un único efectivo y un cliente con cuenta corriente habilitada. */
export function onAccountMode(rows: PaymentRow[], creditEnabled: boolean): boolean {
  return creditEnabled && rows.length === 1 && rows[0]!.method === 'CASH' && rows[0]!.onAccount === true;
}

export function paymentComponents(rows: PaymentRow[], creditEnabled = false): Component[] {
  if (onAccountMode(rows, creditEnabled)) {
    // D-44: lo aplicado lo indica la vendedora. Con 0 o vacío no se manda ningún cobro: la venta va entera a cuenta corriente.
    const row = rows[0]!, amount = decimal(row.amount);
    if (noAmount(amount)) return [];
    return [{ method: 'CASH', accountId: row.accountId, amount, ...(decimal(row.tendered) ? { tendered: decimal(row.tendered) } : {}), ...(row.reference.trim() ? { reference: row.reference.trim() } : {}) }];
  }
  // F1.3: un único medio en efectivo no muestra importe: siempre aplica lo que falta (no se manda un importe oculto).
  const onlyCash = rows.length === 1 && rows[0]!.method === 'CASH';
  return rows.map(row => ({ method: row.method, accountId: row.accountId, ...(row.method !== 'CASH' || (!onlyCash && decimal(row.amount)) ? { amount: decimal(row.amount) } : {}), ...(row.method === 'CASH' && decimal(row.tendered) ? { tendered: decimal(row.tendered) } : {}), ...(row.reference.trim() ? { reference: row.reference.trim() } : {}), ...(row.method === 'CREDIT' && row.installments ? { installments: parseInt(row.installments, 10) } : {}) }));
}
