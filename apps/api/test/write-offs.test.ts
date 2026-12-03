import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Prisma, type PrismaClient } from '@prisma/client';
import { monthRange, writeOffCost, writeOffDto, writeOffQuantity, writeOffUnitCost, registerWriteOff, cancelWriteOff, setWriteOffCost, writeOffReport } from '../src/inventory/write-offs.js';
import { lotDateStatus } from '../src/inventory/expiry.js';
import { cancelReceipt } from '../src/procurement/receipts.js';
import { countQuantity, parseCount, planProductCount, registerCount, stockControl } from '../src/inventory/counts.js';
import type { LotCandidate } from '../src/inventory/stock.js';
import { openStock, stockOf } from '../src/inventory/stock.js';
import { createDatabase } from '../src/database.js';
import { prismaCommerceStore } from '../src/commerce/store.js';
import { createReceipt, setLineCost } from '../src/procurement/receipts.js';
import { businessDate } from '../src/commerce/calculation.js';
import { disablePaymentMethodDiscountRules } from './support/discount-rules.js';

// F2.6 · Baja por merma y ajuste por conteo (RF-VTO-10, RF-VTO-15; CA-VTO-10, CA-VTO-15, CP-SEG-01; D-16, D-17, D-122).
const D = (value: string | number) => new Prisma.Decimal(value);
const lot = (id: number, expiresOn: string | null, balance: string, receivedOn: string | null = '2026-11-01'): LotCandidate => ({ id: BigInt(id), expiresOn, receivedOn, balance: D(balance) });
const code = (expected: string) => (error: { code?: string }) => error.code === expected;

test('baja: cantidad mayor que 0, entera para unidades y con hasta 3 decimales para granel', () => {
  assert.equal(writeOffQuantity('3', 'UNIT').toString(), '3');
  assert.equal(writeOffQuantity('0.250', 'KG').toString(), '0.25');
  for (const [value, unit] of [['0', 'UNIT'], ['1.5', 'UNIT'], ['0.1234', 'KG'], ['-1', 'KG'], ['1e2', 'KG'], [2, 'UNIT']] as const) assert.throws(() => writeOffQuantity(value, unit), code('INVALID_QUANTITY'));
  assert.throws(() => writeOffQuantity('1', 'PENDING'), code('PRODUCT_UNIT_PENDING'));
});

test('D-16: el costo de la baja sale del renglón de la recepción, del sourceCost (apertura o conteo) o queda pendiente', () => {
  const cost = (origin: string, receipt: string | null, source: string | null, quantity: string, last: string | null = null) => {
    const result = writeOffCost(origin, receipt === null ? null : D(receipt), source === null ? null : D(source), D(quantity), last === null ? null : D(last));
    return [result.unitCost?.toString() ?? null, result.totalCost?.toString() ?? null];
  };
  // CA-VTO-10: 3 budines a $1.000 = $3.000.
  assert.deepEqual(cost('RECEIPT', '1000', '999', '3'), ['1000', '3000']);
  assert.deepEqual(cost('OPENING', null, '250.5', '2'), ['250.5', '501']);
  assert.deepEqual(cost('COUNT', null, '10', '1'), ['10', '10']);
  // D-126: lote de conteo → último costo de recepción del producto, después sourceCost, después pendiente.
  assert.deepEqual(cost('COUNT', null, '10', '2', '7.5'), ['7.5', '15']);
  assert.deepEqual(cost('COUNT', null, null, '2'), [null, null]);
  assert.deepEqual(cost('OPENING', null, '10', '1', '7.5'), ['10', '10'], 'la apertura sigue con el sourceCost (D-16)');
  assert.deepEqual(cost('RECEIPT', null, '999', '3'), [null, null], 'costo pendiente: no usa el sourceCost para un lote recibido');
  assert.deepEqual(cost('OPENING', null, null, '1'), [null, null]);
  assert.deepEqual(cost('RECEIPT', '0.333333', null, '0.125'), ['0.333333', '0.04'], 'el total se redondea a 2 decimales');
});

