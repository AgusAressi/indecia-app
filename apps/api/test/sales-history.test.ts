import test from 'node:test';
import assert from 'node:assert/strict';
import type { PrismaClient } from '@prisma/client';
import { importSalesHistory, prepareSalesHistory, sourceDate } from '../src/imports/sales-history.js';

const row = (id = 1, cancelled = false) => ({ NotaVentaID: id, Fecha: '31/10/2026', PtoVta: '0001', NroComprobante: String(id).padStart(8, '0'), PersonaID: 48, PersonaNombre: 'Consumidor final', VendedorID: 22, VendedorNombre: 'Vendedor de origen', FormaDePagoString: 'CONTADO', EstadoNotaVenta: cancelled ? 3 : 1, EstadoNotaVentaNombre: cancelled ? 'ANULADO' : 'FINALIZADO', DetalleNotaVentaT: null, Total: 10.25, RestaCobrar: 0 });
const source = (rows = [row(), row(2, true)], total = 10.25) => JSON.stringify({ Sumatoria: total, ListadoNotaVentas: rows });

test('el archivo separa anuladas, conserva identidades externas y usa Fecha en lugar del valor centinela', () => {
  const plan = prepareSalesHistory(source());
  assert.equal(plan.summary.confirmedTotal, '10.25');
  assert.equal(plan.summary.cancelledTotal, '10.25');
  assert.equal(plan.summary.allTotal, '20.50');
  assert.equal(plan.summary.records, 2);
  assert.equal(plan.summary.financialMovements, 0);
  assert.equal(plan.summary.stockMovements, 0);
  assert.equal(plan.rows[0]!.sourceId, '1');
  assert.equal(plan.rows[0]!.sellerSourceId, '22');
  assert.equal(plan.rows[0]!.businessDate, '2026-10-31');
  assert.equal(plan.rows[0]!.number, '0001-00000001');
  assert.equal('sellerId' in plan.rows[0]!, false);
});

test('rechaza fechas imposibles, duplicados, estados desconocidos y totales sin conciliación', () => {
  assert.throws(() => sourceDate('31/02/2026'));
  assert.throws(() => prepareSalesHistory(source([row(), row()], 20.50)));
  assert.throws(() => prepareSalesHistory(source([{ ...row(), EstadoNotaVenta: 99 }])));
  assert.throws(() => prepareSalesHistory(source([row()], 999)));
  assert.throws(() => prepareSalesHistory(source([{ ...row(), DetalleNotaVentaT: [] }])));
  assert.throws(() => prepareSalesHistory(source([{ ...row(), Total: 1.005 }], 1.005)));
  assert.throws(() => prepareSalesHistory(source([{ ...row(), RestaCobrar: 11 }])));
});

test('importación repetida no escribe y checksum o identidad conflictivos abortan antes de insertar', async () => {
  const input = source();
  const plan = prepareSalesHistory(input);
  let writes = 0, transactions = 0;
  const tx = { historicalSale: {
    findMany: async () => plan.rows.map(r => ({ sourceId: BigInt(r.sourceId), sourceHash: r.sourceHash })),
    createMany: async () => { writes++; },
  } };
  const db = { $transaction: async (fn: (client: typeof tx) => unknown) => { transactions++; return fn(tx); } } as unknown as PrismaClient;
  const result = await importSalesHistory(db, input, plan.summary.checksum);
  assert.equal(result.inserted, 0);
  assert.equal(result.unchanged, 2);
  assert.equal(writes, 0);
  await assert.rejects(importSalesHistory(db, input, '0'.repeat(64)));
  assert.equal(transactions, 1);
  tx.historicalSale.findMany = async () => [{ sourceId: 1n, sourceHash: 'different' }];
  await assert.rejects(importSalesHistory(db, input, plan.summary.checksum));
  assert.equal(writes, 0);
});

test('inserta solo cabeceras nuevas en una transacción y transforma los IDs sin asociarlos a usuarios', async () => {
  const input = source();
  const plan = prepareSalesHistory(input);
  let saved: Record<string, unknown>[] = [];
  const db = { $transaction: async (fn: (tx: unknown) => unknown, options: unknown) => {
    assert.deepEqual(options, { isolationLevel: 'Serializable', timeout: 30000 });
    return fn({ historicalSale: {
      findMany: async () => [{ sourceId: 1n, sourceHash: plan.rows[0]!.sourceHash }],
      createMany: async ({ data }: { data: Record<string, unknown>[] }) => { saved = data; },
    } });
  } } as unknown as PrismaClient;
  const result = await importSalesHistory(db, input, plan.summary.checksum);
  assert.equal(result.inserted, 1);
  assert.equal(result.unchanged, 1);
  assert.equal(saved[0]!.sourceId, 2n);
  assert.equal(saved[0]!.sellerSourceId, 22n);
  assert.equal('sellerId' in saved[0]!, false);
});
