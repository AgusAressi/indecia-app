import type { SalesFilters } from './salesApi';

export function businessToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Cordoba', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}
/** Turno del encabezado de Vender (Agus, 21/11/2026): el turno no guarda si es de mañana o de tarde, así que sale de la hora
 * de apertura en la zona del local. Antes de las 14:00 es "mañana"; desde las 14:00, "tarde". */
export const SHIFT_AFTERNOON_HOUR = 14;
export function shiftPeriod(openedAt: string): 'mañana' | 'tarde' | null {
  const opened = new Date(openedAt);
  if (Number.isNaN(opened.getTime())) return null;
  const hour = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Argentina/Cordoba', hour: '2-digit', hourCycle: 'h23' }).format(opened));
  return hour < SHIFT_AFTERNOON_HOUR ? 'mañana' : 'tarde';
}
/** Semana calendario de Córdoba: lunes incluido a domingo incluido. */
export function currentSalesWeek(now = new Date()): { from: string; to: string } {
  const monday = new Date(`${businessToday(now)}T00:00:00.000Z`);
  monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
  const sunday = new Date(monday);
  sunday.setUTCDate(sunday.getUTCDate() + 6);
  return { from: monday.toISOString().slice(0, 10), to: sunday.toISOString().slice(0, 10) };
}
export function initialSalesFilters(seller: boolean, now = new Date()): SalesFilters {
  const today = businessToday(now);
  const [year, month] = today.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year!, month!, 0)).toISOString().slice(0, 10);
  return { source: 'system', from: seller ? today : `${today.slice(0, 7)}-01`, to: seller ? today : lastDay, state: 'all', customer: '', seller: '', number: '' };
}
/** D-44: igual que `normalizeSaleNumber` de apps/api/src/commerce/sales-query.ts (si cambia una, cambiar la otra). "1234", "2-1234" y "0002-00001234" son el mismo comprobante; null si es solo parte de un número. */
export function exactSaleNumber(value: string, pointOfSale = '0002'): string | null {
  const match = /^(?:(\d{1,4})-)?(\d{1,8})$/.exec(value.trim());
  return match ? `${(match[1] ?? pointOfSale).padStart(4, '0')}-${match[2]!.padStart(8, '0')}` : null;
}
/** Punto de venta que se completa si no se escribe: 0002 en el sistema (D-34) y 0001 en el histórico de Loguisoft. Igual que `SYSTEM_POINT_OF_SALE` y `ARCHIVE_POINT_OF_SALE` de apps/api/src/commerce/sales-query.ts. */
export function salesPointOfSale(source: SalesFilters['source']): string { return source === 'archive' ? '0001' : '0002'; }
/** D-44: administración puede dejar el período vacío solo para buscar un comprobante completo (sistema o histórico). */
export function salesPeriodOptional(filters: SalesFilters, seller: boolean): boolean {
  return !seller && exactSaleNumber(filters.number, salesPointOfSale(filters.source)) !== null;
}
/**
 * D-52: con un número completo y sin Desde ni Hasta, la búsqueda es exacta y el servidor ignora cliente, vendedor y estado.
 * La pantalla los muestra desactivados (sin borrar lo cargado) y los reactiva al volver a una búsqueda parcial.
 */
export function exactSalesSearch(filters: SalesFilters, seller: boolean): boolean {
  return salesPeriodOptional(filters, seller) && !filters.from && !filters.to;
}
/**
 * Pregunta del `revisor` (Agus, 09/11): con un número completo, las fechas son opcionales, pero de a dos. Si se cargó una
 * sola, la pantalla pide la otra en lugar de mandar un pedido que el servidor rechaza con SALES_PERIOD_REQUIRED.
 */
export function salesDateRequired(filters: SalesFilters, seller: boolean, field: 'from' | 'to'): boolean {
  return !salesPeriodOptional(filters, seller) || !!filters[field === 'from' ? 'to' : 'from'];
}
const FILTER_NAMES = { customer: 'cliente', seller: 'vendedor', state: 'estado' } as const;
/** D-52: aviso cuando la búsqueda exacta por número ignoró filtros cargados. */
export function ignoredFiltersText(filters: (keyof typeof FILTER_NAMES)[] | undefined): string | null {
  const names = (filters ?? []).map(filter => FILTER_NAMES[filter]).filter(Boolean);
  if (!names.length) return null;
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`;
  return `Búsqueda por número de comprobante: no se ${names.length === 1 ? 'aplicó el filtro' : 'aplicaron los filtros'} de ${list}.`;
}
export function salesMoney(value: string): string {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value);
  if (!match) return 'Sin dato';
  return `$ ${match[1]}${match[2]!.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${(match[3] ?? '').padEnd(2, '0')}`;
}
export function salesDate(value: string): string { return value.split('-').reverse().join('/'); }

const SCALE = 10n ** 15n, CENT = 10n ** 13n;
function scaled(value: string): bigint | null {
  const match = /^(-?)(\d+)(?:\.(\d{1,15}))?$/.exec(value);
  if (!match) return null;
  const amount = BigInt(match[2]!) * SCALE + BigInt((match[3] ?? '').padEnd(15, '0'));
  return match[1] ? -amount : amount;
}
const centsText = (cents: bigint) => { const abs = cents < 0n ? -cents : cents; return `${cents < 0n ? '-' : ''}${abs / 100n}.${String(abs % 100n).padStart(2, '0')}`; };
/** Importe guardado truncado a centavos (hacia cero), sin float. Solo presentación. */
export function displayCents(value: string): string { const amount = scaled(value); return amount === null ? value : centsText(amount / CENT); }
/** Resta exacta de dos importes con hasta 15 decimales, truncada a centavos. */
export function subtractCents(a: string, b: string): string { const x = scaled(a), y = scaled(b); return x === null || y === null ? '' : centsText((x - y) / CENT); }
/** El redondeo se muestra solo si es negativo: uno positivo (artefacto de truncar renglones) no se muestra, por decisión de Agus. */
export function showRounding(rounding: string): boolean { return rounding.startsWith('-') && rounding !== '-0.00'; }
export type DisplayTotals = { lines: string[]; gross: string; discounts: string; subtotal: string; rounding: string; total: string };
/**
 * Presentación a 2 decimales que siempre cierra (F1.1): cada renglón se trunca a centavos; el subtotal es la suma de los
 * renglones mostrados; descuentos = sin descuentos − subtotal y redondeo = total − subtotal. Lo guardado no cambia y cada
 * cifra mostrada difiere de la guardada en menos de un centavo por renglón.
 */
export function displayTotals(lines: { netAmount: string; discountAmount: string }[], total: string): DisplayTotals | null {
  let gross = 0n, subtotal = 0n; const shown: string[] = [];
  for (const line of lines) {
    const net = scaled(line.netAmount), discount = scaled(line.discountAmount);
    if (net === null || discount === null) return null;
    shown.push(centsText(net / CENT)); subtotal += net / CENT; gross += (net + discount) / CENT;
  }
  const totalAmount = scaled(total);
  if (totalAmount === null) return null;
  const totalCents = totalAmount / CENT;
  return { lines: shown, gross: centsText(gross), discounts: centsText(gross - subtotal), subtotal: centsText(subtotal), rounding: centsText(totalCents - subtotal), total: centsText(totalCents) };
}
