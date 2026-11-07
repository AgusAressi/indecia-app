import { createHash } from 'node:crypto';
import { Prisma, type Account, type PrismaClient, type Shift } from '@prisma/client';
import { isRole, permissionsByRole, type RoleCode } from '../auth/policy.js';
import { DomainError } from './money.js';
export interface Actor { id: bigint; role: { code: RoleCode }; }
export interface OperationContext { actor: Actor; operationId: bigint; operationKey: string; }
function stable(value: unknown): unknown {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(stable);
  return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, entry]) => [key, stable(entry)]));
}
export function requestDigest(payload: unknown): string { return createHash('sha256').update(JSON.stringify(stable(payload))).digest('hex'); }
export async function runOperation<T>(db: PrismaClient, actor: { id: bigint; role: { code: string } }, action: string, key: string, payload: unknown, work: (tx: Prisma.TransactionClient, context: OperationContext) => Promise<T>, requiredPermission?: string): Promise<T> {
  if (typeof key !== 'string' || !/^[A-Za-z0-9._:-]{8,120}$/.test(key)) throw new DomainError(400, 'INVALID_IDEMPOTENCY_KEY', 'La operación necesita un identificador válido.');
  const hash = requestDigest(payload);
  return db.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM User WHERE id = ${actor.id} FOR UPDATE`;
    const current = await tx.user.findUnique({ where: { id: actor.id }, include: { role: true } });
    if (!current?.active || current.mustChangePassword || !isRole(current.role.code)) throw new DomainError(403, 'ACCOUNT_NOT_ALLOWED', 'La cuenta no puede realizar esta operación.');
    const permission = requiredPermission ?? ({ 'account.create':'config.manage', 'account.opening':'config.manage', 'shift.open':'shifts.open.own', 'shift.opening.count':'shifts.open.own','shift.close':'shifts.close.own', 'shift.closing.start':'shifts.close.own', 'shift.closing.cancel':'shifts.close.own', 'account.transfer':'treasury.manage', 'shift.adjust':'treasury.manage' } as Record<string,string>)[action];
    if (!permission || !permissionsByRole[current.role.code].includes(permission)) throw new DomainError(403, 'OPERATION_PERMISSION_REQUIRED', 'No tenés permiso para esta operación.');
    await tx.$executeRaw`INSERT INTO OperationRequest (actorId, action, requestKey, requestHash) VALUES (${actor.id}, ${action}, ${key}, ${hash}) ON DUPLICATE KEY UPDATE id=id`;
    const request = await tx.operationRequest.findUniqueOrThrow({ where: { actorId_action_requestKey: { actorId: actor.id, action, requestKey: key } } });
    await tx.$queryRaw`SELECT id FROM OperationRequest WHERE id=${request.id} FOR UPDATE`;
    if (request.requestHash !== hash) throw new DomainError(409, 'IDEMPOTENCY_CONFLICT', 'Ese identificador ya se utilizó con datos distintos.');
    if (request.result !== null) return request.result as T;
    const result = await work(tx, { actor: { id: current.id, role: { code: current.role.code } }, operationId: request.id, operationKey: `operation:${request.id}` });
    const json = JSON.parse(JSON.stringify(result, (_key, item) => typeof item === 'bigint' ? String(item) : item)) as Prisma.InputJsonValue;
    await tx.operationRequest.update({ where: { id: request.id }, data: { result: json, completedAt: new Date() } });
    return result;
  }, { isolationLevel: 'ReadCommitted', maxWait: 15000, timeout: 30000 });
}
export async function lockAccounts(tx: Prisma.TransactionClient, ids: bigint[]): Promise<Account[]> {
  const sorted = [...new Set(ids)].sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
  if (!sorted.length) return [];
  await tx.$queryRaw`SELECT id FROM Account WHERE id IN (${Prisma.join(sorted)}) ORDER BY id FOR UPDATE`;
  const accounts = await tx.account.findMany({ where: { id: { in: sorted } }, orderBy: { id: 'asc' } });
  if (accounts.length !== sorted.length || accounts.some(account => !account.active || account.currency !== 'ARS')) throw new DomainError(409, 'ACCOUNT_UNAVAILABLE', 'La cuenta no está disponible para esta operación.');
  return accounts;
}
/**
 * F1.2 (M-14): el turno es de la caja, no de la persona. Devuelve el turno abierto o en cierre de la caja (bloqueado)
 * o null si no hay. El llamador ya bloqueó la caja con lockAccounts, así que abrir, empezar a cerrar y cobrar se
 * serializan sobre la misma fila (orden de bloqueo: cuentas → turno).
 */
export async function cashShiftOf(tx: Prisma.TransactionClient, accountId: bigint): Promise<Shift | null> {
  const rows = await tx.shift.findMany({ where: { accountId, status: { in: ['OPEN', 'CLOSING'] } }, orderBy: { id: 'asc' }, take: 2 });
  if (rows.length > 1) throw new DomainError(409, 'AMBIGUOUS_OPEN_SHIFT', 'Hay más de un turno abierto en la caja. Requiere revisión.');
  if (!rows[0]) return null;
  await tx.$queryRaw`SELECT id FROM Shift WHERE id=${rows[0].id} FOR UPDATE`;
  const shift = await tx.shift.findUniqueOrThrow({ where: { id: rows[0].id } });
  return shift.status === 'CONFIRMED' ? null : shift;
}
/** Mientras se cuenta el efectivo (en cierre) no entra ni sale efectivo de la caja (RT-29). */
export function assertCashMovementAllowed(shift: Shift | null): void {
  if (shift?.status === 'CLOSING') throw new DomainError(409, 'SHIFT_CLOSING', 'La caja está cerrando: no se aceptan movimientos de efectivo hasta que se confirme o se cancele el cierre.');
}
export async function assertInitializedAccount(tx: Prisma.TransactionClient, account: Account): Promise<void> {
  if (!await tx.accountOpening.count({ where: { accountId: account.id } })) throw new DomainError(409, 'OPENING_REQUIRED', 'Primero registrá el saldo inicial de la cuenta.');
}
export async function accountBalance(tx: Prisma.TransactionClient, accountId: bigint): Promise<Prisma.Decimal> {
  const sum = await tx.accountMovement.aggregate({ where: { accountId }, _sum: { amount: true } });
  return sum._sum.amount ?? new Prisma.Decimal(0);
}
