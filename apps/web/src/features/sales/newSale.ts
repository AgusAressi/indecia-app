import { ApiError, request } from '../../api';
import { displayTotals, showRounding, subtractCents } from './salesPresentation';

export type Product = { id: string; code: string; name: string; barcodes: string[]; active?: boolean; unit: 'UNIT' | 'KG' | 'PENDING'; price: string | null; sourceStock: string | null };
export type CartLine = { product: Product; quantity: string; discount: string };
export type SaleInput = { customerId?: string; businessDate?: string; businessDateReason?: string; saleDiscountPercent?: string; discountReason?: string; lines: { skuId: string; quantity: string; manualDiscountPercent?: string }[]; payments: { method: 'CASH' | 'TRANSFER' | 'DEBIT' | 'CREDIT' | 'QR'; accountId: string; amount?: string; tendered?: string; reference?: string; installments?: number }[] };
export type Quote = { quoteHash: string; subtotal: string; roundingAdjustment: string; total: string; paid: string; pending: string; overpaid: string; cashDiscountEligible: boolean; paymentGroup: 'NONE' | 'CASH_OR_TRANSFER' | 'OTHER'; paymentMethodRule: { ruleId: string; percent: string; minGross: string; weekday: number } | null; lines: { skuId: string; name: string; unit: 'UNIT' | 'KG'; quantity: string; unitPrice: string; discountPercent: string; discountAmount: string; netAmount: string; stockAvailable: string; stockAfter: string; negativeStock: boolean; discountSource: string; /** F2.3 (RF-VTO-09): informativo, fuera del quoteHash. */ lotWarnings?: string[] }[]; payments?: { method: string; amount: string; tendered: string | null; change: string | null; warning?: boolean }[]; change?: string; changeWarning?: boolean; /** F3.1 (RF-CLI-09): aviso fuera del quoteHash; `creditLimit` solo llega a A y S. */ creditLimitExceeded?: boolean; creditLimit?: { limit: string; currentDebt: string; after: string } | null };

/**
 * Presenta descuentos ya cotizados; no vuelve a calcular precios ni porcentajes. A 2 decimales y siempre cierra (F1.1):
 * tachado − descuento = total. Si hubo redondeo, el descuento mostrado lo incluye y se avisa con `rounded`.
 */
export function saleDiscountSummary(quote: Pick<Quote, 'lines' | 'total'> | null) {
  if (!quote?.lines.length) return null;
  const totals = displayTotals(quote.lines, quote.total);
  if (!totals || /^0\.00$/.test(totals.discounts)) return null;
  const discountAmount = subtractCents(totals.gross, totals.total);
  if (!/^\d+\.\d{2}$/.test(discountAmount) || discountAmount === '0.00') return null; // sin ahorro visible no hay tachado
  return { originalTotal: totals.gross, discountAmount, rounded: showRounding(totals.rounding), percent: quote.lines.every(line => line.discountPercent === quote.lines[0]!.discountPercent) ? quote.lines[0]!.discountPercent : null };
}

export function canSellProduct(product: Product): boolean {
  return product.active !== false && product.unit !== 'PENDING' && product.price !== null && /^\d+(?:\.\d+)?$/.test(product.price) && /[1-9]/.test(product.price);
}

/** Cantidades exactas en milésimos; nunca convierte pesos o precios a float. */
export function quantityUnits(value: string, unit: Product['unit']): bigint | null {
  const normalized = value.trim().replace(',', '.');
  const match = /^(\d{1,12})(?:\.(\d{1,3}))?$/.exec(normalized);
  if (!match || unit === 'PENDING' || (unit === 'UNIT' && match[2] && /[1-9]/.test(match[2]))) return null;
  const result = BigInt(match[1]!) * 1000n + BigInt((match[2] ?? '').padEnd(3, '0'));
  return result > 0n ? result : null;
}

export function addCartProduct(lines: CartLine[], product: Product, quantity: string): CartLine[] {
  if (!canSellProduct(product)) throw new Error('El producto debe estar activo, con modalidad definida y precio mayor a cero.');
  const added = quantityUnits(quantity, product.unit);
  if (added === null) throw new Error('Ingresá una cantidad positiva: unidades enteras o peso con hasta tres decimales.');
  const existing = lines.find(line => line.product.id === product.id);
  const previous = existing ? quantityUnits(existing.quantity, product.unit) : 0n;
  if (previous === null) throw new Error('Revisá la cantidad que ya tiene este producto antes de agregar más.');
  const combined = previous + added;
  if (combined >= 1000000000000000n) throw new Error('La cantidad supera el límite admitido.');
  if (!existing && lines.length >= 100) throw new Error('La venta admite hasta cien productos distintos.');
  const formatted = `${combined / 1000n}${combined % 1000n ? `.${String(combined % 1000n).padStart(3, '0').replace(/0+$/, '')}` : ''}`;
  return existing ? lines.map(line => line === existing ? { ...line, product, quantity: formatted } : line) : [...lines, { product, quantity: formatted, discount: '0' }];
}

export function validCart(lines: CartLine[]): boolean {
  return lines.length > 0 && lines.every(line => {
    const discount = line.discount.trim().replace(',', '.') || '0';
    const match = /^(\d{1,3})(?:\.(\d{1,6}))?$/.exec(discount);
    return quantityUnits(line.quantity, line.product.unit) !== null && (line.product.unit !== 'UNIT' || !/[.,]/.test(line.quantity)) && !!match && BigInt(match[1]!) <= 100n && (BigInt(match[1]!) < 100n || BigInt(match[2] ?? '0') === 0n);
  });
}

/** No cotiza automáticamente mientras el usuario está completando un medio de pago. */
export function previewPaymentsReady(payments: SaleInput['payments']): boolean {
  // F1.3: un efectivo puede venir sin importe si trae lo entregado (el servidor aplica lo que falta).
  const positive = (value: string | undefined) => value !== undefined && /^\d{1,12}(?:\.\d{1,2})?$/.test(value) && /[1-9]/.test(value);
  return payments.every(payment => /^[1-9][0-9]{0,19}$/.test(payment.accountId) && (positive(payment.amount) || (payment.method === 'CASH' && payment.amount === undefined && positive(payment.tendered))) && (payment.tendered === undefined || (payment.method === 'CASH' && positive(payment.tendered))) && (payment.installments === undefined || (payment.method === 'CREDIT' && Number.isInteger(payment.installments) && payment.installments >= 1 && payment.installments <= 36)));
}

export async function lookupBarcode(barcode: string, signal?: AbortSignal): Promise<Product | null> {
  const code = barcode.trim();
  if (!code || code.length > 100 || /[\s\x00-\x1f\x7f]/u.test(code)) throw new ApiError(400);
  const result = await request<{ products: Product[]; total: number }>(`/products?${new URLSearchParams({ barcode: code, page: '1', pageSize: '2' })}`, { signal });
  if (result.total === 0) return null;
  if (result.total !== 1 || result.products.length !== 1) throw new Error('El código corresponde a más de un producto. Buscalo por nombre y revisá sus códigos.');
  return result.products[0]!;
}
