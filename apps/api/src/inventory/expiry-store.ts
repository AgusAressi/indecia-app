import type { Prisma, PrismaClient } from '@prisma/client';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { isRole } from '../auth/policy.js';
import { runOperation, type Actor } from '../treasury/operation.js';
import { DomainError } from '../treasury/money.js';
import { EXPIRY_TYPES, resolveExpiry, validNearDays, type ExpiryLevel, type ExpiryType, type ResolvedExpiry } from './expiry.js';

// F2.1 (RF-VTO-01, RF-VTO-03, RN-VTO-02; D-85 a D-87 de dudas): tipo de vencimiento y umbral por rubro, subrubro y
// producto. Lo editan administración y superadmin (`inventory.manage`), con motivo, idempotencia y auditoría del antes y
// el después, en una sola transacción (runOperation). No hay datos sensibles: la vendedora ve el valor efectivo en el
// producto, pero no esta configuración.

export const NEAR_DAYS_PARAMETER = 'expiry.nearDays.default';
/** Solo si faltara la fila de la semilla (la migración crea el parámetro en 30, D-86). */
export const FALLBACK_NEAR_DAYS = 30;

export interface ExpiryInput { expiryType?: ExpiryType | null; nearExpiryDays?: number | null; reason: string; idempotencyKey: string }
export interface CategoryExpiryDto {
  id: string; name: string; parentId: string | null;
  expiryType: ExpiryType | null; nearExpiryDays: number | null;
  /** Lo que vale para un producto de esta categoría sin excepción propia. */
  effective: ResolvedExpiry;
}
export interface ProductExpiryDto { id: string; expiryType: ExpiryType | null; nearExpiryDays: number | null; effective: ResolvedExpiry }
export interface ExpiryStore {
  categories(): Promise<{ categories: CategoryExpiryDto[]; generalNearDays: number }>;
  setCategory(id: string, input: ExpiryInput, actor: Actor): Promise<{ category: CategoryExpiryDto }>;
  setProduct(skuId: string, input: ExpiryInput, actor: Actor): Promise<{ product: ProductExpiryDto }>;
}

type Db = PrismaClient | Prisma.TransactionClient;
/** Umbral general (`Parameter`). Si la fila faltara o tuviera un valor fuera de rango, se usa 30. */
export async function generalNearDays(db: Db): Promise<number> {
  const row = await db.parameter.findUnique({ where: { key: NEAR_DAYS_PARAMETER }, select: { value: true } });
  const value = row ? Number(row.value) : NaN;
  return validNearDays(value) ? value : FALLBACK_NEAR_DAYS;
}

/** Las categorías tienen dos niveles: si tiene padre, es un subrubro y el padre es el rubro. */
export function categoryLevels(category: (ExpiryLevel & { parent: ExpiryLevel | null }) | null): { subcategory: ExpiryLevel | null; category: ExpiryLevel | null } {
  if (!category) return { subcategory: null, category: null };
  return category.parent ? { subcategory: category, category: category.parent } : { subcategory: null, category };
}

function bad(code: string, message: string): never { throw new DomainError(400, code, message); }
function idOf(value: string): bigint {
  if (!/^[1-9][0-9]{0,19}$/.test(value) || BigInt(value) > 18446744073709551615n) bad('INVALID_ID', 'Identificador no válido.');
  return BigInt(value);
}
/** Valida lo que cambia. `null` vuelve a heredar; un campo ausente no se toca. */
export function expiryChanges(input: ExpiryInput): { reason: string; data: { expiryType?: ExpiryType | null; nearExpiryDays?: number | null } } {
  if (typeof input.reason !== 'string' || input.reason.trim().length < 3 || input.reason.trim().length > 255) bad('REASON_REQUIRED', 'Ingresá un motivo de entre 3 y 255 caracteres.');
  const data: { expiryType?: ExpiryType | null; nearExpiryDays?: number | null } = {};
  if (input.expiryType !== undefined) {
    if (input.expiryType !== null && !EXPIRY_TYPES.includes(input.expiryType)) bad('INVALID_EXPIRY_TYPE', 'Elegí vencimiento corto, normal o no vence.');
    data.expiryType = input.expiryType;
  }
  if (input.nearExpiryDays !== undefined) {
    if (input.nearExpiryDays !== null && !validNearDays(input.nearExpiryDays)) bad('INVALID_NEAR_DAYS', 'Ingresá una cantidad de días entera, de 1 a 365.');
    data.nearExpiryDays = input.nearExpiryDays;
  }
  if (!Object.keys(data).length) bad('NOTHING_TO_UPDATE', 'Indicá qué cambia.');
  return { reason: input.reason.trim(), data };
}

