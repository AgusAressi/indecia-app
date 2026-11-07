import { Prisma, type Account, type PrismaClient } from '@prisma/client';
import { accountBalance, assertCashMovementAllowed, assertInitializedAccount, cashShiftOf, lockAccounts, runOperation, type Actor } from '../treasury/operation.js';
import { DomainError, money, requireId, validReason } from '../treasury/money.js';
import type { OutgoingInput, ReverseOutgoingInput, PageQuery } from './types.js';

export interface OutgoingComponentInput { method: 'CASH' | 'TRANSFER'; accountId: string; amount: string; reference?: string; }
export interface OutgoingAllocationInput { payableId: string; amount: string; }
export interface OutgoingPaymentInput {
  supplierId?: string; shiftId?: string; components: OutgoingComponentInput[];
  allocations: OutgoingAllocationInput[]; reason: string; idempotencyKey: string;
}
export interface OutgoingReversalInput { shiftId?: string; reason: string; idempotencyKey: string; }
function fail(status: number, code: string, message: string): never { throw new DomainError(status, code, message); }
export function validateOutgoingPayment(input: OutgoingPaymentInput) {
  validReason(input.reason);
  if (!Array.isArray(input.components) || !input.components.length || input.components.length > 10 || !Array.isArray(input.allocations) || !input.allocations.length || input.allocations.length > 200) fail(400, 'EMPTY_PAYMENT', 'Ingresá medios de pago y obligaciones a cancelar.');
  if (input.supplierId !== undefined) requireId(input.supplierId);
  if (input.shiftId !== undefined) requireId(input.shiftId);
  const ids = input.allocations.map(a => String(requireId(a.payableId)));
  if (new Set(ids).size !== ids.length) fail(400, 'DUPLICATE_ALLOCATION', 'No repitas una obligación dentro del pago.');
  for (const component of input.components) {
    requireId(component.accountId);
    if (!['CASH', 'TRANSFER'].includes(component.method)) fail(400, 'INVALID_METHOD', 'El pago admite efectivo o transferencia desde una cuenta propia.');
    if (component.reference !== undefined && (typeof component.reference !== 'string' || component.reference.length > 191)) fail(400, 'INVALID_REFERENCE', 'La referencia del pago no es válida.');
  }
  const total = input.components.reduce((s, c) => s.plus(money(c.amount, { positive: true })), new Prisma.Decimal(0));
  const applied = input.allocations.reduce((s, a) => s.plus(money(a.amount, { positive: true })), new Prisma.Decimal(0));
  if (!total.eq(applied)) fail(400, 'PAYMENT_NOT_ALLOCATED', 'El pago debe aplicarse completo; no se admiten anticipos ni sobrantes.');
  if (total.gt('999999999999.99')) fail(400, 'PAYMENT_TOO_LARGE', 'El pago supera el límite admitido.');
  return { total, payableIds: ids.map(BigInt).sort((a, b) => a < b ? -1 : a > b ? 1 : 0) };
}
function assertComponentAccount(component: OutgoingComponentInput, account: Account) {
  if (component.method === 'TRANSFER' && account.kind !== 'BANK') fail(400, 'TRANSFER_ACCOUNT_MISMATCH', 'La transferencia debe salir de una cuenta bancaria.');
  if (component.method === 'CASH' && !['PETTY_CASH', 'MAIN_CASH'].includes(account.kind)) fail(400, 'CASH_ACCOUNT_MISMATCH', 'El efectivo debe salir de una caja.');
}
// F1.2 (decisión de Agus): la administración opera efectivo de la caja menor sin turno propio. Si la caja tiene un
// turno abierto, el movimiento queda en ese turno; si no hay, queda en la caja sin turno. En cierre se rechaza (RT-29).
async function cashShift(tx: Prisma.TransactionClient, shiftValue: string | undefined, accountIds: bigint[]) {
  if (!accountIds.length) return null;
  if (accountIds.length > 1) fail(409, 'CASH_ACCOUNT_MISMATCH', 'El pago en efectivo debe salir de una sola caja menor.');
  const shift = await cashShiftOf(tx, accountIds[0]!);
  assertCashMovementAllowed(shift);
  if (shiftValue !== undefined && String(shift?.id) !== String(requireId(shiftValue))) fail(409, 'SHIFT_ACCOUNT_MISMATCH', 'El turno indicado no es el turno actual de la caja.');
  return shift;
}
async function lockSupplier(tx: Prisma.TransactionClient, supplierId: bigint) {
  const supplier = await tx.supplier.findUnique({ where: { id: supplierId }, select: { personId: true } });
  if (!supplier) fail(404, 'SUPPLIER_NOT_FOUND', 'Proveedor no encontrado.');
  await tx.$queryRaw`SELECT id FROM Person WHERE id=${supplier.personId} FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM Supplier WHERE id=${supplierId} FOR UPDATE`;
  // Existing debt may be settled even after a supplier is disabled; no new debt is created.
}

