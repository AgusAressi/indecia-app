// F2.1 (RF-VTO-01, RF-VTO-03, RN-VTO-01, RN-VTO-02; `04` M-01 sin freezer; D-85 a D-87 de dudas).
// Funciones puras: no tocan la base ni el reloj. Las usan la API de F2.1 y, después, la recepción (F2.2), el stock por
// lote (F2.3) y la revisión diaria (F2.4).

export type ExpiryType = 'SHORT' | 'NORMAL' | 'NONE';
/** De dónde sale el valor que vale: el producto, su subrubro, su rubro o el general / el valor por defecto. */
export type ExpirySource = 'PRODUCT' | 'SUBCATEGORY' | 'CATEGORY' | 'DEFAULT';
export interface ExpiryLevel { expiryType: ExpiryType | null; nearExpiryDays: number | null }
export interface ResolvedExpiry { type: ExpiryType; nearDays: number | null; typeSource: ExpirySource; daysSource: ExpirySource | null }
export type DateStatus = 'UNKNOWN' | 'VALID' | 'NEAR' | 'EXPIRED';

export const EXPIRY_TYPES: readonly ExpiryType[] = ['SHORT', 'NORMAL', 'NONE'];
export const MIN_NEAR_DAYS = 1;
export const MAX_NEAR_DAYS = 365;

export function validNearDays(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= MIN_NEAR_DAYS && value <= MAX_NEAR_DAYS;
}

/**
 * Busca el primer nivel con valor, en este orden: producto → subrubro → rubro (RN-VTO-02 con el nivel del subrubro, D-85).
 * - Tipo: si ningún nivel lo tiene (producto sin categoría, o un rubro creado sin tipo), vale NORMAL.
 * - Umbral: si ningún nivel lo tiene, vale el general.
 * - Si el tipo que vale es NONE, el umbral no aplica y devuelve null, aunque haya uno cargado (D-87).
 * `subcategory` es la categoría del producto si tiene padre; `category` es el rubro (o la propia categoría si no tiene padre).
 */
export function resolveExpiry(product: ExpiryLevel, subcategory: ExpiryLevel | null, category: ExpiryLevel | null, generalDays: number): ResolvedExpiry {
  const levels: [ExpirySource, ExpiryLevel | null][] = [['PRODUCT', product], ['SUBCATEGORY', subcategory], ['CATEGORY', category]];
  const typed = levels.find(([, level]) => level?.expiryType != null);
  const type = typed?.[1]?.expiryType ?? 'NORMAL';
  const typeSource: ExpirySource = typed?.[0] ?? 'DEFAULT';
  if (type === 'NONE') return { type, nearDays: null, typeSource, daysSource: null };
  const withDays = levels.find(([, level]) => level?.nearExpiryDays != null);
  return withDays
    ? { type, nearDays: withDays[1]!.nearExpiryDays!, typeSource, daysSource: withDays[0] }
    : { type, nearDays: generalDays, typeSource, daysSource: 'DEFAULT' };
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
function dayNumber(value: string): number {
  const match = ISO_DATE.exec(value);
  if (!match) throw new Error(`Fecha no válida: ${value}`);
  const time = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const check = new Date(time);
  if (check.getUTCFullYear() !== Number(match[1]) || check.getUTCMonth() !== Number(match[2]) - 1 || check.getUTCDate() !== Number(match[3])) throw new Error(`Fecha no válida: ${value}`);
  return time / 86_400_000;
}

/**
 * Estado de un lote según su fecha (M-01, sin freezer). Las dos fechas son fechas comerciales `AAAA-MM-DD` en la zona del
 * local (`businessDate()`), nunca instantes en UTC.
 * - Sin fecha: UNKNOWN; nunca es vencido (RN-VTO-01).
 * - La fecha ya pasó (es anterior a hoy): EXPIRED.
 * - Faltan `nearDays` días o menos, incluido el mismo día del vencimiento: NEAR (M-01: "faltan ≤ umbral días").
 * - `nearDays` null (tipo "no vence", D-87): nunca NEAR.
 */
export function dateStatus(expiryDate: string | null, today: string, nearDays: number | null): DateStatus {
  if (expiryDate === null) return 'UNKNOWN';
  const left = dayNumber(expiryDate) - dayNumber(today);
  if (left < 0) return 'EXPIRED';
  if (nearDays !== null && left <= nearDays) return 'NEAR';
  return 'VALID';
}

/** D-129: lo que se muestra de un lote. Un producto "no vence" (sin umbral, D-87) muestra "no aplica", tenga o no fecha. */
export type LotDateStatus = DateStatus | 'NOT_APPLICABLE';
export function lotDateStatus(expiryDate: string | null, today: string, nearDays: number | null): LotDateStatus {
  return nearDays === null ? 'NOT_APPLICABLE' : dateStatus(expiryDate, today, nearDays);
}
