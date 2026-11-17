import test from 'node:test';
import assert from 'node:assert/strict';
import { Prisma, type PrismaClient } from '@prisma/client';
import { DomainError } from '../src/treasury/money.js';
import { receiptQuantity, receiptUnitCost, createReceipt, linkReceipt, cancelReceipt } from '../src/procurement/receipts.js';
import type { ReceiptInput } from '../src/procurement/types.js';
const code = (expected: string) => (error: unknown) => error instanceof DomainError && error.code === expected;
const decimal = (value: string) => new Prisma.Decimal(value);
const input: ReceiptInput = { supplierId: '20', reference: 'REMITO-1', receivedOn: '2026-01-01', reason: 'Recepción física de prueba', idempotencyKey: 'receipt-test-0001', lines: [{ skuId: '30', quantity: '0.125', unitCost: '123.456789' }] };
function fixture() {
  const actor = { id: 1n, role: { code: 'ADMIN' as const } };
  const writeOffs = { active: 0 };
  const user = { id: 1n, active: true, mustChangePassword: false, role: { code: 'ADMIN' } };
  const supplier = { id: 20n, personId: 21n, active: true, person: { id: 21n, name: 'Proveedor', active: true, deletedAt: null as Date | null } };
  const sku = { id: 30n, code: 'KG-30', unit: 'KG', active: true, deletedAt: null, tracksStock: true, sourceStock: decimal('10.123456'), sourceCost: decimal('12.345678'), product: { name: 'Granel', active: true, expiryType: 'NONE', nearExpiryDays: null, category: null } }; // F2.2: "no vence", así la fecha puede faltar (CA-VTO-02b).
  const documents = new Map<bigint, any>([[100n, { id: 100n, supplierId: 20n, reference: 'FC-100', cancelledAt: null }], [101n, { id: 101n, supplierId: 99n, reference: 'FC-101', cancelledAt: null }]]);
  const receipts: any[] = [], lines: any[] = [], lots: any[] = [], movements: any[] = [], audits: any[] = [];
  const operations = new Map<string, any>(); let opKey = '';
  const read = (id: bigint): any => { const row = receipts.find(r => r.id === id); return row ? { ...row, supplier, purchaseDocument: documents.get(row.purchaseDocumentId) ?? null, receiptLine_receipt: lines.filter(line => line.receiptId === id).map(line => ({ ...line, sku, lot: lots.find(lot => lot.id === line.lotId) })) } : null; };
  const tx = {
    async $queryRaw() { return []; },
    async $executeRaw(query: TemplateStringsArray, ...args: any[]) { if (query.join('?').includes('OperationRequest')) { const [, action, key, hash] = args; opKey = `${action}:${key}`; if (!operations.has(opKey)) operations.set(opKey, { id: BigInt(operations.size + 1), requestHash: hash, result: null }); } return 1; },
    user: { async findUnique() { return user; } },
    operationRequest: { async findUniqueOrThrow() { return operations.get(opKey); }, async update({ data }: any) { Object.assign(operations.get(opKey), data); } },
    supplier: { async findUnique() { return supplier; }, async findUniqueOrThrow() { return supplier; } }, sku: { async findMany() { return [sku]; } },
    purchaseDocument: { async findUnique({ where }: any) { return documents.get(where.id) ?? null; } },
    receipt: {
      async create({ data }: any) { if (receipts.some(row => row.reference === data.reference && row.supplierId === data.supplierId)) throw { code: 'P2002' }; const row = { id: BigInt(receipts.length + 1), cancelledAt: null, ...data }; receipts.push(row); return row; },
      async findUnique({ where }: any) { return read(where.id); }, async findUniqueOrThrow({ where }: any) { const row = read(where.id); assert(row); return row; },
      async update({ where, data }: any) { const row = receipts.find(r => r.id === where.id); Object.assign(row, data); return row; },
    },
    receiptLine: { async create({ data }: any) { const row = { id: BigInt(lines.length + 1), ...data }; lines.push(row); return row; } }, lot: { async create({ data }: any) { const row = { id: BigInt(lots.length + 1), ...data }; lots.push(row); return row; }, async update({ where, data }: any) { const row = lots.find(lot => lot.id === where.id); Object.assign(row, data); return row; }, async findUniqueOrThrow({ where }: any) { const row = lots.find(lot => lot.id === where.id); assert(row); return { actionState: 'ACTIVE', ...row }; } },
    warehouse: { async findUniqueOrThrow() { return { id: 40n }; } },
    // F2.3: la anulación mira el saldo del lote (aggregate) y deja su estado al día (lot.findUniqueOrThrow / update).
    stockMovement: { async aggregate({ where }: any) { return { _sum: { quantity: movements.filter(m => m.lotId === where.lotId).reduce((sum, m) => sum.plus(m.quantity), decimal('0')) } }; }, async create({ data }: any) { const row = { id: BigInt(movements.length + 1), ...data }; movements.push(row); return row; }, async findMany({ where }: any) { return movements.filter(m => lines.some(line => line.id === m.receiptLineId && line.receiptId === where.receiptLine.receiptId)); } },
    auditEvent: { async create({ data }: any) { audits.push(data); } },
    // D-127: las bajas vigentes de los lotes de la recepción (por defecto, ninguna).
    stockWriteOff: { async count() { return writeOffs.active; } },
  };
  const db = { async $transaction<T>(work: (tx: typeof tx) => Promise<T>) { return work(tx); } } as unknown as PrismaClient;
  return { db, actor, supplier, sku, documents, receipts, lines, lots, movements, audits, user, writeOffs };
}
test('receipt quantity and acquisition cost keep exact precision and reject coercion/fractional units', () => {
  assert.equal(receiptQuantity('0.125', 'KG').toString(), '0.125'); assert.equal(receiptUnitCost('123.456789').toString(), '123.456789');
  for (const value of ['0', '-1', '1e3', '0.0001', 1, '01']) assert.throws(() => receiptQuantity(value, 'KG'), code('INVALID_QUANTITY'));
  assert.throws(() => receiptQuantity('1.25', 'UNIT'), code('INVALID_QUANTITY')); assert.throws(() => receiptQuantity('1', 'PENDING'), code('INVALID_QUANTITY'));
  for (const value of ['-1', '1e2', '1.0000001', 1]) assert.throws(() => receiptUnitCost(value), code('INVALID_COST'));
});
test('physical receipt creates stock once, preserves source balances/costs and records unknown expiry explicitly', async () => {
  const f = fixture(); const result = await createReceipt(f.db, input, f.actor); assert.deepEqual(await createReceipt(f.db, input, f.actor), result);
  assert.equal(f.receipts.length, 1); assert.equal(f.lines.length, 1); assert.equal(f.movements.length, 1); assert.equal(f.movements[0].quantity.toString(), '0.125');
  assert.equal(f.lots[0].expiresOn, null); assert.equal(f.lots[0].supplierCode, null); assert.equal(f.lots[0].internalCode, `INT-${input.receivedOn.replaceAll('-', '')}-000001`); assert.equal(result.receipt.lines[0]!.unitCost, '123.456789');
  assert.equal(f.sku.sourceStock.toString(), '10.123456'); assert.equal(f.sku.sourceCost.toString(), '12.345678'); assert.equal(f.audits[0].changes.stockOnly, true);
  await assert.rejects(createReceipt(f.db, { ...input, idempotencyKey: 'receipt-another-key' }, f.actor), code('RECEIPT_REFERENCE_USED'));
});
test('receipt linking does not recreate stock/debt and cancellation appends compensation preserving original history', async () => {
  const f = fixture(); const created = await createReceipt(f.db, input, f.actor); const id = created.receipt.id;
  const linked = await linkReceipt(f.db, id, { purchaseDocumentId: '100', reason: 'Vincular factura recibida', idempotencyKey: 'receipt-link-0001' }, f.actor);
  assert.equal(linked.receipt.purchaseDocumentId, '100'); assert.equal(f.movements.length, 1);
  await assert.rejects(linkReceipt(f.db, id, { purchaseDocumentId: '101', reason: 'Documento ajeno', idempotencyKey: 'receipt-link-wrong' }, f.actor), code('DOCUMENT_UNAVAILABLE'));
  f.supplier.person.active = false;
  // D-127: con una baja vigente en su lote, la recepción no se anula.
  f.writeOffs.active = 1;
  await assert.rejects(cancelReceipt(f.db, id, { reason: 'Corregir recepción duplicada', idempotencyKey: 'receipt-cancel-blocked' }, f.actor), code('RECEIPT_HAS_WRITE_OFFS'));
  f.writeOffs.active = 0;
  const correction = { reason: 'Corregir recepción duplicada', idempotencyKey: 'receipt-cancel-0001' }; const cancelled = await cancelReceipt(f.db, id, correction, f.actor); assert.deepEqual(await cancelReceipt(f.db, id, correction, f.actor), cancelled);
  assert.equal(f.movements.length, 2); assert.equal(f.movements[0].quantity.toString(), '0.125'); assert.equal(f.movements[1].quantity.toString(), '-0.125'); assert.equal(f.movements.reduce((sum, row) => sum.plus(row.quantity), decimal('0')).toString(), '0');
  assert.equal(f.lines.length, 1); assert.equal(f.lines[0].unitCost.toString(), '123.456789'); assert.equal(f.receipts[0].reference, input.reference); assert.equal(f.audits.at(-1).changes.debtUnchanged, true);
  await assert.rejects(cancelReceipt(f.db, id, { ...correction, idempotencyKey: 'receipt-cancel-again' }, f.actor), code('RECEIPT_ALREADY_CANCELLED'));
});
