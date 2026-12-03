import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Prisma, type PrismaClient } from '@prisma/client';
import { fefoCompare, lotWarning, openingQuantity, planFefo, type LotCandidate } from '../src/inventory/stock.js';
import { createDatabase } from '../src/database.js';
import { prismaCommerceStore } from '../src/commerce/store.js';
import { createReceipt, cancelReceipt } from '../src/procurement/receipts.js';
import { prismaProductsStore } from '../src/products.js';
import { openStock, stockOf } from '../src/inventory/stock.js';
import { businessDate } from '../src/commerce/calculation.js';
import { disablePaymentMethodDiscountRules } from './support/discount-rules.js';

const D = (value: string | number) => new Prisma.Decimal(value);
const lot = (id: number, expiresOn: string | null, balance: string, receivedOn: string | null = '2026-11-01'): LotCandidate => ({ id: BigInt(id), expiresOn, receivedOn, balance: D(balance) });
const plain = (takes: ReturnType<typeof planFefo>) => takes.map(t => [t.lotId === null ? null : Number(t.lotId), t.quantity.toString(), t.warning]);

test('CA-VTO-08: lote A (5, vence 10/11) y B (8, vence 30/11); se venden 7 → 5 del A y 2 del B', () => {
  assert.deepEqual(plain(planFefo([lot(2, '2026-11-30', '8'), lot(1, '2026-11-10', '5')], D(7), '2026-11-01', 7)), [[1, '5', null], [2, '2', null]]);
});

test('M-03: con un lote sin fecha de 3, se venden 3 de ese y 4 del A, ninguna del B', () => {
  assert.deepEqual(plain(planFefo([lot(1, '2026-11-10', '5'), lot(2, '2026-11-30', '8'), lot(3, null, '3')], D(7), '2026-11-01', 7)), [[3, '3', null], [1, '4', null]]);
});

test('orden: sin fecha primero (el más viejo primero), después vencimiento, recepción e id', () => {
  const lots = [lot(5, '2026-12-01', '1', '2026-11-05'), lot(4, '2026-12-01', '1', '2026-11-02'), lot(3, null, '1', '2026-11-03'), lot(2, null, '1', '2026-11-01'), lot(1, '2026-11-20', '1'), lot(6, '2026-12-01', '1', '2026-11-02')];
  assert.deepEqual([...lots].sort(fefoCompare).map(l => Number(l.id)), [2, 3, 1, 4, 6, 5]);
});

test('RF-VEN-05 / M-03: si no alcanza, el resto sale sin lote con NO_STOCK (no se inventa un lote)', () => {
  assert.deepEqual(plain(planFefo([lot(1, '2026-12-01', '2')], D('3.5'), '2026-11-01', 7)), [[1, '2', null], [null, '1.5', 'NO_STOCK']]);
  assert.deepEqual(plain(planFefo([], D(1), '2026-11-01', 7)), [[null, '1', 'NO_STOCK']]);
  assert.deepEqual(plain(planFefo([lot(1, null, '0'), lot(2, null, '-1')], D(1), '2026-11-01', 7)), [[null, '1', 'NO_STOCK']], 'lotes sin saldo no entran');
});

test('D-109/D-112: sin base de stock (ni apertura ni lote recibido), el faltante se registra igual pero sin el aviso NO_STOCK', () => {
  assert.deepEqual(plain(planFefo([lot(1, null, '1')], D(3), '2026-11-01', 7, false)), [[1, '1', null], [null, '2', null]]);
  assert.deepEqual(plain(planFefo([], D(1), '2026-11-01', 7, true)), [[null, '1', 'NO_STOCK']]);
});

test('RF-VTO-09 / RN-VTO-03: advierte vencido o vence pronto según la fecha del comprobante, sin bloquear; sin fecha, nada', () => {
  assert.deepEqual(plain(planFefo([lot(1, '2026-10-31', '1'), lot(2, '2026-11-05', '1'), lot(3, '2026-12-31', '1')], D(3), '2026-11-01', 7)), [[1, '1', 'EXPIRED'], [2, '1', 'NEAR'], [3, '1', null]]);
  assert.equal(lotWarning(null, '2026-11-01', 7), null);
  // "No vence" (D-87): sin umbral, nunca NEAR; D-121: una fecha pasada tampoco avisa "vencido".
  assert.equal(lotWarning('2026-11-02', '2026-11-01', null), null);
  assert.equal(lotWarning('2026-10-01', '2026-11-01', null), null);
  // Venta importada (MIG-11) con fecha anterior: se evalúa con la fecha del comprobante, no la de hoy.
  assert.equal(lotWarning('2026-11-03', '2026-11-01', 7), 'NEAR');
});

