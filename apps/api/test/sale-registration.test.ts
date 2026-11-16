import test from 'node:test';
import assert from 'node:assert/strict';
import { Prisma, type PrismaClient } from '@prisma/client';
import { prismaCommerceStore } from '../src/commerce/store.js';
import { requestDigest } from '../src/treasury/operation.js';
import type { ConfirmSaleInput } from '../src/commerce/types.js';

// D-30: una fecha de hace años solo la carga administración, con motivo.
test('venta fechada en el pasado (administración, con motivo) cobra al consumidor final en el turno actual, audita y reintenta sin duplicar', async () => {
  // Doble de persistencia: ejercita el store real sin generar movimientos en la base local.
  const actor = { id: 7n, role: { code: 'ADMIN' as const } };
  const account = { id: 4n, active: true, currency: 'ARS', kind: 'PETTY_CASH' };
  // F1.2 (CA-CAJ-04): el turno lo abrió otra persona (99); la vendedora 7 vende y cobra en él y queda como autora.
  const shift = { id: 3n, userId: 99n, accountId: account.id, status: 'OPEN' };
  const sku = { id: 2n, unit: 'UNIT', sourceStock: new Prisma.Decimal(5), tracksStock: true, product: { name: 'Producto sintético' }, basePrice_sku: [{ amount: new Prisma.Decimal(100) }] };
  const stock: any[] = [], movements: any[] = [], receipts: any[] = [], audits: any[] = [], adjustments: any[] = [];
  const tickets: any[] = []; let sequence = 0n;
  let sale: any, operation: any, input: ConfirmSaleInput;
  const tx: any = {
    $queryRaw: async () => [], $executeRaw: async () => 1,
    user: { findUnique: async () => ({ ...actor, active: true, mustChangePassword: false }) },
    operationRequest: {
      findUniqueOrThrow: async () => operation ??= { id: 1n, requestHash: requestDigest(input), result: null },
      update: async ({ data }: any) => { operation.result = data.result; },
    },
    account: { findMany: async () => [account], findUnique: async () => account },
    accountOpening: { count: async () => 1 }, shift: { findUnique: async () => shift },
    saleSequence: { update: async () => ({ lastValue: ++sequence }) },
    saleTicket: { create: async ({data}:any) => { tickets.push(data); return data; } },
    sku: { findMany: async () => [sku], findUniqueOrThrow: async () => ({ tracksStock: true }) },
    commercePolicy: { findUnique: async () => null }, stockOpening: { findMany: async () => [], findFirst: async () => null }, lot: { findMany: async () => [] }, // F2.3: todavía sin apertura ni lotes
    accountantExport: { findUnique: async () => null }, paymentMethodDiscountRule: { findMany: async () => [] }, parameter: { findUnique: async () => null },
    stockMovement: { groupBy: async () => [], create: async ({ data }: any) => { stock.push(data); return data; } },
    sale: {
      create: async ({ data }: any) => sale = { ...data, id: 11n, createdAt: new Date(), cancelledAt: null },
      findUniqueOrThrow: async () => ({ ...sale, saleLine_sale: [], collectible_sale: { paymentAllocation_collectible: [{ amount: new Prisma.Decimal(90) }] } }),
      findUnique: async () => ({ ...sale, saleLine_sale: [], collectible_sale: { paymentAllocation_collectible: [{ amount: new Prisma.Decimal(90) }] } }),
    },
    warehouse: { findUniqueOrThrow: async () => ({ id: 1n }) },
    saleLine: { create: async ({ data }: any) => ({ ...data, id: 12n }) },
    priceAdjustment: { create: async ({ data }: any) => { adjustments.push(data); return data; } },
    collectible: {
      create: async () => ({ id: 13n }),
      findUnique: async () => ({ customerId: null, currency: 'ARS', amount: new Prisma.Decimal(90), paymentAllocation_collectible: [], sale }),
    },
    paymentReceipt: { create: async ({ data }: any) => { receipts.push(data); return { ...data, id: 14n }; } },
    paymentComponent: { create: async ({ data }: any) => ({ ...data, id: 15n }) },
    accountMovement: { create: async ({ data }: any) => { movements.push(data); return data; } },
    paymentAllocation: { create: async () => ({}) },
    auditEvent: { create: async ({ data }: any) => { audits.push(data); } },
  };
  const db = { ...tx, $transaction: async (fn: (client: any) => unknown) => fn(tx) } as unknown as PrismaClient;
  const store = prismaCommerceStore(db);
  const body = { businessDate: '2000-01-01', businessDateReason: 'Venta ficticia olvidada', saleDiscountPercent: '10', discountReason: 'Cliente ficticio frecuente', lines: [{ skuId: '2', quantity: '1' }], payments: [{ method: 'CASH' as const, accountId: '4', amount: '90.00' }] };
  const quote = await store.quote(body, actor);
  input = { ...body, shiftId: '3', idempotencyKey: 'synthetic-date-123', quoteHash: quote.quoteHash };
  const result: any = await store.confirm(input, actor);
  assert.equal(result.sale.businessDate, '2000-01-01'); assert.equal(result.sale.pending, '0.00');
  assert.equal(result.sale.number,'0002-00000001'); assert.equal(result.ticket.number,result.sale.number);
  assert.equal(tickets[0].email.create.status,'NO_RECIPIENT'); assert.equal(result.ticket.lines[0].discountPercent,'10');
  assert.equal(sale.sellerId, actor.id); assert.equal(sale.shiftId, shift.id);
  assert.ok(stock[0].postedAt >= sale.createdAt); assert.ok(receipts[0].receivedAt >= sale.createdAt);
  assert.ok(movements[0].postedAt >= sale.createdAt); assert.equal(movements[0].shiftId, shift.id); assert.equal(movements[0].authorId, actor.id); assert.equal(receipts[0].authorId, actor.id);
  assert.equal(adjustments[0].ruleSnapshot.source, 'SALE_MANUAL'); assert.equal(adjustments[0].authorId, actor.id);
  // RT-29: con la caja en cierre, una venta nueva en efectivo se rechaza (los otros medios se prueban con MySQL).
  const savedOperation = operation, savedInput = input; shift.status = 'CLOSING'; operation = undefined;
  const closingInput = { ...input, idempotencyKey: 'synthetic-closing-123' }; input = closingInput;
  await assert.rejects(store.confirm(closingInput, actor), (error: any) => error.code === 'SHIFT_CLOSING');
  shift.status = 'OPEN'; input = savedInput; operation = savedOperation;
  const audit = audits.find(event => event.action === 'sale.confirmed');
  assert.equal(audit.changes.businessDate, '2000-01-01'); assert.equal(audit.changes.registeredAt, sale.createdAt.toISOString()); assert.equal(audit.changes.saleDiscountPercent, '10');
  assert.equal(audit.changes.businessDateReason, 'Venta ficticia olvidada'); assert.equal(audit.changes.discountReason, 'Cliente ficticio frecuente');
  assert.equal(adjustments[0].reason, 'Cliente ficticio frecuente');
  assert.equal((await store.confirm(input, actor) as any).sale.id, result.sale.id);
  assert.equal(stock.length, 1); assert.equal(movements.length, 1); assert.equal(receipts.length, 1);
  assert.equal(tickets.length,1); assert.equal(sequence,1n);
  input = { ...input, businessDate: '2000-01-02' };
  await assert.rejects(() => store.confirm(input, actor), { code: 'IDEMPOTENCY_CONFLICT' });
  assert.equal(movements.length, 1);
  // El detalle del vendedor también se acota por día real de registro, nunca por una fecha elegida.
  const seller = { id: 7n, role: { code: 'SELLER' as const } };
  assert.equal((await store.sale('11', seller) as any).sale.id, '11');
  sale.createdAt = new Date('2000-01-01T12:00:00Z');
  await assert.rejects(() => store.sale('11', seller), { code: 'SALE_NOT_FOUND' });
});