test('CP-SEG-01: la vendedora no recibe ningún campo de costo en la baja; administración sí', () => {
  const row = { id: 1n, lotId: 2n, skuId: 3n, quantity: D(3), reason: 'EXPIRED', businessDate: new Date('2026-11-16T00:00:00Z'), unitCost: D(1000), totalCost: D(3000), cancelledAt: null, lot: { actionState: 'WRITTEN_OFF' } } as never;
  const seller = writeOffDto(row, 'SELLER') as Record<string, unknown>;
  assert.deepEqual(Object.keys(seller).filter(key => /cost/i.test(key)), []);
  assert.equal(JSON.stringify(seller).includes('1000'), false);
  assert.deepEqual([(writeOffDto(row, 'ADMIN') as Record<string, unknown>).totalCost, (writeOffDto(row, 'SUPERADMIN') as Record<string, unknown>).costPending], ['3000', false]);
});

test('CA-VTO-15 / D-17: el sistema dice 12 (14 en lotes, −2 sin lote), se cuentan 10 → +2 al balde, −4 por FEFO, neto −2', () => {
  const plan = planProductCount(D(-2), [lot(2, '2026-12-30', '6'), lot(1, '2026-12-01', '8')], D(10));
  assert.deepEqual([plan.system.toString(), plan.net.toString(), plan.bucketMove?.toString(), plan.surplus], ['12', '-2', '2', null]);
  assert.deepEqual(plan.lotMoves.map(move => [Number(move.lotId), move.quantity.toString()]), [[1, '-4']], 'primero el que vence antes');
  // Faltan más de lo que tiene el primer lote: sigue con el siguiente.
  assert.deepEqual(planProductCount(D(0), [lot(2, '2026-12-30', '6'), lot(1, '2026-12-01', '8')], D(3)).lotMoves.map(move => [Number(move.lotId), move.quantity.toString()]), [[1, '-8'], [2, '-3']]);
  // Sobrante: va a un lote nuevo de conteo; un balde positivo (unidades fuera de lote) también vuelve a 0.
  const surplus = planProductCount(D(3), [lot(1, null, '5')], D(9));
  assert.deepEqual([surplus.system.toString(), surplus.net.toString(), surplus.bucketMove?.toString(), surplus.surplus?.toString(), surplus.lotMoves.length], ['8', '1', '-3', '4', 0]);
  // Sin diferencias ni balde: nada que mover, pero el conteo queda registrado.
  const same = planProductCount(D(0), [lot(1, null, '5')], D(5));
  assert.deepEqual([same.net.toString(), same.bucketMove, same.lotMoves.length, same.surplus], ['0', null, 0, null]);
  assert.deepEqual([planProductCount(D(-4), [], D(0)).bucketMove?.toString(), planProductCount(D(-4), [], D(0)).net.toString()], ['4', '4']);
});

test('conteo: lo contado no es negativo, cada producto va una vez y hasta 100 renglones, con motivo', () => {
  assert.equal(countQuantity('0', 'UNIT').toString(), '0');
  assert.throws(() => countQuantity('1.5', 'UNIT'), code('INVALID_COUNT'));
  assert.throws(() => countQuantity('-1', 'KG'), code('INVALID_COUNT'));
  const ok = parseCount({ lines: [{ skuId: '1', counted: '2' }, { skuId: '2', lotId: '9', counted: '0.5', reason: 'Lote contado' }], reason: 'Comparación semanal', idempotencyKey: 'k' });
  assert.deepEqual(ok.lines.map(line => [String(line.skuId), line.lotId === null ? null : String(line.lotId), line.reason]), [['1', null, null], ['2', '9', 'Lote contado']]);
  assert.throws(() => parseCount({ lines: [{ skuId: '1', counted: '2' }, { skuId: '1', lotId: '3', counted: '1' }], reason: 'Comparación semanal', idempotencyKey: 'k' }), code('DUPLICATE_PRODUCT'));
  assert.throws(() => parseCount({ lines: [], reason: 'Comparación semanal', idempotencyKey: 'k' }), code('INVALID_LINES'));
  assert.throws(() => parseCount({ lines: Array.from({ length: 101 }, (_, i) => ({ skuId: String(i + 1), counted: '1' })), reason: 'Comparación semanal', idempotencyKey: 'k' }), code('INVALID_LINES'));
  assert.throws(() => parseCount({ lines: [{ skuId: '1', counted: '2' }], reason: ' ', idempotencyKey: 'k' }), code('REASON_REQUIRED'));
  assert.throws(() => parseCount({ lines: [{ skuId: '1', counted: 2 as never }], reason: 'Comparación', idempotencyKey: 'k' }), code('INVALID_FIELDS'));
});

