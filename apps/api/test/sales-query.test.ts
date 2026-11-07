import test from 'node:test';
import assert from 'node:assert/strict';
import { Prisma, type PrismaClient } from '@prisma/client';
import { readSales, salesScope } from '../src/commerce/sales-query.js';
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
