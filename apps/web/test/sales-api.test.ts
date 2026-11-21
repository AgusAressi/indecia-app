import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiError } from '../src/api.ts';
import { cancelSale, listSales } from '../src/features/sales/salesApi.ts';
import { businessToday, currentSalesWeek, exactSaleNumber, exactSalesSearch, ignoredFiltersText, initialSalesFilters, salesDateRequired, salesPointOfSale, salesDate, salesMoney, salesPeriodOptional } from '../src/features/sales/salesPresentation.ts';

test('Esta semana incluye lunes a domingo y respeta el día de Córdoba al cruzar mes y año', () => {
  for (const date of ['2026-11-02T12:00:00Z', '2026-11-03T12:00:00Z', '2026-11-08T23:00:00Z']) {
    assert.deepEqual(currentSalesWeek(new Date(date)), { from: '2026-11-02', to: '2026-11-08' });
  }
  assert.deepEqual(currentSalesWeek(new Date('2027-01-01T12:00:00Z')), { from: '2026-12-28', to: '2027-01-03' });
  assert.deepEqual(currentSalesWeek(new Date('2026-11-02T02:00:00Z')), { from: '2026-10-26', to: '2026-11-01' });
});

test('el período inicial respeta Córdoba, fin de mes y alcance diario de SELLER', () => {
  const instant = new Date('2026-11-01T01:00:00.000Z');
  assert.equal(businessToday(instant), '2026-10-31');
  assert.deepEqual(initialSalesFilters(false, instant), { source: 'system', from: '2026-10-01', to: '2026-10-31', state: 'all', customer: '', seller: '', number: '' });
  const seller = initialSalesFilters(true, instant);
  assert.equal(seller.from, '2026-10-31'); assert.equal(seller.to, '2026-10-31');
  assert.equal(initialSalesFilters(false, new Date('2028-02-15T12:00:00Z')).to, '2028-02-29');
});

test('presentación conserva importes grandes exactos y fechas sin desplazamiento horario', () => {
  assert.equal(salesMoney('1234567.89'), '$ 1.234.567,89');
  assert.equal(salesMoney('1234567890123456.01'), '$ 1.234.567.890.123.456,01');
  assert.equal(salesMoney('0'), '$ 0,00');
  assert.equal(salesMoney('-0.5'), '$ -0,50');
  assert.equal(salesDate('2026-10-01'), '01/10/2026');
});

test('listado codifica filtros y paginación sin mezclar orígenes ni enviar CSRF en lectura', async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async (url, options) => {
    calls++;
    const path = new URL(String(url), 'http://local.test');
    assert.equal(path.pathname, '/api/sales');
    assert.equal(path.searchParams.get('source'), 'archive');
    assert.equal(path.searchParams.get('customer'), 'A & B');
    assert.equal(path.searchParams.get('number'), '0001-01');
    assert.equal(path.searchParams.has('seller'), false);
    assert.equal(path.searchParams.get('page'), '2');
    assert.equal(options?.credentials, 'same-origin');
    assert.equal((options?.headers as Record<string, string>)['x-csrf-token'], undefined);
    return new Response(JSON.stringify({ sales: [], total: 0 }), { status: 200 });
  };
  try {
    await listSales({ ...initialSalesFilters(false), source: 'archive', customer: ' A & B ', number: '0001-01', page: 2, pageSize: 25 });
    assert.equal(calls, 1);
  } finally { globalThis.fetch = original; }
});

test('anulación mantiene método, CSRF y el mismo identificador de operación para un reintento', async () => {
  const original = globalThis.fetch;
  let calls = 0;
  const body = { reason: 'Corrección revisada', idempotencyKey: 'same-operation-123' };
  globalThis.fetch = async (url, options) => {
    calls++;
    assert.equal(String(url), '/api/sales/venta%2F1/cancel');
    assert.equal(options?.method, 'POST');
    assert.equal(options?.credentials, 'same-origin');
    assert.equal((options?.headers as Record<string, string>)['x-csrf-token'], 'csrf-memory');
    assert.deepEqual(JSON.parse(String(options?.body)), body);
    return new Response(null, { status: 204 });
  };
  try { await cancelSale('venta/1', body, 'csrf-memory'); await cancelSale('venta/1', body, 'csrf-memory'); assert.equal(calls, 2); assert.throws(() => cancelSale('', body, 'csrf-memory'), ApiError); }
  finally { globalThis.fetch = original; }
});

test('listado propaga 401 y cancelación al cliente común', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response('{}', { status: 401 });
  const query = { ...initialSalesFilters(false), page: 1, pageSize: 25 };
  try {
    await assert.rejects(listSales(query), error => error instanceof ApiError && error.status === 401);
    globalThis.fetch = async (_url, options) => {
      assert.equal(options?.signal?.aborted, true);
      throw new Error('aborted');
    };
    const controller = new AbortController(); controller.abort();
    await assert.rejects(listSales(query, controller.signal), ApiError);
  } finally { globalThis.fetch = original; }
});