test('D-126: el costo que completa A y S no es negativo y tiene hasta 6 decimales', () => {
  assert.equal(writeOffUnitCost('1250.5').toString(), '1250.5');
  for (const value of ['-1', '1.1234567', '1e3', '', 5]) assert.throws(() => writeOffUnitCost(value), code('INVALID_COST'));
});

test('D-129: un producto "no vence" muestra "no aplica", tenga o no fecha; los demás, su estado', () => {
  assert.equal(lotDateStatus('2026-10-01', '2026-11-01', null), 'NOT_APPLICABLE');
  assert.equal(lotDateStatus(null, '2026-11-01', null), 'NOT_APPLICABLE');
  assert.equal(lotDateStatus('2026-10-01', '2026-11-01', 7), 'EXPIRED');
  assert.equal(lotDateStatus(null, '2026-11-01', 7), 'UNKNOWN');
});

test('informe: el mes va del primer día al primero del mes siguiente', () => {
  assert.deepEqual(monthRange('2026-11'), { from: '2026-11-01', to: '2026-12-01' });
  assert.deepEqual(monthRange('2026-12'), { from: '2026-12-01', to: '2027-01-01' });
  assert.throws(() => monthRange('2026-13'), code('INVALID_MONTH'));
});

// MySQL de prueba (datos ficticios; todo en una transacción que se revierte). STOCK_DB_TEST=1 y una base local *_dev.
test('MySQL: baja por merma, costo pendiente, anulación, FEFO y ajuste por conteo (CA-VTO-10, CA-VTO-15, CP-SEG-01)', { skip: process.env.STOCK_DB_TEST !== '1' }, async () => {
  const url = new URL(process.env.DATABASE_URL ?? '');
  assert.ok(['localhost', '127.0.0.1'].includes(url.hostname) && url.pathname.endsWith('_dev'), 'Solo base local *_dev');
  const db = createDatabase(), marker = `f26-${randomUUID().slice(0, 10)}`, rollback = new Error('ROLLBACK_F26');
  try {
    await assert.rejects(db.$transaction(async tx => {
      await disablePaymentMethodDiscountRules(tx); // las reglas por medio de pago dependen del día (ver el ayudante)
      const roleA = await tx.role.upsert({ where: { code: 'ADMIN' }, create: { code: 'ADMIN' }, update: {} });
      const roleV = await tx.role.upsert({ where: { code: 'SELLER' }, create: { code: 'SELLER' }, update: {} });
      const admin = await tx.user.create({ data: { login: `${marker}-a`, passwordHash: 'not-an-authentication-credential', roleId: roleA.id, mustChangePassword: false } });
      const seller = await tx.user.create({ data: { login: `${marker}-v`, passwordHash: 'not-an-authentication-credential', roleId: roleV.id, mustChangePassword: false } });
      const A = { id: admin.id, role: { code: 'ADMIN' as const } }, V = { id: seller.id, role: { code: 'SELLER' as const } };
      const account = await tx.account.create({ data: { code: marker, name: marker, kind: 'PETTY_CASH' } });
      const shift = await tx.shift.create({ data: { accountId: account.id, userId: admin.id, openedAt: new Date(), openingCash: '0' } });
      const customer = await tx.customer.create({ data: { creditEnabled: true, person: { create: { name: `${marker} cliente` } } } });
      const supplier = await tx.supplier.create({ data: { person: { create: { name: `${marker} proveedor` } } } });
      const cat = await tx.category.create({ data: { name: `${marker} rubro`, expiryType: 'SHORT', nearExpiryDays: 7 } });
      const warehouse = await tx.warehouse.upsert({ where: { name: 'Depósito principal' }, create: { name: 'Depósito principal' }, update: {} });
      const newSku = (suffix: string, extra: Partial<Prisma.SkuUncheckedCreateInput> = {}) => tx.sku.create({ data: { code: `${marker}-${suffix}`, unit: 'UNIT', tracksStock: true, sourceStock: '0', ...extra as object, product: { create: { name: `Producto ficticio ${suffix}`, categoryId: cat.id } }, basePrice_sku: { create: { amount: '100', validFrom: new Date(Date.now() - 60000) } } } });
      const scoped = new Proxy(tx, { get: (target, key) => key === '$transaction' ? (fn: ((client: typeof tx) => unknown) | Promise<unknown>[]) => Array.isArray(fn) ? Promise.all(fn) : fn(tx) : (target as never)[key] }) as unknown as PrismaClient;
      const today = businessDate(), plus = (days: number) => new Date(new Date(`${today}T12:00:00Z`).getTime() + days * 86_400_000).toISOString().slice(0, 10);
      const lotSum = async (lotId: bigint) => D((await tx.stockMovement.aggregate({ where: { lotId }, _sum: { quantity: true } }))._sum.quantity?.toString() ?? '0');
      const stateOf = async (lotId: bigint) => (await tx.lot.findUniqueOrThrow({ where: { id: lotId } })).actionState;
      const receive = async (skuId: bigint, quantity: string, key: string, expiresOn: string | null, unitCost?: string) => {
        const receipt: any = await createReceipt(scoped, { supplierId: String(supplier.id), reference: `${marker}-${key}`, receivedOn: today, idempotencyKey: `${marker}-${key}`, lines: [{ skuId: String(skuId), quantity, expiresOn: expiresOn ?? undefined, ...(unitCost ? { unitCost } : {}) }] }, A);
        const line = await tx.receiptLine.findFirstOrThrow({ where: { receiptId: BigInt(receipt.receipt.id) } });
        return { receiptId: receipt.receipt.id as string, lineId: String(line.id), lotId: line.lotId! };
      };
      const store = prismaCommerceStore(scoped, false);
      const sell = async (skuId: bigint, quantity: string, key: string) => {
        const body = { customerId: String(customer.id), lines: [{ skuId: String(skuId), quantity }], payments: [] };
        const quote: any = await store.quote(body, A);
        return await store.confirm({ ...body, shiftId: String(shift.id), idempotencyKey: `${marker}-${key}`, quoteHash: quote.quoteHash }, A) as any;
      };
      const writeOff = (actor: typeof A | typeof V, lotId: bigint, quantity: string, reason: string, key: string) => registerWriteOff(scoped, { lotId: String(lotId), quantity, reason, idempotencyKey: `${marker}-${key}` }, actor) as Promise<any>;

      // CA-VTO-10 y CP-SEG-01: la vendedora da de baja 3 budines vencidos a $1.000; no ve el costo; el lote queda dado de baja.
      const budin = await newSku('budin');
      const r1 = await receive(budin.id, '3', 'r1', plus(2), '1000');
      const w1 = await writeOff(V, r1.lotId, '3', 'EXPIRED', 'w1');
      assert.deepEqual(Object.keys(w1.writeOff).filter((key: string) => /cost/i.test(key)), [], 'la vendedora no recibe costos');
      assert.deepEqual([w1.writeOff.lotState, (await lotSum(r1.lotId)).toString(), await stateOf(r1.lotId)], ['WRITTEN_OFF', '0', 'WRITTEN_OFF']);
      // Idempotente: el reintento devuelve lo mismo y no duplica.
      assert.deepEqual(await writeOff(V, r1.lotId, '3', 'EXPIRED', 'w1'), w1);
      assert.equal(await tx.stockWriteOff.count({ where: { lotId: r1.lotId } }), 1);
      const report: any = await writeOffReport(scoped, today.slice(0, 7));
      const row = report.writeOffs.find((item: any) => item.id === w1.writeOff.id);
      assert.deepEqual([row.unitCost, row.totalCost, row.reason, row.author], ['1000', '3000', 'EXPIRED', `${marker}-v`]);
      assert.ok(D(report.totals.EXPIRED).gte(3000));
      // Un lote dado de baja no admite otra baja ni sale en el FEFO.
      await assert.rejects(writeOff(A, r1.lotId, '1', 'BROKEN', 'w1b'), code('LOT_WRITTEN_OFF'));
      // `revisor` M-5: una venta después de la baja total no sale del lote dado de baja (queda sin lote).
      const after1 = await sell(budin.id, '1', 's1');
      const out1 = await tx.stockMovement.findFirstOrThrow({ where: { saleLine: { saleId: BigInt(after1.sale.id) } } });
      assert.deepEqual([out1.lotId, out1.warning], [null, 'NO_STOCK']);
      await store.cancelSale!(after1.sale.id, { reason: 'Anulación ficticia', idempotencyKey: `${marker}-c1s` } as never, A);

      // D-16: costo pendiente; se completa al cargar el costo del renglón. Más que el saldo: 409.
      const pan = await newSku('pan');
      const r2 = await receive(pan.id, '5', 'r2', plus(10));
      await assert.rejects(writeOff(V, r2.lotId, '6', 'BROKEN', 'w2x'), code('WRITE_OFF_EXCEEDS_BALANCE'));
      const w2 = await writeOff(A, r2.lotId, '2', 'BROKEN', 'w2');
      assert.deepEqual([w2.writeOff.costPending, w2.writeOff.unitCost, w2.writeOff.lotState], [true, null, 'ACTIVE'], 'una baja parcial deja el lote activo');
      await setLineCost(scoped, r2.receiptId, r2.lineId, { unitCost: '500', reason: 'Llegó la factura', idempotencyKey: `${marker}-cost2` }, A);
      const completed = await tx.stockWriteOff.findUniqueOrThrow({ where: { id: BigInt(w2.writeOff.id) } });
      assert.deepEqual([completed.unitCost?.toString(), completed.totalCost?.toString()], ['500', '1000']);

      // D-16: lote de apertura → sourceCost del SKU.
      const granel = await newSku('granel', { unit: 'KG', sourceCost: '250' });
      const opening = await openStock(tx, { skuId: granel.id, quantity: '4', cutoff: new Date(Date.now() - 60000), sourceKey: `${marker}:open`, warehouseId: warehouse.id });
      const w3 = await writeOff(A, opening.lotId!, '0.5', 'BROKEN', 'w3');
      assert.deepEqual([w3.writeOff.unitCost, w3.writeOff.totalCost], ['250', '125']);

      // D-105 con una baja real: se vende 1 del lote, se da de baja el resto; anular la venta no reactiva el lote.
      const yogur = await newSku('yogur');
      const r4 = await receive(yogur.id, '4', 'r4', plus(3), '100');
      const sale4 = await sell(yogur.id, '1', 's4');
      await writeOff(V, r4.lotId, '3', 'EXPIRED', 'w4');
      await store.cancelSale!(sale4.sale.id, { reason: 'Anulación ficticia', idempotencyKey: `${marker}-c4` } as never, A);
      assert.equal(await stateOf(r4.lotId), 'WRITTEN_OFF');
      const back = await tx.stockMovement.findFirstOrThrow({ where: { originKey: { startsWith: `sale-cancel:${sale4.sale.id}:` } } });
      assert.deepEqual([back.lotId, String(back.sourceLotId), back.warning], [null, String(r4.lotId), 'RETURNED_TO_WRITTEN_OFF']);

      // Anular una baja: solo A y S, con motivo; vuelve al lote y lo reactiva; una segunda vez da 409.
      await assert.rejects(cancelWriteOff(scoped, w1.writeOff.id, { reason: 'Era otro lote', idempotencyKey: `${marker}-cw1v` }, V), code('OPERATION_PERMISSION_REQUIRED'));
      const c1: any = await cancelWriteOff(scoped, w1.writeOff.id, { reason: 'Era otro lote', idempotencyKey: `${marker}-cw1` }, A);
      assert.deepEqual([c1.writeOff.cancelled, (await lotSum(r1.lotId)).toString(), await stateOf(r1.lotId)], [true, '3', 'ACTIVE']);
      await assert.rejects(cancelWriteOff(scoped, w1.writeOff.id, { reason: 'Otra vez', idempotencyKey: `${marker}-cw1b` }, A), code('WRITE_OFF_ALREADY_CANCELLED'));
      const after: any = await writeOffReport(scoped, today.slice(0, 7));
      assert.equal(after.writeOffs.find((item: any) => item.id === w1.writeOff.id).cancelled, true);
      // Entre los dos informes: se anuló la de $3.000 y se sumó la del yogur (3 × $100).
      assert.equal(D(report.totals.EXPIRED).minus(after.totals.EXPIRED).toString(), '2700', 'la anulada deja de sumar');

      // CA-VTO-15: el sistema dice 12 (14 en lotes y −2 sin lote). Lote A de 10, se venden 12 (−2 sin lote); llega B de 14.
      const leche = await newSku('leche');
      await receive(leche.id, '10', 'r5a', plus(5));
      await sell(leche.id, '12', 's5');
      const r5b = await receive(leche.id, '14', 'r5b', plus(20));
      const control: any = await stockControl(scoped);
      const pending = control.products.find((item: any) => item.skuId === String(leche.id));
      assert.deepEqual([control.opened, pending.withoutLot, pending.inLots, pending.total, pending.sources.sales.quantity], [true, '-2', '14', '12', '-2']);
      // La vendedora no puede ajustar (403).
      const count = (actor: typeof A | typeof V, lines: { skuId: string; lotId?: string; counted: string }[], key: string) => registerCount(scoped, { lines, reason: 'Faltante sin lote', idempotencyKey: `${marker}-${key}` }, actor) as Promise<any>;
      await assert.rejects(count(V, [{ skuId: String(leche.id), counted: '10' }], 'k0'), code('OPERATION_PERMISSION_REQUIRED'));
      const k1 = await count(A, [{ skuId: String(leche.id), counted: '10' }], 'k1');
      assert.deepEqual([k1.adjustments[0].system, k1.adjustments[0].counted, k1.adjustments[0].net], ['12', '10', '-2']);
      const adjustment = await tx.stockAdjustment.findUniqueOrThrow({ where: { id: BigInt(k1.adjustments[0].adjustmentId) } });
      assert.deepEqual([adjustment.authorId, adjustment.reason, adjustment.quantity.toString()], [admin.id, 'Faltante sin lote', '-2']);
      assert.equal((await stockOf(tx, [{ id: leche.id, sourceStock: D(0) }])).get(String(leche.id))!.toString(), '10');
      assert.equal((await lotSum(r5b.lotId)).toString(), '10');
      assert.equal((await stockControl(scoped)).products.some((item: any) => item.skuId === String(leche.id)), false, 'el balde quedó en 0');
      const audit = await tx.auditEvent.findFirstOrThrow({ where: { action: 'stock.adjusted', entityId: k1.adjustments[0].adjustmentId } });
      assert.equal(audit.actorId, admin.id);

      // Sobrante (va a un lote de conteo) y conteo de un lote concreto, en una sola operación.
      const k2 = await count(A, [{ skuId: String(leche.id), counted: '13' }, { skuId: String(pan.id), lotId: String(r2.lotId), counted: '2' }], 'k2');
      const countLot = await tx.lot.findUniqueOrThrow({ where: { id: BigInt(k2.adjustments[0].countLotId) } });
      assert.deepEqual([countLot.origin, countLot.expiresOn, (await lotSum(countLot.id)).toString(), k2.adjustments[0].net], ['COUNT', null, '3', '3']);
      assert.deepEqual([k2.adjustments[1].system, k2.adjustments[1].net, (await lotSum(r2.lotId)).toString()], ['3', '-1', '2']);
      // Contar un lote dado de baja: 409 (se cuenta el producto entero).
      await assert.rejects(count(A, [{ skuId: String(yogur.id), lotId: String(r4.lotId), counted: '1' }], 'k3'), (error: { code?: string; message?: string }) => error.code === 'LOT_WRITTEN_OFF' && error.message!.startsWith(`Producto ${marker}-yogur:`));

      // D-127: una recepción con bajas vigentes no se anula (409); anulada la baja, sí.
      const tostada = await newSku('tostada');
      const r6 = await receive(tostada.id, '4', 'r6', plus(30), '90');
      const w6 = await writeOff(A, r6.lotId, '1', 'BROKEN', 'w6');
      await assert.rejects(cancelReceipt(scoped, r6.receiptId, { reason: 'Recepción duplicada', idempotencyKey: `${marker}-cr6` }, A), code('RECEIPT_HAS_WRITE_OFFS'));
      await cancelWriteOff(scoped, w6.writeOff.id, { reason: 'Error de carga', idempotencyKey: `${marker}-cw6` }, A);
      await cancelReceipt(scoped, r6.receiptId, { reason: 'Recepción duplicada', idempotencyKey: `${marker}-cr6b` }, A);
      assert.equal((await lotSum(r6.lotId)).toString(), '0');

      // D-126: la baja de un lote de conteo sin ningún costo queda pendiente; A y S la completan con motivo (la vendedora
      // recibe 403), una sola vez. Con un costo de recepción del producto, la siguiente lo toma.
      const wc = await writeOff(A, countLot.id, '1', 'BROKEN', 'wc');
      assert.equal(wc.writeOff.costPending, true);
      await assert.rejects(setWriteOffCost(scoped, wc.writeOff.id, { unitCost: '300', reason: 'Costo de la factura', idempotencyKey: `${marker}-sc0` }, V), code('OPERATION_PERMISSION_REQUIRED'));
      const sc: any = await setWriteOffCost(scoped, wc.writeOff.id, { unitCost: '300', reason: 'Costo de la factura', idempotencyKey: `${marker}-sc1` }, A);
      assert.deepEqual([sc.writeOff.unitCost, sc.writeOff.totalCost, sc.writeOff.costPending], ['300', '300', false]);
      assert.equal(await tx.auditEvent.count({ where: { action: 'stock.write_off.cost.set', entityId: wc.writeOff.id, actorId: admin.id } }), 1);
      await assert.rejects(setWriteOffCost(scoped, wc.writeOff.id, { unitCost: '1', reason: 'Otra vez', idempotencyKey: `${marker}-sc2` }, A), code('WRITE_OFF_COST_SET'));
      // D-132: la baja pendiente de un lote de recepción no se completa a mano (409); su costo viene del renglón.
      const wr = await writeOff(A, r5b.lotId, '1', 'BROKEN', 'wr');
      assert.equal(wr.writeOff.costPending, true);
      await assert.rejects(setWriteOffCost(scoped, wr.writeOff.id, { unitCost: '1', reason: 'A mano', idempotencyKey: `${marker}-sc3` }, A), code('WRITE_OFF_COST_FROM_RECEIPT'));
      await setLineCost(scoped, r5b.receiptId, r5b.lineId, { unitCost: '450', reason: 'Llegó la factura', idempotencyKey: `${marker}-cost5b` }, A);
      assert.equal((await tx.stockWriteOff.findUniqueOrThrow({ where: { id: BigInt(wr.writeOff.id) } })).unitCost?.toString(), '450', 'se completa desde la recepción');
      const wc2 = await writeOff(A, countLot.id, '1', 'EXPIRED', 'wc2');
      assert.deepEqual([wc2.writeOff.unitCost, wc2.writeOff.totalCost], ['450', '450']);

      // Consistencia (D-104): EXHAUSTED ⇒ saldo 0; ACTIVE ⇒ saldo > 0; WRITTEN_OFF ⇒ saldo 0; ningún lote negativo.
      for (const l of await tx.lot.findMany({ where: { sku: { code: { startsWith: marker } } } })) {
        const sum = await lotSum(l.id);
        assert.ok(!sum.lt(0), `lote ${l.id} negativo`);
        if (l.actionState !== 'ACTIVE') assert.ok(sum.isZero(), `lote ${l.id} ${l.actionState} con saldo`);
        else assert.ok(sum.gt(0), `lote ${l.id} activo sin saldo`);
      }
      throw rollback;
    }, { timeout: 120000 }), error => error === rollback);
  } finally { await db.$disconnect(); }
});