test('D-102: el conteo de apertura es entero para unidades, hasta 3 decimales para granel, nunca negativo', () => {
  assert.equal(openingQuantity('12', 'UNIT').toString(), '12');
  assert.equal(openingQuantity('0.125', 'KG').toString(), '0.125');
  assert.equal(openingQuantity('0', 'UNIT').toString(), '0');
  for (const [value, unit] of [['1.5', 'UNIT'], ['0.1234', 'KG'], ['-1', 'KG'], ['1e3', 'KG'], [3, 'UNIT']] as const) assert.throws(() => openingQuantity(value, unit), (e: { code?: string }) => e.code === 'INVALID_OPENING_QUANTITY');
  assert.throws(() => openingQuantity('1', 'PENDING'), (e: { code?: string }) => e.code === 'PRODUCT_UNIT_PENDING');
});

// MySQL de prueba (datos ficticios; todo en una transacción que se revierte). STOCK_DB_TEST=1 y una base local *_dev.
test('MySQL: FEFO al vender, anulación al mismo lote, lote dado de baja, apertura, recepción anulada y consistencia', { skip: process.env.STOCK_DB_TEST !== '1' }, async () => {
  const url = new URL(process.env.DATABASE_URL ?? '');
  assert.ok(['localhost', '127.0.0.1'].includes(url.hostname) && url.pathname.endsWith('_dev'), 'Solo base local *_dev');
  const db = createDatabase(), marker = `f23-${randomUUID().slice(0, 10)}`, rollback = new Error('ROLLBACK_F23');
  try {
    await assert.rejects(db.$transaction(async tx => {
      await disablePaymentMethodDiscountRules(tx); // las reglas por medio de pago dependen del día (ver el ayudante)
      const role = await tx.role.upsert({ where: { code: 'ADMIN' }, create: { code: 'ADMIN' }, update: {} });
      const user = await tx.user.create({ data: { login: marker, passwordHash: 'not-an-authentication-credential', roleId: role.id, mustChangePassword: false } });
      const A = { id: user.id, role: { code: 'ADMIN' as const } };
      const account = await tx.account.create({ data: { code: marker, name: marker, kind: 'PETTY_CASH' } });
      const shift = await tx.shift.create({ data: { accountId: account.id, userId: user.id, openedAt: new Date(), openingCash: '0' } });
      const customer = await tx.customer.create({ data: { creditEnabled: true, person: { create: { name: `${marker} cliente` } } } });
      const supplier = await tx.supplier.create({ data: { person: { create: { name: `${marker} proveedor` } } } });
      const cat = await tx.category.create({ data: { name: `${marker} rubro`, expiryType: 'SHORT', nearExpiryDays: 7 } });
      const sku = await tx.sku.create({ data: { code: marker, unit: 'UNIT', tracksStock: true, sourceStock: '0', product: { create: { name: 'Yogur ficticio', categoryId: cat.id } }, basePrice_sku: { create: { amount: '100', validFrom: new Date(Date.now() - 60000) } } } });
      // D-109: el producto principal tiene apertura (en 0), así su faltante avisa NO_STOCK.
      const warehouse = await tx.warehouse.upsert({ where: { name: 'Depósito principal' }, create: { name: 'Depósito principal' }, update: {} });
      await openStock(tx, { skuId: sku.id, quantity: '0', cutoff: new Date(Date.now() - 60000), sourceKey: `${marker}:zero`, warehouseId: warehouse.id });
      const scoped = new Proxy(tx, { get: (target, key) => key === '$transaction' ? (fn: ((client: typeof tx) => unknown) | Promise<unknown>[]) => Array.isArray(fn) ? Promise.all(fn) : fn(tx) : (target as never)[key] }) as unknown as PrismaClient;
      const today = businessDate(), plus = (days: number) => new Date(new Date(`${today}T12:00:00Z`).getTime() + days * 86_400_000).toISOString().slice(0, 10);
      const balances = async () => Object.fromEntries((await tx.lot.findMany({ where: { skuId: sku.id }, orderBy: { id: 'asc' } })).map(l => [String(l.id), l.actionState]));
      const lotSum = async (lotId: bigint) => (await tx.stockMovement.aggregate({ where: { lotId }, _sum: { quantity: true } }))._sum.quantity?.toString() ?? '0';

      // Dos recepciones: A (5, vence en 3 días: "vence pronto") y B (8, vence en 20 días).
      const rA: any = await createReceipt(scoped, { supplierId: String(supplier.id), reference: `${marker}-A`, receivedOn: today, idempotencyKey: `${marker}-ra`, lines: [{ skuId: String(sku.id), quantity: '5', expiresOn: plus(3) }] }, A);
      const rB: any = await createReceipt(scoped, { supplierId: String(supplier.id), reference: `${marker}-B`, receivedOn: today, idempotencyKey: `${marker}-rb`, lines: [{ skuId: String(sku.id), quantity: '8', expiresOn: plus(20) }] }, A);
      const lotA = BigInt((await tx.receiptLine.findFirstOrThrow({ where: { receiptId: BigInt(rA.receipt.id) } })).lotId!), lotB = BigInt((await tx.receiptLine.findFirstOrThrow({ where: { receiptId: BigInt(rB.receipt.id) } })).lotId!);

      const store = prismaCommerceStore(scoped, false);
      const sell = async (quantity: string, key: string) => {
        const body = { customerId: String(customer.id), lines: [{ skuId: String(sku.id), quantity }], payments: [] };
        const quote: any = await store.quote(body, A);
        return { quote, sale: await store.confirm({ ...body, shiftId: String(shift.id), idempotencyKey: key, quoteHash: quote.quoteHash }, A) as any };
      };
      // CA-VTO-08 con la base: 7 → 5 del A (advierte "vence pronto") y 2 del B. La vista previa ya lo avisaba.
      const first = await sell('7', `${marker}-s1`);
      assert.deepEqual(first.quote.lines[0].lotWarnings, ['NEAR']);
      assert.equal(await lotSum(lotA), '0'); assert.equal(await lotSum(lotB), '6');
      assert.equal((await balances())[String(lotA)], 'EXHAUSTED');
      const moves = await tx.stockMovement.findMany({ where: { saleLine: { saleId: BigInt(first.sale.sale.id) } }, orderBy: { id: 'asc' } });
      assert.deepEqual(moves.map(m => [m.lotId === null ? null : String(m.lotId), m.quantity.toString(), m.warning]), [[String(lotA), '-5', 'NEAR'], [String(lotB), '-2', null]]);
      // El detalle de la venta muestra de qué lote salió y la advertencia.
      const detail: any = await store.sales({ page: 1, pageSize: 10, number: first.sale.sale.number }, A);
      const lots = detail.sales[0].lines[0].lots;
      assert.deepEqual(lots.map((l: any) => [l.quantity, l.warning]), [['5', 'NEAR'], ['2', null]]);

      // Faltante: se venden 10 con 6 en lotes → 6 del B y 4 sin lote con NO_STOCK; el total queda en -4.
      const second = await sell('10', `${marker}-s2`);
      const shortage = await tx.stockMovement.findFirstOrThrow({ where: { saleLine: { saleId: BigInt(second.sale.sale.id) }, lotId: null } });
      assert.equal(shortage.quantity.toString(), '-4'); assert.equal(shortage.warning, 'NO_STOCK');
      assert.equal((await stockOf(tx, [{ id: sku.id, sourceStock: D(0) }])).get(String(sku.id))!.toString(), '-4');

      // La anulación devuelve al mismo lote y lo reactiva.
      await store.cancelSale!(first.sale.sale.id, { reason: 'Anulación ficticia', idempotencyKey: `${marker}-c1` } as never, A);
      assert.equal(await lotSum(lotA), '5'); assert.equal((await balances())[String(lotA)], 'ACTIVE');

      // D-105: un lote dado de baja no se reactiva; la compensación queda sin lote, RETURNED_TO_WRITTEN_OFF y el lote de origen.
      const third = await sell('2', `${marker}-s3`);
      const fromA = await tx.stockMovement.findFirstOrThrow({ where: { saleLine: { saleId: BigInt(third.sale.sale.id) }, lotId: lotA } });
      assert.equal(fromA.quantity.toString(), '-2');
      const writeOff = await tx.stockAdjustment.create({ data: { skuId: sku.id, quantity: '-3', reason: 'Baja ficticia (F2.6)', authorId: user.id } });
      await tx.stockMovement.create({ data: { skuId: sku.id, warehouseId: fromA.warehouseId, lotId: lotA, adjustmentId: writeOff.id, quantity: '-3', postedAt: new Date(), originKey: `${marker}:writeoff` } });
      await tx.lot.update({ where: { id: lotA }, data: { actionState: 'WRITTEN_OFF' } }); // F2.6 hará esto con su operación; acá, preparado a mano.
      const stockBefore = (await stockOf(tx, [{ id: sku.id, sourceStock: D(0) }])).get(String(sku.id))!;
      await store.cancelSale!(third.sale.sale.id, { reason: 'Anulación ficticia', idempotencyKey: `${marker}-c3` } as never, A);
      assert.equal((await balances())[String(lotA)], 'WRITTEN_OFF'); assert.equal(await lotSum(lotA), '0');
      const returned = await tx.stockMovement.findFirstOrThrow({ where: { originKey: { startsWith: `sale-cancel:${third.sale.sale.id}:` } } });
      assert.deepEqual([returned.lotId, String(returned.sourceLotId), returned.warning, returned.quantity.toString()], [null, String(lotA), 'RETURNED_TO_WRITTEN_OFF', '2']);
      assert.equal((await stockOf(tx, [{ id: sku.id, sourceStock: D(0) }])).get(String(sku.id))!.toString(), stockBefore.plus(2).toString(), 'el total vuelve a ser el de antes de la venta');

      // D-106: anular la recepción B, ya vendida en parte, no deja el lote negativo; el resto sale sin lote.
      const bBefore = D(await lotSum(lotB));
      await cancelReceipt(scoped, rB.receipt.id, { reason: 'Recepción duplicada', idempotencyKey: `${marker}-cr` }, A);
      assert.equal(await lotSum(lotB), '0'); assert.equal((await balances())[String(lotB)], 'EXHAUSTED');
      const rest = await tx.stockMovement.findFirstOrThrow({ where: { originKey: { startsWith: 'receipt-cancel:' }, lotId: null, sourceLotId: lotB } });
      assert.equal(rest.quantity.toString(), D(8).minus(bBefore).negated().toString()); assert.equal(rest.warning, 'NO_STOCK');

      // D-102: apertura idempotente; con 0 queda inicializado sin lote.
      const sku2 = await tx.sku.create({ data: { code: `${marker}-2`, unit: 'KG', tracksStock: true, sourceStock: '99.12345', product: { create: { name: 'Granel ficticio' } } } });
      const open = await openStock(tx, { skuId: sku2.id, quantity: '2.5', cutoff: new Date(), sourceKey: `${marker}:open`, warehouseId: warehouse.id });
      assert.equal(open.created, true);
      assert.deepEqual(await openStock(tx, { skuId: sku2.id, quantity: '2.5', cutoff: new Date(), sourceKey: `${marker}:open`, warehouseId: warehouse.id }), { ...open, created: false });
      const openLot = await tx.lot.findUniqueOrThrow({ where: { id: open.lotId! } });
      assert.deepEqual([openLot.origin, openLot.expiresOn, openLot.actionState], ['OPENING', null, 'ACTIVE']);
      // Desde la apertura, sourceStock deja de sumarse (D-103): el stock es 2,5, no 99,12345 + 2,5.
      assert.equal((await stockOf(tx, [{ id: sku2.id, sourceStock: D('99.12345') }])).get(String(sku2.id))!.toString(), '2.5');
      const zero = await openStock(tx, { skuId: sku.id, quantity: '0', cutoff: new Date(), sourceKey: `${marker}:zero`, warehouseId: warehouse.id });
      assert.equal(zero.lotId, null); assert.equal(zero.created, false);

      // `seguridad` B-1: la vendedora no ve los lotes de un producto deshabilitado; administración sí.
      const products = prismaProductsStore(scoped);
      await tx.product.update({ where: { id: (await tx.sku.findUniqueOrThrow({ where: { id: sku.id } })).productId }, data: { active: false } });
      assert.equal(await products.lots!(sku.id, { id: user.id, role: { code: 'SELLER' } }), null);
      assert.ok((await products.lots!(sku.id, A))!.lots.length > 0);
      // `seguridad` B-2: una venta anulada no devuelve unidades a un lote cuya recepción se anuló.
      const sku3 = await tx.sku.create({ data: { code: `${marker}-3`, unit: 'UNIT', tracksStock: true, sourceStock: '0', product: { create: { name: 'Leche ficticia', categoryId: cat.id } }, basePrice_sku: { create: { amount: '100', validFrom: new Date(Date.now() - 60000) } } } });
      const rC: any = await createReceipt(scoped, { supplierId: String(supplier.id), reference: `${marker}-C`, receivedOn: today, idempotencyKey: `${marker}-rc`, lines: [{ skuId: String(sku3.id), quantity: '10', expiresOn: plus(20) }] }, A);
      const lotC = BigInt((await tx.receiptLine.findFirstOrThrow({ where: { receiptId: BigInt(rC.receipt.id) } })).lotId!);
      const bodyC = { customerId: String(customer.id), lines: [{ skuId: String(sku3.id), quantity: '4' }], payments: [] };
      const quoteC: any = await store.quote(bodyC, A);
      const saleC: any = await store.confirm({ ...bodyC, shiftId: String(shift.id), idempotencyKey: `${marker}-sc`, quoteHash: quoteC.quoteHash }, A);
      await cancelReceipt(scoped, rC.receipt.id, { reason: 'Recepción mal cargada', idempotencyKey: `${marker}-crc` }, A);
      await store.cancelSale!(saleC.sale.id, { reason: 'Anulación ficticia', idempotencyKey: `${marker}-csc` } as never, A);
      assert.equal(await lotSum(lotC), '0'); assert.equal((await tx.lot.findUniqueOrThrow({ where: { id: lotC } })).actionState, 'EXHAUSTED');
      const backC = await tx.stockMovement.findFirstOrThrow({ where: { originKey: { startsWith: `sale-cancel:${saleC.sale.id}:` } } });
      assert.deepEqual([backC.lotId, String(backC.sourceLotId), backC.warning], [null, String(lotC), 'RETURNED_TO_WRITTEN_OFF']);
      assert.equal((await stockOf(tx, [{ id: sku3.id, sourceStock: D(0) }])).get(String(sku3.id))!.toString(), '0', 'el total del SKU queda exacto');

      // D-109/D-112: un producto sin ninguna base de stock (ni apertura ni lote recibido) vende con faltante sin lote, sin el
      // aviso, ni en la vista previa ni en el movimiento.
      const sku4 = await tx.sku.create({ data: { code: `${marker}-4`, unit: 'UNIT', tracksStock: true, sourceStock: '0', product: { create: { name: 'Producto nuevo ficticio', categoryId: cat.id } }, basePrice_sku: { create: { amount: '100', validFrom: new Date(Date.now() - 60000) } } } });
      const sellShort = async (skuId: bigint, key: string) => {
        const body = { customerId: String(customer.id), lines: [{ skuId: String(skuId), quantity: '5' }], payments: [] };
        const quote: any = await store.quote(body, A);
        const sale: any = await store.confirm({ ...body, shiftId: String(shift.id), idempotencyKey: key, quoteHash: quote.quoteHash }, A);
        const short = await tx.stockMovement.findFirstOrThrow({ where: { saleLine: { saleId: BigInt(sale.sale.id) }, lotId: null } });
        return { preview: quote.lines[0].lotWarnings, warning: short.warning, quantity: short.quantity.toString() };
      };
      assert.deepEqual(await sellShort(sku4.id, `${marker}-sn`), { preview: [], warning: null, quantity: '-5' });
      // D-112: con al menos un lote recibido (aunque esté agotado), el faltante sí avisa.
      assert.deepEqual(await sellShort(sku3.id, `${marker}-s3n`), { preview: ['NO_STOCK'], warning: 'NO_STOCK', quantity: '-5' });
      // Consistencia (D-104): EXHAUSTED ⇒ saldo 0; ACTIVE ⇒ saldo > 0; ningún lote negativo.
      for (const l of await tx.lot.findMany({ where: { skuId: { in: [sku.id, sku2.id, sku3.id, sku4.id] } } })) {
        const sum = D(await lotSum(l.id));
        assert.ok(!sum.lt(0), `lote ${l.id} negativo`);
        if (l.actionState === 'EXHAUSTED') assert.ok(sum.isZero(), `lote ${l.id} agotado con saldo`);
        if (l.actionState === 'ACTIVE') assert.ok(sum.gt(0), `lote ${l.id} activo sin saldo`);
      }
      throw rollback;
    }, { timeout: 120000 }), error => error === rollback);
  } finally { await db.$disconnect(); }
});