type Tx = Prisma.TransactionClient;
const paymentInclude = {
  supplier: { include: { person: true } }, components: true,
  allocations: { include: { payable: { include: { purchaseDocument: true, expense: true } } } },
} as const;
type PaymentRow = Prisma.OutgoingPaymentGetPayload<{ include: typeof paymentInclude }>;
function paymentDto(payment: PaymentRow) {
  return {
    id: String(payment.id), total: payment.total.toFixed(2), paidAt: payment.paidAt.toISOString(), reversedAt: payment.reversedAt?.toISOString() ?? null,
    supplierId: payment.supplierId ? String(payment.supplierId) : null, supplierName: payment.supplier?.person.name ?? null, reference: payment.reference,
    components: payment.components.map(c => ({ id: String(c.id), method: c.method, accountId: String(c.accountId), amount: c.amount.toFixed(2), reference: c.externalReference })),
    allocations: payment.allocations.map(a => ({ payableId: String(a.payableId), amount: a.amount.toFixed(2), reference: a.payable.purchaseDocument?.reference ?? a.payable.expense?.reference ?? '', kind: a.payable.purchaseDocumentId ? 'PURCHASE' : 'EXPENSE' })),
  };
}
async function lockedPayables(tx: Tx, ids: bigint[]) {
  await tx.$queryRaw`SELECT id FROM Payable WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`;
  return tx.payable.findMany({
    where: { id: { in: ids } },
    include: { purchaseDocument: true, expense: true, allocations: { where: { payment: { reversedAt: null } } } },
    orderBy: { id: 'asc' },
  });
}
export function prismaPayments(db: PrismaClient) {
  return {
    async payments(query: PageQuery) {
      const where: Prisma.OutgoingPaymentWhereInput = {
        ...(query.supplierId ? { supplierId: requireId(query.supplierId) } : {}),
        ...(query.q ? { OR: [{ reference: { contains: query.q } }, { supplier: { person: { name: { contains: query.q } } } }] } : {}),
      };
      const [rows, total] = await db.$transaction([
        db.outgoingPayment.findMany({ where, include: paymentInclude, orderBy: { id: 'desc' }, skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
        db.outgoingPayment.count({ where }),
      ]);
      return { payments: rows.map(paymentDto), total, page: query.page, pageSize: query.pageSize };
    },
    async createPayment(input: OutgoingInput, actor: Actor) {
      const { total, payableIds } = validateOutgoingPayment(input);
      if (input.reference !== undefined && (typeof input.reference !== 'string' || input.reference.length > 191)) fail(400, 'INVALID_REFERENCE', 'La referencia del pago no es válida.');
      const reason = validReason(input.reason)!;
      return runOperation(db, actor, 'outgoing.create', input.idempotencyKey, input, async (tx, ctx) => {
        const accounts = await lockAccounts(tx, input.components.map(c => requireId(c.accountId)));
        const byId = new Map(accounts.map(account => [String(account.id), account]));
        for (const component of input.components) {
          const account = byId.get(component.accountId)!;
          if (account.deletedAt) fail(409, 'ACCOUNT_UNAVAILABLE', 'La cuenta no está disponible.');
          assertComponentAccount(component, account);
          await assertInitializedAccount(tx, account);
        }
        const pettyAccounts = accounts.filter(account => account.kind === 'PETTY_CASH').map(account => account.id);
        const shift = await cashShift(tx, input.shiftId, pettyAccounts);
        if (input.supplierId) await lockSupplier(tx, requireId(input.supplierId));
        const payables = await lockedPayables(tx, payableIds);
        if (payables.length !== payableIds.length) fail(400, 'PAYABLE_UNAVAILABLE', 'Una de las obligaciones no está disponible.');
        const byPayable = new Map(payables.map(payable => [String(payable.id), payable]));
        const supplierId = input.supplierId ? requireId(input.supplierId) : null;
        for (const allocation of input.allocations) {
          const payable = byPayable.get(allocation.payableId)!;
          if (payable.supplierId !== supplierId) fail(400, 'SUPPLIER_MISMATCH', 'Las obligaciones deben pertenecer al mismo proveedor o contraparte.');
          if (payable.purchaseDocument?.cancelledAt || payable.expense?.cancelledAt || (!payable.purchaseDocument && !payable.expense)) fail(409, 'PAYABLE_UNAVAILABLE', 'La obligación está anulada o no está disponible.');
          const paid = payable.allocations.reduce((sum, row) => sum.plus(row.amount), new Prisma.Decimal(0));
          if (money(allocation.amount, { positive: true }).gt(payable.amount.minus(paid))) fail(409, 'OVERPAYMENT', 'El pago supera el saldo pendiente de una obligación.');
        }
        const byAccount = new Map<bigint, Prisma.Decimal>();
        for (const component of input.components) {
          const accountId = requireId(component.accountId);
          byAccount.set(accountId, (byAccount.get(accountId) ?? new Prisma.Decimal(0)).plus(money(component.amount, { positive: true })));
        }
        for (const [accountId, outgoing] of byAccount) if ((await accountBalance(tx, accountId)).lt(outgoing)) fail(409, 'INSUFFICIENT_FUNDS', 'El saldo de la cuenta no alcanza para registrar el pago.');
        const payment = await tx.outgoingPayment.create({ data: { operationKey: ctx.operationKey, paidAt: new Date(), total, reference: input.reference?.trim() || null, supplierId, authorId: ctx.actor.id, shiftId: shift?.id ?? null } });
        for (let index = 0; index < input.components.length; index++) {
          const inputComponent = input.components[index]!;
          const account = byId.get(inputComponent.accountId)!;
          const component = await tx.outflowComponent.create({ data: { paymentId: payment.id, accountId: account.id, amount: money(inputComponent.amount, { positive: true }), method: inputComponent.method, externalReference: inputComponent.reference?.trim() || null } });
          await tx.accountMovement.create({ data: { accountId: account.id, amount: component.amount.negated(), postedAt: new Date(), originKey: `outgoing:${payment.id}:component:${index}`, outflowComponentId: component.id, shiftId: account.kind === 'PETTY_CASH' ? shift?.id ?? null : null, authorId: ctx.actor.id } });
        }
        for (const allocation of input.allocations) await tx.payableAllocation.create({ data: { paymentId: payment.id, payableId: requireId(allocation.payableId), amount: money(allocation.amount, { positive: true }) } });
        await tx.auditEvent.create({ data: { actorId: ctx.actor.id, action: 'outgoing.created', entity: 'OutgoingPayment', entityId: String(payment.id), reason, changes: { total: total.toFixed(2), supplierId: input.supplierId ?? null, allocations: input.allocations, componentCount: input.components.length } } });
        return { payment: paymentDto(await tx.outgoingPayment.findUniqueOrThrow({ where: { id: payment.id }, include: paymentInclude })) };
      }, 'procurement.manage');
    },
    async reversePayment(value: string, input: ReverseOutgoingInput, actor: Actor) {
      const paymentId = requireId(value), reason = validReason(input.reason)!;
      if (input.shiftId !== undefined) requireId(input.shiftId);
      return runOperation(db, actor, 'outgoing.reverse', input.idempotencyKey, { id: value, ...input }, async (tx, ctx) => {
        const before = await tx.outgoingPayment.findUnique({ where: { id: paymentId }, include: { components: true, allocations: true } });
        if (!before) fail(404, 'OUTGOING_NOT_FOUND', 'Pago no encontrado.');
        const accounts = await lockAccounts(tx, before.components.map(c => c.accountId));
        if (accounts.some(account => account.deletedAt)) fail(409, 'ACCOUNT_UNAVAILABLE', 'Reactivá la cuenta para registrar la reversión.');
        const pettyAccounts = accounts.filter(account => account.kind === 'PETTY_CASH').map(account => account.id);
        const shift = await cashShift(tx, input.shiftId, pettyAccounts);
        await tx.$queryRaw`SELECT id FROM OutgoingPayment WHERE id=${paymentId} FOR UPDATE`;
        const payment = await tx.outgoingPayment.findUniqueOrThrow({ where: { id: paymentId } });
        if (payment.reversedAt) fail(409, 'OUTGOING_ALREADY_REVERSED', 'El pago ya está revertido.');
        const payableIds = [...new Set(before.allocations.map(allocation => allocation.payableId))].sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
        if (payableIds.length) await lockedPayables(tx, payableIds);
        const byId = new Map(accounts.map(account => [account.id, account]));
        for (const component of before.components) await tx.accountMovement.create({ data: { accountId: component.accountId, amount: component.amount, postedAt: new Date(), originKey: `outgoing-reverse:${paymentId}:component:${component.id}`, outflowComponentId: component.id, shiftId: byId.get(component.accountId)!.kind === 'PETTY_CASH' ? shift?.id ?? null : null, authorId: ctx.actor.id } });
        const reversedAt = new Date();
        await tx.outgoingPayment.update({ where: { id: paymentId }, data: { reversedAt } });
        await tx.auditEvent.create({ data: { actorId: ctx.actor.id, action: 'outgoing.reversed', entity: 'OutgoingPayment', entityId: value, reason, changes: { originalTotal: payment.total.toFixed(2), originalShiftId: payment.shiftId ? String(payment.shiftId) : null, correctionShiftId: shift ? String(shift.id) : null, allocationIds: before.allocations.map(a => String(a.id)) } } });
        return { payment: paymentDto(await tx.outgoingPayment.findUniqueOrThrow({ where: { id: paymentId }, include: paymentInclude })) };
      }, 'procurement.manage');
    },
  };
}
