import test from 'node:test';
import assert from 'node:assert/strict';
import { Prisma, type PrismaClient } from '@prisma/client';
import { normalizeSaleNumber, readSales, salesScope } from '../src/commerce/sales-query.js';
import type { Actor, SalesQuery } from '../src/commerce/types.js';

const seller: Actor = { id: 8n, role: { code: 'SELLER' } };
const admin: Actor = { id: 1n, role: { code: 'ADMIN' } };
const query: SalesQuery = { page: 1, pageSize: 25 };

test('SELLER no amplía alcance con fechas o filtro de vendedor y no consulta el archivo externo', () => {
  const scoped = salesScope({ ...query, from: '2020-01-01', to: '2030-12-31', seller: 'Otro' }, seller, '2026-11-03');
  assert.equal(scoped.from, '2026-11-03');
  assert.equal(scoped.to, '2026-11-03');
  assert.equal(scoped.ownSellerId, 8n);
  assert.throws(() => salesScope({ ...query, source: 'archive' }, seller), { statusCode: 403 });
  assert.equal(salesScope({ ...query, source: 'archive', from: '2026-11-01', to: '2026-11-30' }, admin).source, 'archive');
});

test('el período rechaza fechas imposibles o rangos invertidos', () => {
  assert.equal(salesScope({ ...query, from: '1000-01-01', to: '1000-12-31' }, admin).from,'1000-01-01');
  assert.throws(() => salesScope({ ...query, from: '2026-02-30' }, admin), { statusCode: 400 });
  assert.throws(() => salesScope({ ...query, from: '2026-11-03', to: '2026-11-01' }, admin));
});

test('la página y sus totales comparten filtros, instantánea y alcance; los filtros son parámetros SQL', async () => {
  const sql: Prisma.Sql[] = [];
  let options: unknown;
  const db = { $transaction: async (fn: (tx: unknown) => unknown, opts: unknown) => {
    options = opts;
    return fn({
      $queryRaw: async (statement: Prisma.Sql) => {
        sql.push(statement);
        return sql.length === 1 ? [{ records: 70n, activeCount: 69n, cancelledCount: 1n, activeTotal: new Prisma.Decimal('1234.56'), cancelledTotal: new Prisma.Decimal('10'), pendingTotal: new Prisma.Decimal('20.5') }] : [];
      },
      sale: { findMany: async () => [] },
    });
  } } as unknown as PrismaClient;
  const result = await readSales(db, { ...query, page: 2, number: "%' OR 1=1 --", customer: 'A_B', seller: 'Otro' }, seller);
  assert.equal(result.total, 70);
  assert.deepEqual(result.summary, { activeCount: 69, cancelledCount: 1, activeTotal: '1234.56', cancelledTotal: '10.00', pendingTotal: '20.50' });
  assert.deepEqual(options, { isolationLevel: 'RepeatableRead' });
  for (const statement of sql) {
    assert.ok(statement.sql.includes('s.createdAt>=?'));
    assert.ok(statement.sql.includes('s.createdAt<?'));
    assert.equal(statement.sql.includes('s.businessDate>='),false);
    assert.ok(statement.sql.includes('s.sellerId=?'));
    assert.ok(statement.values.includes(8n));
    assert.ok(statement.values.includes("%!%' OR 1=1 --%"));
    assert.ok(statement.values.includes('%A!_B%'));
    assert.equal(statement.sql.includes('OR 1=1'), false);
  }
  assert.equal(sql[0]!.sql.includes('LIMIT'), false);
  assert.equal(sql[0]!.sql.includes('pr.reversedAt IS NULL'), true);
  assert.deepEqual(sql[1]!.values.slice(-2), [25, 25]);
});

test('el histórico se devuelve sin renglones ni acciones financieras', async () => {
  let call = 0;
  const db = { $transaction: async (fn: (tx: unknown) => unknown) => fn({
    $queryRaw: async () => ++call === 1 ? [{ records: 1n, activeCount: 0n, cancelledCount: 1n, activeTotal: new Prisma.Decimal(0), cancelledTotal: new Prisma.Decimal(10), pendingTotal: new Prisma.Decimal(0) }] : [{ id: 10n }],
    historicalSale: { findMany: async () => [{ id: 10n, sourceId: 111n, number: '0001-00000001', businessDate: new Date('2026-10-01'), customerName: 'Cliente', sellerName: 'Origen', paymentCondition: 'CONTADO', total: new Prisma.Decimal(10), pendingReported: new Prisma.Decimal(4), cancelled: true }] },
  }) } as unknown as PrismaClient;
  const result = await readSales(db, { ...query, source: 'archive', from: '2026-10-01', to: '2026-10-31' }, admin);
  assert.equal(result.sales[0]!.readOnly, true);
  assert.equal(result.sales[0]!.hasLineDetails, false);
  assert.equal(result.sales[0]!.pending, '0.00');
  assert.equal('lines' in result.sales[0]!, false);
});

