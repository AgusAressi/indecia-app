import { Prisma, type PrismaClient } from '@prisma/client';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { isRole, type RoleCode } from './auth/policy.js';

export interface ProductsActor { id: bigint; role: { code: RoleCode }; }
export interface ProductSummary {
  id: string; code: string; name: string; barcodes: string[];
  brandName: string | null; category: string | null; unit: 'PENDING' | 'UNIT' | 'KG';
  sourceStock: string | null; stockAvailable?: string | null; price: string | null; cost?: string | null;
}
export interface ProductsQuery { page: number; pageSize: number; q?: string; }
export type BarcodeResult = { kind: 'updated'; product: ProductSummary } | { kind: 'not-found' } | { kind: 'conflict' } | { kind: 'forbidden' };
export interface ProductsStore {
  list(query: ProductsQuery, actor: ProductsActor): Promise<{ products: ProductSummary[]; total: number }>;
  replaceBarcode(id: bigint, barcode: string | null, actor: ProductsActor): Promise<BarcodeResult>;
}
const baseSelection = {
  id: true, code: true, unit: true, sourceStock: true,
  product: { select: { name: true, brandName: true, category: { select: { name: true, parent: { select: { name: true } } } } } },
  barcode_sku: { select: { code: true }, orderBy: { id: 'asc' as const } },
} as const;
function withPrice(now: Date) {
  return { ...baseSelection, basePrice_sku: { select: { amount: true }, where: { validFrom: { lte: now }, OR: [{ validUntil: null }, { validUntil: { gt: now } }] }, orderBy: [{ validFrom: 'desc' as const }, { id: 'desc' as const }], take: 1 } } satisfies Prisma.SkuSelect;
}
type ReadRow = {
  id: bigint; code: string; unit: ProductSummary['unit']; sourceStock: { toString(): string } | null;
  product: { name: string; brandName: string | null; category: { name: string; parent: { name: string } | null } | null };
  barcode_sku: { code: string }[]; basePrice_sku: { amount: { toString(): string } }[];
  sourceCost?: { toString(): string } | null;
};
function summary(row: ReadRow, actor: ProductsActor): ProductSummary {
  const category = row.product.category;
  return { id: String(row.id), code: row.code, name: row.product.name, barcodes: row.barcode_sku.map(b => b.code),
    brandName: row.product.brandName, category: category ? (category.parent ? `${category.parent.name} / ${category.name}` : category.name) : null,
    unit: row.unit, sourceStock: row.sourceStock?.toString() ?? null, price: row.basePrice_sku[0]?.amount.toString() ?? null,
    ...(actor.role.code !== 'SELLER' ? { cost: row.sourceCost?.toString() ?? null } : {}) };
}
/** Allowlist the output again, so an accidentally widened store result cannot leak cost to a seller. */
export function productDto(row: ProductSummary, actor: ProductsActor): ProductSummary {
  return { id: row.id, code: row.code, name: row.name, barcodes: [...row.barcodes], brandName: row.brandName,
    category: row.category, unit: row.unit, sourceStock: row.sourceStock, ...(row.stockAvailable !== undefined ? { stockAvailable: row.stockAvailable } : {}), price: row.price,
    ...(actor.role.code !== 'SELLER' ? { cost: row.cost ?? null } : {}) };
}
export function prismaProductsStore(db: PrismaClient): ProductsStore {
  return {
    async list(query, actor) {
      const where: Prisma.SkuWhereInput = query.q ? { OR: [
        { code: { contains: query.q } }, { product: { name: { contains: query.q } } },
        { barcode_sku: { some: { code: { contains: query.q } } } }, { product: { brandName: { contains: query.q } } },
        { product: { category: { is: { OR: [{ name: { contains: query.q } }, { parent: { is: { name: { contains: query.q } } } }] } } } },
      ] } : {};
      const select = withPrice(new Date());
      // Cost is not selected at all for a seller, including SQL and ORM projections.
      const financialSelect = { ...select, sourceCost: true } as const;
      const [rows, total] = await db.$transaction([
        db.sku.findMany({ where, select: actor.role.code === 'SELLER' ? select : financialSelect,
          orderBy: [{ product: { name: 'asc' } }, { id: 'asc' }], skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
        db.sku.count({ where }),
      ]);
      const totals = rows.length ? await db.stockMovement.groupBy({ by: ['skuId'], where: { skuId: { in: rows.map(row => row.id) } }, _sum: { quantity: true } }) : [];
      const movements = new Map(totals.map(row => [String(row.skuId), row._sum.quantity]));
      const Exact = Prisma.Decimal.clone({ precision: 50 });
      return { products: rows.map(row => ({ ...summary(row, actor), stockAvailable: row.sourceStock === null ? null : new Exact(row.sourceStock.toString()).plus(movements.get(String(row.id))?.toString() ?? '0').toString() })), total };
    },
    async replaceBarcode(id, barcode, actor) {
      try {
        return await db.$transaction(async tx => {
          await tx.$queryRaw`SELECT id FROM User WHERE id = ${actor.id} FOR UPDATE`;
          const current = await tx.user.findUnique({ where: { id: actor.id }, include: { role: true } });
          if (!current?.active || current.mustChangePassword || !['SUPERADMIN', 'ADMIN'].includes(current.role.code)) return { kind: 'forbidden' } as const;
          await tx.$queryRaw`SELECT id FROM Sku WHERE id = ${id} FOR UPDATE`;
          if (!await tx.sku.findUnique({ where: { id }, select: { id: true } })) return { kind: 'not-found' } as const;
          if (barcode) {
            const existing = await tx.barcode.findUnique({ where: { code: barcode }, select: { skuId: true } });
            if (existing && existing.skuId !== id) return { kind: 'conflict' } as const;
          }
          const previous = await tx.barcode.findMany({ where: { skuId: id }, select: { code: true } });
          await tx.barcode.deleteMany({ where: { skuId: id } });
          if (barcode) await tx.barcode.create({ data: { skuId: id, code: barcode } });
          await tx.auditEvent.create({ data: { actorId: actor.id, action: 'product.barcode.updated', entity: 'Sku', entityId: String(id), changes: { before: previous.map(b => b.code), after: barcode } } });
          const row = await tx.sku.findUniqueOrThrow({ where: { id }, select: { ...withPrice(new Date()), sourceCost: true } });
          return { kind: 'updated', product: summary(row, { id: current.id, role: { code: current.role.code as RoleCode } }) } as const;
        });
      } catch (error) {
        if ((error as { code?: string }).code === 'P2002') return { kind: 'conflict' };
        throw error;
      }
    },
  };
}
interface ProductsOptions {
  store: ProductsStore;
  currentUser: (request: FastifyRequest) => { id: bigint; role: { code: string } } | undefined;
}
function actorFor(request: FastifyRequest, reply: FastifyReply, currentUser: ProductsOptions['currentUser']): ProductsActor | undefined {
  const actor = currentUser(request);
  if (!actor || !isRole(actor.role.code)) { reply.code(401).send({ message: 'Iniciá sesión para continuar.' }); return undefined; }
  return { id: actor.id, role: { code: actor.role.code } };
}
export function registerProducts(app: FastifyInstance, { store, currentUser }: ProductsOptions) {
  app.get<{ Querystring: { page?: number; pageSize?: number; q?: string } }>('/products', {
    config: { permission: 'inventory.read' },
    schema: { querystring: { type: 'object', additionalProperties: false, properties: {
      page: { type: 'integer', minimum: 1, maximum: 1000000 }, pageSize: { type: 'integer', minimum: 1, maximum: 100 }, q: { type: 'string', maxLength: 100 },
    } } },
  }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const actor = actorFor(request, reply, currentUser); if (!actor) return;
    const query: ProductsQuery = { page: request.query.page ?? 1, pageSize: request.query.pageSize ?? 25, ...(request.query.q?.trim() ? { q: request.query.q.trim() } : {}) };
    const result = await store.list(query, actor);
    return { products: result.products.map(row => productDto(row, actor)), total: result.total, page: query.page, pageSize: query.pageSize };
  });
  app.patch<{ Params: { id: string }; Body: { barcode: string | null } }>('/products/:id', {
    config: { permission: 'inventory.manage' },
    preValidation: async (request, reply) => {
      if (request.body && typeof request.body === 'object' && Object.keys(request.body).some(key => key !== 'barcode')) return reply.code(400).send({ message: 'Solo se puede editar el código de barras.' });
      if (request.body?.barcode !== undefined && request.body.barcode !== null && typeof request.body.barcode !== 'string') return reply.code(400).send({ message: 'El código de barras debe ser texto.' });
    },
    schema: { params: { type: 'object', required: ['id'], properties: { id: { type: 'string', pattern: '^[1-9][0-9]{0,19}$' } } },
      body: { type: 'object', required: ['barcode'], additionalProperties: false, properties: { barcode: { anyOf: [{ type: 'string', maxLength: 100 }, { type: 'null' }] } } } },
  }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const actor = actorFor(request, reply, currentUser); if (!actor) return;
    const id = BigInt(request.params.id);
    if (id > 18446744073709551615n) return reply.code(400).send({ message: 'Producto no válido.' });
    const barcode = request.body.barcode?.trim() || null;
    if (barcode && /[\s\x00-\x1f\x7f]/u.test(barcode)) return reply.code(400).send({ message: 'Ingresá un código sin espacios ni caracteres de control.' });
    const result = await store.replaceBarcode(id, barcode, actor);
    if (result.kind === 'forbidden') return reply.code(403).send({ message: 'No tenés permiso para editar productos.' });
    if (result.kind === 'not-found') return reply.code(404).send({ message: 'Producto no encontrado.' });
    if (result.kind === 'conflict') return reply.code(409).send({ message: 'Ese código ya pertenece a otro producto.' });
    return { product: productDto(result.product, actor) };
  });
}
