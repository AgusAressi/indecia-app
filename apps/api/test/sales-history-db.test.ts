import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { createDatabase } from '../src/database.js';
import { readSales } from '../src/commerce/sales-query.js';

test('MySQL: totaliza toda la consulta, distingue anuladas y revierte sus cabeceras sintéticas', { skip: process.env.SALES_HISTORY_DB_TEST !== '1' }, async () => {
  const url = new URL(process.env.DATABASE_URL ?? '');
  assert.ok(['localhost', '127.0.0.1'].includes(url.hostname) && url.pathname.endsWith('_dev'), 'Solo base local *_dev');
  const db = createDatabase();
  const marker = `test-${randomUUID()}`;
  const rollback = new Error('ROLLBACK_SYNTHETIC_HISTORY');
  try {
    await assert.rejects(db.$transaction(async tx => {
      const rows = [
        { total: '10.25', pendingReported: '2.00', cancelled: false },
        { total: '20.50', pendingReported: '0.00', cancelled: false },
        { total: '4.75', pendingReported: '0.00', cancelled: true },
      ];
      const baseId = BigInt(`0x${randomUUID().replaceAll('-', '').slice(0, 15)}`);
      await tx.historicalSale.createMany({ data: rows.map((row, i) => ({ ...row, source: 'loguisoft', sourceId: baseId + BigInt(i), sourceHash: '0'.repeat(64), businessDate: new Date('2090-01-01T00:00:00.000Z'), number: `${marker}-${2-i}`, customerSourceId: 1n, customerName: marker, sellerSourceId: 1n, sellerName: 'Vendedor sintético', paymentCondition: 'CONTADO' })) });
      // Reutiliza la transacción externa para que ninguna cabecera quede persistida.
      const scoped = { $transaction: (fn: (client: typeof tx) => unknown) => fn(tx) } as unknown as PrismaClient;
      const actor = { id: 1n, role: { code: 'ADMIN' as const } };
      const query = { page: 1, pageSize: 1, source: 'archive' as const, customer: marker, from: '2090-01-01', to: '2090-01-01' };
      const first = await readSales(scoped, query, actor);
      assert.equal(first.sales.length, 1);
      assert.equal(first.total, 3);
      assert.equal(first.sales[0]!.total, '10.25'); // Comprobante descendente, no orden de importación.
      assert.deepEqual(first.summary, { activeCount: 2, cancelledCount: 1, activeTotal: '30.75', cancelledTotal: '4.75', pendingTotal: '2.00' });
      const second = await readSales(scoped, { ...query, page: 2 }, actor);
      assert.deepEqual(second.summary, first.summary);
      assert.notEqual(second.sales[0]!.id, first.sales[0]!.id);
      const cancelled = await readSales(scoped, { ...query, state: 'cancelled' }, actor);
      assert.equal(cancelled.total, 1);
      assert.equal(cancelled.summary.activeTotal, '0.00');
      assert.equal(cancelled.summary.cancelledTotal, '4.75');
      await assert.rejects(readSales(scoped, query, { id: 2n, role: { code: 'SELLER' } }), { statusCode: 403 });
      throw rollback;
    }, { isolationLevel: 'RepeatableRead', timeout: 30000 }), error => error === rollback);
    assert.equal(await db.historicalSale.count({ where: { customerName: marker } }), 0);
  } finally { await db.$disconnect(); }
});

// D-44/D-52: sin período, administración encuentra un comprobante del histórico por su número exacto (punto de venta 0001).
test('MySQL: búsqueda exacta en el histórico por (source, number), con las tres formas de escribirlo', { skip: process.env.SALES_HISTORY_DB_TEST !== '1' }, async () => {
  const url = new URL(process.env.DATABASE_URL ?? '');
  assert.ok(['localhost', '127.0.0.1'].includes(url.hostname) && url.pathname.endsWith('_dev'), 'Solo base local *_dev');
  const db = createDatabase();
  const marker = `test-${randomUUID()}`;
  const rollback = new Error('ROLLBACK_SYNTHETIC_HISTORY');
  try {
    await assert.rejects(db.$transaction(async tx => {
      // Números ficticios en un rango alto, para no chocar con datos de prueba existentes.
      const sequence = 90000000 + Math.floor(Math.random() * 9000000);
      const number = `0001-${String(sequence)}`;
      const baseId = BigInt(`0x${randomUUID().replaceAll('-', '').slice(0, 15)}`);
      await tx.historicalSale.createMany({ data: [number, `0001-${String(sequence + 1)}`].map((n, i) => ({ total: '15.00', pendingReported: '0.00', cancelled: false, source: 'loguisoft', sourceId: baseId + BigInt(i), sourceHash: '0'.repeat(64), businessDate: new Date('2001-01-01T00:00:00.000Z'), number: n, customerSourceId: 1n, customerName: marker, sellerSourceId: 1n, sellerName: 'Vendedor sintético', paymentCondition: 'CONTADO' })) });
      const scoped = { $transaction: (fn: (client: typeof tx) => unknown) => fn(tx) } as unknown as PrismaClient;
      const admin = { id: 1n, role: { code: 'ADMIN' as const } };
      for (const typed of [String(sequence), `1-${sequence}`, number]) {
        const found = await readSales(scoped, { page: 1, pageSize: 25, source: 'archive', number: typed }, admin);
        assert.equal(found.total, 1, typed); assert.equal(found.sales[0]!.number, number, typed); assert.equal(found.source, 'archive');
      }
      // D-52: con filtros que no coinciden, igual aparece, y la respuesta dice cuáles ignoró.
      const ignoring = await readSales(scoped, { page: 1, pageSize: 25, source: 'archive', number: String(sequence), customer: 'Nadie', seller: 'Nadie', state: 'cancelled' }, admin);
      assert.equal(ignoring.total, 1); assert.deepEqual(ignoring.ignoredFilters, ['customer', 'seller', 'state']);
      // Un número inexistente no trae nada, y uno del sistema (0002) no aparece en el histórico.
      assert.equal((await readSales(scoped, { page: 1, pageSize: 25, source: 'archive', number: '0001-00000000' }, admin)).total, 0);
      assert.equal((await readSales(scoped, { page: 1, pageSize: 25, source: 'archive', number: `2-${sequence}` }, admin)).total, 0);
      await assert.rejects(readSales(scoped, { page: 1, pageSize: 25, source: 'archive', number }, { id: 2n, role: { code: 'SELLER' } }), { statusCode: 403 });
      throw rollback;
    }, { isolationLevel: 'RepeatableRead', timeout: 30000 }), error => error === rollback);
    assert.equal(await db.historicalSale.count({ where: { customerName: marker } }), 0);
  } finally { await db.$disconnect(); }
});