const categorySelect = { id: true, name: true, parentId: true, expiryType: true, nearExpiryDays: true, parent: { select: { expiryType: true, nearExpiryDays: true } } } as const;
type CategoryRow = { id: bigint; name: string; parentId: bigint | null; expiryType: ExpiryType | null; nearExpiryDays: number | null; parent: ExpiryLevel | null };
function categoryDto(row: CategoryRow, general: number): CategoryExpiryDto {
  const levels = categoryLevels(row);
  return { id: String(row.id), name: row.name, parentId: row.parentId === null ? null : String(row.parentId), expiryType: row.expiryType, nearExpiryDays: row.nearExpiryDays,
    effective: resolveExpiry({ expiryType: null, nearExpiryDays: null }, levels.subcategory, levels.category, general) };
}
const snapshot = (row: ExpiryLevel) => ({ expiryType: row.expiryType, nearExpiryDays: row.nearExpiryDays });

export function prismaExpiryStore(db: PrismaClient): ExpiryStore {
  return {
    async categories() {
      const [rows, general] = await Promise.all([
        // Hoy son unas 90 (14 rubros y 75 subrubros); el tope evita una lectura sin límite.
        db.category.findMany({ select: categorySelect, orderBy: [{ name: 'asc' }, { id: 'asc' }], take: 500 }),
        generalNearDays(db),
      ]);
      return { categories: rows.map(row => categoryDto(row, general)), generalNearDays: general };
    },
    async setCategory(value, input, actor) {
      const categoryId = idOf(value);
      const { reason, data } = expiryChanges(input);
      return runOperation(db, actor, 'category.expiry.update', input.idempotencyKey, { id: value, ...input }, async (tx, ctx) => {
        await tx.$queryRaw`SELECT id FROM Category WHERE id=${categoryId} FOR UPDATE`;
        const before = await tx.category.findUnique({ where: { id: categoryId }, select: categorySelect });
        if (!before) throw new DomainError(404, 'CATEGORY_NOT_FOUND', 'Categoría no encontrada.');
        // D-85: el rubro (sin padre) siempre tiene tipo; el subrubro puede volver a heredar.
        if (before.parentId === null && data.expiryType === null) bad('EXPIRY_TYPE_REQUIRED', 'El rubro necesita un tipo de vencimiento; los subrubros son los que heredan.');
        const after = await tx.category.update({ where: { id: categoryId }, data, select: categorySelect });
        await tx.auditEvent.create({ data: { actorId: ctx.actor.id, action: 'category.expiry.updated', entity: 'Category', entityId: value, reason, changes: { from: snapshot(before), to: snapshot(after) } } });
        return { category: categoryDto(after, await generalNearDays(tx)) };
      }, 'inventory.manage');
    },
    async setProduct(value, input, actor) {
      const skuId = idOf(value);
      const { reason, data } = expiryChanges(input);
      return runOperation(db, actor, 'product.expiry.update', input.idempotencyKey, { id: value, ...input }, async (tx, ctx) => {
        // El id es el del SKU, como en el resto de /products; el tipo y el umbral son del producto (`05` PRODUCTO).
        await tx.$queryRaw`SELECT id FROM Sku WHERE id=${skuId} FOR UPDATE`;
        const sku = await tx.sku.findFirst({ where: { id: skuId, deletedAt: null }, select: { productId: true } });
        if (!sku) throw new DomainError(404, 'PRODUCT_NOT_FOUND', 'Producto no encontrado.');
        await tx.$queryRaw`SELECT id FROM Product WHERE id=${sku.productId} FOR UPDATE`;
        const select = { expiryType: true, nearExpiryDays: true, category: { select: { expiryType: true, nearExpiryDays: true, parent: { select: { expiryType: true, nearExpiryDays: true } } } } } as const;
        const before = await tx.product.findUniqueOrThrow({ where: { id: sku.productId }, select });
        const after = await tx.product.update({ where: { id: sku.productId }, data, select });
        await tx.auditEvent.create({ data: { actorId: ctx.actor.id, action: 'product.expiry.updated', entity: 'Sku', entityId: value, reason, changes: { productId: String(sku.productId), from: snapshot(before), to: snapshot(after) } } });
        const levels = categoryLevels(after.category);
        return { product: { id: value, expiryType: after.expiryType, nearExpiryDays: after.nearExpiryDays, effective: resolveExpiry(after, levels.subcategory, levels.category, await generalNearDays(tx)) } };
      }, 'inventory.manage');
    },
  };
}

