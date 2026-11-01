import { Prisma } from '@prisma/client';

export class DomainError extends Error {
  constructor(public readonly statusCode: number, public readonly code: string, message: string) { super(message); this.name = 'DomainError'; }
}
export function money(value: unknown, options: { positive?: boolean; nonnegative?: boolean } = {}): Prisma.Decimal {
  if (typeof value !== 'string' || !/^-?(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/.test(value)) throw new DomainError(400, 'INVALID_AMOUNT', 'Ingresá un importe válido con hasta dos decimales.');
  const amount = new Prisma.Decimal(value);
  if ((options.positive && !amount.gt(0)) || (options.nonnegative && amount.lt(0))) throw new DomainError(400, 'INVALID_AMOUNT', 'El importe no cumple las condiciones de la operación.');
  return amount;
}
export function decimalString(value: Prisma.Decimal): string { return value.toFixed(2); }
export function requireId(value: string): bigint {
  if (!/^[1-9]\d{0,19}$/.test(value) || BigInt(value) > 18446744073709551615n) throw new DomainError(400, 'INVALID_ID', 'Identificador no válido.');
  return BigInt(value);
}
export function validReason(value: unknown, required = true): string | null {
  const reason = typeof value === 'string' ? value.trim() : '';
  if ((required && reason.length < 3) || reason.length > 255) throw new DomainError(400, 'REASON_REQUIRED', 'Ingresá un motivo de entre 3 y 255 caracteres.');
  return reason || null;
}