// D-44: sin período, solo un comprobante completo de las ventas del sistema, y sin mandar fechas vacías.
test('D-44: número completo sin período, igual que el servidor', async () => {
  for (const typed of ['1234', '2-1234', '0002-00001234']) assert.equal(exactSaleNumber(typed), '0002-00001234');
  for (const partial of ['', '0002-', '12a4', '123456789']) assert.equal(exactSaleNumber(partial), null);
  const base = { ...initialSalesFilters(false), from: '', to: '' };
  assert.equal(salesPeriodOptional({ ...base, number: '1234' }, false), true);
  assert.equal(salesPeriodOptional({ ...base, number: '12a4' }, false), false);
  assert.equal(salesPeriodOptional({ ...base, number: '1234', source: 'archive' }, false), true, 'Histórico: punto de venta 0001');
  assert.equal(exactSaleNumber('1234', salesPointOfSale('archive')), '0001-00001234');
  assert.equal(exactSaleNumber('1234', salesPointOfSale('system')), '0002-00001234');
  // D-52: los filtros se ven desactivados solo en la búsqueda exacta (número completo y sin fechas).
  assert.equal(exactSalesSearch({ ...base, number: '1234' }, false), true);
  assert.equal(exactSalesSearch({ ...base, number: '1234', from: '2026-11-01', to: '2026-11-30' }, false), false, 'Con período es parcial');
  assert.equal(exactSalesSearch({ ...base, number: '12a4' }, false), false);
  assert.equal(exactSalesSearch({ ...base, number: '1234' }, true), false, 'La vendedora no cambia');
  assert.equal(salesPeriodOptional({ ...base, number: '1234' }, true), false, 'La vendedora no cambia');
  const original = globalThis.fetch;
  globalThis.fetch = async url => {
    const path = new URL(String(url), 'http://local.test');
    assert.equal(path.searchParams.has('from'), false); assert.equal(path.searchParams.has('to'), false); assert.equal(path.searchParams.get('number'), '1234');
    return new Response(JSON.stringify({ sales: [], total: 0 }), { status: 200 });
  };
  try { await listSales({ ...base, number: '1234', page: 1, pageSize: 25 }); } finally { globalThis.fetch = original; }
});

test('D-52: aviso de filtros ignorados en la búsqueda exacta', () => {
  assert.equal(ignoredFiltersText(undefined), null);
  assert.equal(ignoredFiltersText([]), null);
  assert.equal(ignoredFiltersText(['customer']), 'Búsqueda por número de comprobante: no se aplicó el filtro de cliente.');
  assert.equal(ignoredFiltersText(['customer', 'seller', 'state']), 'Búsqueda por número de comprobante: no se aplicaron los filtros de cliente, vendedor y estado.');
});

test('Con número completo y una sola fecha, la pantalla pide la otra', () => {
  const base = { ...initialSalesFilters(false), from: '', to: '', number: '1234' };
  // Sin fechas: las dos opcionales (búsqueda exacta).
  assert.deepEqual([salesDateRequired(base, false, 'from'), salesDateRequired(base, false, 'to')], [false, false]);
  // Una sola fecha: se exige la otra.
  assert.equal(salesDateRequired({ ...base, from: '2026-11-01' }, false, 'to'), true);
  assert.equal(salesDateRequired({ ...base, from: '2026-11-01' }, false, 'from'), false);
  assert.equal(salesDateRequired({ ...base, to: '2026-11-30' }, false, 'from'), true);
  // Sin número completo, las dos siguen siendo obligatorias, como antes.
  for (const field of ['from', 'to'] as const) assert.equal(salesDateRequired({ ...base, number: '12a' }, false, field), true);
});

// Decisión de Agus (21/11/2026): el encabezado de Vender dice "turno mañana" o "turno tarde" según la hora de apertura en
// Córdoba (UTC-3), con corte a las 14:00.
test('El turno es de mañana antes de las 14:00 de Córdoba y de tarde desde las 14:00', async () => {
  const { shiftPeriod, SHIFT_AFTERNOON_HOUR } = await import('../src/features/sales/salesPresentation.ts');
  assert.equal(SHIFT_AFTERNOON_HOUR, 14);
  assert.equal(shiftPeriod('2026-11-21T11:00:00.000Z'), 'mañana'); // 08:00 en Córdoba
  assert.equal(shiftPeriod('2026-11-21T16:59:59.999Z'), 'mañana'); // 13:59:59
  assert.equal(shiftPeriod('2026-11-21T17:00:00.000Z'), 'tarde'); // 14:00 en punto
  assert.equal(shiftPeriod('2026-11-21T23:30:00.000Z'), 'tarde'); // 20:30
  assert.equal(shiftPeriod('2026-11-22T02:30:00.000Z'), 'tarde'); // 23:30 del 21 en Córdoba, aunque en UTC ya es el 22
  assert.equal(shiftPeriod('2026-11-21T03:30:00.000Z'), 'mañana'); // 00:30
  assert.equal(shiftPeriod('no es una fecha'), null);
});