interface ExpiryRouteOptions { store: ExpiryStore; currentUser: (request: FastifyRequest) => { id: bigint; role: { code: string } } | undefined }
export function registerExpiry(app: FastifyInstance, { store, currentUser }: ExpiryRouteOptions) {
  const actorOf = (request: FastifyRequest, reply: FastifyReply): Actor | undefined => {
    const user = currentUser(request);
    if (!user || !isRole(user.role.code)) { reply.code(401).send({ message: 'Iniciá sesión para continuar.' }); return undefined; }
    return { id: user.id, role: { code: user.role.code } };
  };
  const params = { type: 'object', additionalProperties: false, required: ['id'], properties: { id: { type: 'string', pattern: '^[1-9][0-9]{0,19}$' } } };
  const body = { type: 'object', additionalProperties: false, required: ['reason', 'idempotencyKey'], minProperties: 3, properties: {
    // Sin tipo en el esquema a propósito: Ajv convierte tipos y, con `anyOf` de null, un 0 pasaba como null. Los valida
    // expiryChanges, antes de llegar al store.
    expiryType: {},
    nearExpiryDays: {},
    reason: { type: 'string', minLength: 3, maxLength: 255 },
    idempotencyKey: { type: 'string', minLength: 8, maxLength: 120, pattern: '^[A-Za-z0-9._:-]+$' },
  } };
  // Fastify, por defecto, quita en silencio los campos que no están en el esquema: acá se rechazan, como en el resto de la API.
  const strict = async (request: FastifyRequest, reply: FastifyReply) => {
    const value = request.body;
    if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key => !Object.hasOwn(body.properties, key))) return reply.code(400).send({ code: 'INVALID_FIELDS', message: 'Datos no válidos.' });
  };
  app.get('/catalog/categories', { config: { permission: 'inventory.manage' } }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    if (!actorOf(request, reply)) return;
    return store.categories();
  });
  app.patch<{ Params: { id: string }; Body: ExpiryInput }>('/catalog/categories/:id/expiry', { config: { permission: 'inventory.manage' }, preValidation: strict, schema: { params, body } }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const actor = actorOf(request, reply); if (!actor) return;
    expiryChanges(request.body);
    return store.setCategory(request.params.id, request.body, actor);
  });
  app.patch<{ Params: { id: string }; Body: ExpiryInput }>('/products/:id/expiry', { config: { permission: 'inventory.manage' }, preValidation: strict, schema: { params, body } }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const actor = actorOf(request, reply); if (!actor) return;
    expiryChanges(request.body);
    return store.setProduct(request.params.id, request.body, actor);
  });
}