// D-36: administración consulta siempre un período acotado, de hasta un año. La vendedora sigue limitada a su día.
test('D-36: administración necesita desde y hasta, y el período es de hasta un año', () => {
  for (const period of [{}, { from: '2026-11-01' }, { to: '2026-11-30' }]) assert.throws(() => salesScope({ ...query, ...period }, admin), { code: 'SALES_PERIOD_REQUIRED' });
  assert.equal(salesScope({ ...query, from: '2025-11-08', to: '2026-11-08' }, admin).from, '2025-11-08');
  assert.equal(salesScope({ ...query, from: '2024-01-01', to: '2024-12-31' }, admin).to, '2024-12-31');
  assert.throws(() => salesScope({ ...query, from: '2025-11-07', to: '2026-11-08' }, admin), { code: 'SALES_PERIOD_TOO_LONG' }, 'Un año más un día (367 días con las dos puntas)');
  assert.throws(() => salesScope({ ...query, source: 'archive', from: '2020-01-01', to: '2026-11-08' }, admin), { code: 'SALES_PERIOD_TOO_LONG' });
  assert.equal(salesScope(query, seller, '2026-11-03').from, '2026-11-03');
});

// D-44: sin período, administración busca solo un comprobante completo, por coincidencia exacta.
test('D-44: las tres formas de escribir el número dan el mismo comprobante', () => {
  for (const typed of ['1234', '2-1234', '0002-00001234', ' 0002-00001234 ']) assert.equal(normalizeSaleNumber(typed, '0002'), '0002-00001234', typed);
  assert.equal(normalizeSaleNumber('1-99', '0002'), '0001-00000099');
  for (const partial of [undefined, '', '0002-', '-1234', '123456789', '00002-1', '12a4', '0002 00001234', '%', '0002-0000123_']) assert.equal(normalizeSaleNumber(partial, '0002'), null, String(partial));
});
test('D-44: administración sin período busca el número exacto; lo demás sigue pidiendo período', () => {
  for (const typed of ['1234', '2-1234', '0002-00001234']) {
    const scope = salesScope({ ...query, number: typed }, admin, '2026-11-08');
    assert.equal(scope.exactNumber, '0002-00001234'); assert.equal(scope.number, undefined); assert.equal(scope.from, undefined); assert.equal(scope.to, undefined);
  }
  for (const number of [undefined, '0002-', 'abc']) assert.throws(() => salesScope({ ...query, number }, admin), { code: 'SALES_PERIOD_REQUIRED' }, String(number));
  // Con un solo extremo del período no hay búsqueda exacta: falta el período.
  assert.throws(() => salesScope({ ...query, number: '1234', from: '2026-11-01' }, admin), { code: 'SALES_PERIOD_REQUIRED' });
  // Con período, la búsqueda parcial sigue como antes.
  const partial = salesScope({ ...query, number: '1234', from: '2026-11-01', to: '2026-11-30' }, admin);
  assert.equal(partial.exactNumber, undefined); assert.equal(partial.number, '1234');
  // Histórico (punto de venta único 0001, confirmado por Agus): número exacto sin período; la vendedora nunca.
  for (const typed of ['1234', '1-1234', '0001-00001234']) { const archive = salesScope({ ...query, source: 'archive', number: typed }, admin); assert.deepEqual([archive.source, archive.exactNumber], ['archive', '0001-00001234'], typed); }
  assert.throws(() => salesScope({ ...query, source: 'archive', number: 'abc' }, admin), { code: 'SALES_PERIOD_REQUIRED' });
  assert.throws(() => salesScope({ ...query, source: 'archive', number: '1234' }, seller), { statusCode: 403 });
  // La vendedora no cambia: su día, aunque escriba un número completo.
  const own = salesScope({ ...query, number: '0002-00001234' }, seller, '2026-11-08');
  assert.equal(own.from, '2026-11-08'); assert.equal(own.exactNumber, undefined); assert.equal(own.number, '0002-00001234');
});

// D-52: la búsqueda exacta ignora los demás filtros, pero nunca el alcance por rol.
test('D-52: la búsqueda exacta ignora cliente, vendedor y estado; la vendedora conserva su alcance', () => {
  const scope = salesScope({ ...query, number: '1234', customer: 'Otro', seller: 'Otra', state: 'cancelled' }, admin, '2026-11-08');
  assert.equal(scope.exactNumber, '0002-00001234');
  assert.deepEqual([scope.customer, scope.seller, scope.state], [undefined, undefined, 'all']);
  assert.deepEqual(scope.ignoredFilters, ['customer', 'seller', 'state']);
  assert.deepEqual(salesScope({ ...query, number: '1234' }, admin).ignoredFilters, []);
  // Con período no se ignora nada.
  const partial = salesScope({ ...query, number: '1234', customer: 'Otro', from: '2026-11-01', to: '2026-11-30' }, admin);
  assert.deepEqual([partial.customer, partial.ignoredFilters], ['Otro', []]);
  // La vendedora: su día y sus ventas, con todos sus filtros, aunque escriba un número completo.
  const own = salesScope({ ...query, number: '1234', customer: 'Otro' }, seller, '2026-11-08');
  assert.deepEqual([own.from, own.to, own.ownSellerId, own.customer, own.exactNumber, own.ignoredFilters], ['2026-11-08', '2026-11-08', 8n, 'Otro', undefined, []]);
});
