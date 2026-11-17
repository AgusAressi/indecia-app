import { Prisma, type PrismaClient } from '@prisma/client';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { isRole, type RoleCode } from './auth/policy.js';
import { resolveExpiry, type ExpiryType, type ResolvedExpiry } from './inventory/expiry.js';
import { categoryLevels, generalNearDays } from './inventory/expiry-store.js';
import { nearDaysBySku, stockBase, stockOf } from './inventory/stock.js';
import { lotDateStatus } from './inventory/expiry.js';
import { businessDate } from './commerce/calculation.js';

export interface ProductsActor { id: bigint; role: { code: RoleCode }; }
export interface ProductSummary {
  id: string; code: string; name: string; barcodes: string[];
  brandName: string | null; category: string | null; unit: 'PENDING' | 'UNIT' | 'KG';
  active?: boolean; sourceStock: string | null; stockAvailable?: string | null; price: string | null; cost?: string | null;
  /** F2.1: tipo y umbral que valen, con su origen, y la excepción propia del producto (null = hereda). */
  expiry?: ResolvedExpiry & { productType: ExpiryType | null; productNearDays: number | null };
}
export interface ProductsQuery { page: number; pageSize: number; q?: string; barcode?: string; }
export type BarcodeResult = { kind: 'updated'; product: ProductSummary } | { kind: 'not-found' } | { kind: 'conflict' } | { kind: 'forbidden' };
export interface ProductWrite { code?: string; name?: string; brandName?: string | null; unit?: ProductSummary['unit']; price?: string; barcode?: string | null; active?: boolean; reason?: string; }
export interface ProductsStore {
  write?(id: bigint | null, changes: ProductWrite, actor: ProductsActor, remove?: boolean): Promise<BarcodeResult>;
  list(query: ProductsQuery, actor: ProductsActor): Promise<{ products: ProductSummary[]; total: number }>;
  replaceBarcode(id: bigint, barcode: string | null, actor: ProductsActor): Promise<BarcodeResult>;
  lots?(id: bigint, actor: ProductsActor): Promise<{ lots: ProductLot[] } | null>;
}
export interface ProductLot { id: string; code: string | null; internal: boolean; origin: string; expiresOn: string | null; receivedOn: string | null; balance: string; state: string; dateStatus: 'UNKNOWN' | 'VALID' | 'NEAR' | 'EXPIRED' | 'NOT_APPLICABLE' }
const baseSelection = {
  id: true, code: true, unit: true, sourceStock: true, active: true,
  product: { select: { name: true, brandName: true, expiryType: true, nearExpiryDays: true, category: { select: { name: true, expiryType: true, nearExpiryDays: true, parent: { select: { name: true, expiryType: true, nearExpiryDays: true } } } } } },
  barcode_sku: { select: { code: true }, orderBy: { id: 'asc' as const } },
} as const;
function withPrice(now: Date) {
  return { ...baseSelection, basePrice_sku: { select: { amount: true }, where: { validFrom: { lte: now }, OR: [{ validUntil: null }, { validUntil: { gt: now } }] }, orderBy: [{ validFrom: 'desc' as const }, { id: 'desc' as const }], take: 1 } } satisfies Prisma.SkuSelect;
}
type ReadRow = {
  id: bigint; active?: boolean; code: string; unit: ProductSummary['unit']; sourceStock: { toString(): string } | null;
  product: { name: string; brandName: string | null; expiryType: ExpiryType | null; nearExpiryDays: number | null; category: { name: string; expiryType: ExpiryType | null; nearExpiryDays: number | null; parent: { name: string; expiryType: ExpiryType | null; nearExpiryDays: number | null } | null } | null };
  barcode_sku: { code: string }[]; basePrice_sku: { amount: { toString(): string } }[];
  sourceCost?: { toString(): string } | null;
};
function summary(row: ReadRow, actor: ProductsActor, generalDays: number): ProductSummary {
  const category = row.product.category;
  const levels = categoryLevels(category);
  return { id: String(row.id), active: row.active ?? true, code: row.code, name: row.product.name, barcodes: row.barcode_sku.map(b => b.code),
    brandName: row.product.brandName, category: category ? (category.parent ? `${category.parent.name} / ${category.name}` : category.name) : null,
    unit: row.unit, sourceStock: row.sourceStock?.toString() ?? null, price: row.basePrice_sku[0]?.amount.toString() ?? null,
    ...(actor.role.code !== 'SELLER' ? { cost: row.sourceCost?.toString() ?? null } : {}),
    expiry: { ...resolveExpiry(row.product, levels.subcategory, levels.category, generalDays), productType: row.product.expiryType, productNearDays: row.product.nearExpiryDays } };
}
/** Allowlist the output again, so an accidentally widened store result cannot leak cost to a seller. */
export function productDto(row: ProductSummary, actor: ProductsActor): ProductSummary {
  return { id: row.id, ...(row.active !== undefined ? { active: row.active } : {}), code: row.code, name: row.name, barcodes: [...row.barcodes], brandName: row.brandName,
    category: row.category, unit: row.unit, sourceStock: row.sourceStock, ...(row.stockAvailable !== undefined ? { stockAvailable: row.stockAvailable } : {}), price: row.price,
    ...(actor.role.code !== 'SELLER' ? { cost: row.cost ?? null } : {}),
    ...(row.expiry ? { expiry: { type: row.expiry.type, nearDays: row.expiry.nearDays, typeSource: row.expiry.typeSource, daysSource: row.expiry.daysSource, productType: row.expiry.productType, productNearDays: row.expiry.productNearDays } } : {}) };
}
export function prismaProductsStore(db: PrismaClient): ProductsStore {
  return {
    async list(query, actor) {
      const where: Prisma.SkuWhereInput = query.q ? { OR: [
        { code: { contains: query.q } }, { product: { name: { contains: query.q } } },
        { barcode_sku: { some: { code: { contains: query.q } } } }, { product: { brandName: { contains: query.q } } },
        { product: { category: { is: { OR: [{ name: { contains: query.q } }, { parent: { is: { name: { contains: query.q } } } }] } } } },
      ] } : {};
      if (query.barcode) where.barcode_sku = { some: { code: query.barcode } };
      Object.assign(where, { deletedAt: null, ...(actor.role.code === 'SELLER' ? { active: true, product: { active: true } } : {}) });
      const select = withPrice(new Date());
      // Cost is not selected at all for a seller, including SQL and ORM projections.
      const financialSelect = { ...select, sourceCost: true } as const;
      const [rows, total] = await db.$transaction([
        db.sku.findMany({ where, select: actor.role.code === 'SELLER' ? select : financialSelect,
          orderBy: [{ product: { name: 'asc' } }, { id: 'asc' }], skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
        db.sku.count({ where }),
      ]);
      // F2.3 (D-103): la misma base que la venta (stockOf). Antes de la apertura, sin sourceStock no hay dato.
      // Solo lectura para mostrar: no hace falta una transacción (la venta recalcula con el SKU bloqueado).
      const reader = db as unknown as Prisma.TransactionClient;
      const base = await stockBase(reader);
      const stock = rows.length ? await stockOf(reader, rows.map(row => ({ id: row.id, sourceStock: row.sourceStock === null ? null : new Prisma.Decimal(row.sourceStock.toString()) }))) : new Map<string, Prisma.Decimal>();
      const general = await generalNearDays(db);
      return { products: rows.map(row => ({ ...summary(row, actor, general), stockAvailable: base === 'SOURCE_STOCK' && row.sourceStock === null ? null : (stock.get(String(row.id)) ?? new Prisma.Decimal(0)).toString() })), total };
    },
    async write(id, changes, actor, remove = false) {
      try {
        return await db.$transaction(async tx => {
          await tx.$queryRaw`SELECT id FROM User WHERE id = ${actor.id} FOR UPDATE`;
          const current = await tx.user.findUnique({ where: { id: actor.id }, include: { role: true } });
          if (!current?.active || current.mustChangePassword || !['SUPERADMIN', 'ADMIN'].includes(current.role.code)) return { kind: 'forbidden' } as const;
          if (id !== null) await tx.$queryRaw`SELECT id FROM Sku WHERE id = ${id} FOR UPDATE`;
          const before = id === null ? null : await tx.sku.findUnique({ where: { id }, include: { product: true } });
          if (id !== null && (!before || before.deletedAt)) return { kind: 'not-found' } as const;
          if (before && changes.unit !== undefined && changes.unit !== before.unit) {
            const used = await tx.stockMovement.count({ where: { skuId: id! } }) + await tx.saleLine.count({ where: { skuId: id! } }) + await tx.receiptLine.count({ where: { skuId: id! } }) + await tx.stockOpening.count({ where: { skuId: id! } }) + await tx.stockAdjustment.count({ where: { skuId: id! } }) + await tx.lot.count({ where: { skuId: id! } });
            if (used || (before.sourceStock !== null && !before.sourceStock.isZero())) return { kind: 'conflict' } as const;
          }
          let target: bigint;
          if (id === null) {
            const row = await tx.sku.create({ data: { code: changes.code!, unit: changes.unit!, sourceStock: '0', product: { create: { name: changes.name!, brandName: changes.brandName ?? null } } } });
            target = row.id;
          } else {
            target = id;
            await tx.sku.update({ where: { id }, data: { ...(changes.code !== undefined ? { code: changes.code } : {}), ...(changes.unit !== undefined ? { unit: changes.unit } : {}), ...(changes.active !== undefined ? { active: changes.active } : {}), ...(remove ? { active: false, deletedAt: new Date() } : {}) } });
            if (changes.name !== undefined || changes.brandName !== undefined) await tx.product.update({ where: { id: before!.productId }, data: { ...(changes.name !== undefined ? { name: changes.name } : {}), ...(changes.brandName !== undefined ? { brandName: changes.brandName } : {}) } });
          }
          if (changes.barcode !== undefined) {
            await tx.barcode.deleteMany({ where: { skuId: target } });
            if (changes.barcode) await tx.barcode.create({ data: { skuId: target, code: changes.barcode } });
          }
          if (changes.price !== undefined) {
            const now = new Date();
            await tx.basePrice.updateMany({ where: { skuId: target, OR: [{ validUntil: null }, { validUntil: { gt: now } }] }, data: { validUntil: now } });
            await tx.basePrice.create({ data: { skuId: target, amount: changes.price, validFrom: now } });
          }
          await tx.auditEvent.create({ data: { actorId: actor.id, action: remove ? 'product.deleted' : id === null ? 'product.created' : 'product.updated', entity: 'Sku', entityId: String(target), changes: { before: before ? { code: before.code, name: before.product.name, unit: before.unit, active: before.active } : null, after: { ...changes }, historicalReferencesPreserved: true } } });
          const row = await tx.sku.findUniqueOrThrow({ where: { id: target }, select: { ...withPrice(new Date()), sourceCost: true } });
          return { kind: 'updated', product: summary(row, actor, await generalNearDays(tx)) } as const;
        });
      } catch (error) {
        if ((error as { code?: string }).code === 'P2002') return { kind: 'conflict' };
        throw error;
      }
    },
    async lots(id, actor) {
      // Mismo alcance que el listado: la vendedora no ve SKU ni productos deshabilitados (`seguridad` B-1).
      const sku = await db.sku.findFirst({ where: { id, deletedAt: null, ...(actor.role.code === 'SELLER' ? { active: true, product: { active: true } } : {}) }, select: { id: true } });
      if (!sku) return null;
      const rows = await db.lot.findMany({ where: { skuId: id }, orderBy: [{ id: 'desc' }], take: 200, select: { id: true, supplierCode: true, internalCode: true, origin: true, expiresOn: true, receivedOn: true, actionState: true } });
      const sums = rows.length ? await db.stockMovement.groupBy({ by: ['lotId'], where: { lotId: { in: rows.map(row => row.id) } }, _sum: { quantity: true } }) : [];
      const balance = new Map(sums.map(row => [String(row.lotId), (row._sum.quantity ?? 0).toString()]));
      const nearDays = (await nearDaysBySku(db as unknown as Prisma.TransactionClient, [id])).get(String(id)) ?? null, today = businessDate();
      return { lots: rows.map(row => { const expiresOn = row.expiresOn?.toISOString().slice(0, 10) ?? null; return { id: String(row.id), code: row.supplierCode ?? row.internalCode, internal: row.supplierCode === null && row.internalCode !== null, origin: row.origin,
        expiresOn, receivedOn: row.receivedOn?.toISOString().slice(0, 10) ?? null, balance: balance.get(String(row.id)) ?? '0', state: row.actionState, dateStatus: lotDateStatus(expiresOn, today, nearDays) }; }) };
    },
    async replaceBarcode(id, barcode, actor) {
      try {
        return await db.$transaction(async tx => {
          await tx.$queryRaw`SELECT id FROM User WHERE id = ${actor.id} FOR UPDATE`;
          const current = await tx.user.findUnique({ where: { id: actor.id }, include: { role: true } });
          if (!current?.active || current.mustChangePassword || !['SUPERADMIN', 'ADMIN'].includes(current.role.code)) return { kind: 'forbidden' } as const;
          await tx.$queryRaw`SELECT id FROM Sku WHERE id = ${id} FOR UPDATE`;
          if (!await tx.sku.findFirst({ where: { id, deletedAt: null }, select: { id: true } })) return { kind: 'not-found' } as const;
          if (barcode) {
            const existing = await tx.barcode.findUnique({ where: { code: barcode }, select: { skuId: true } });
            if (existing && existing.skuId !== id) return { kind: 'conflict' } as const;
          }
          const previous = await tx.barcode.findMany({ where: { skuId: id }, select: { code: true } });
          await tx.barcode.deleteMany({ where: { skuId: id } });
          if (barcode) await tx.barcode.create({ data: { skuId: id, code: barcode } });
          await tx.auditEvent.create({ data: { actorId: actor.id, action: 'product.barcode.updated', entity: 'Sku', entityId: String(id), changes: { before: previous.map(b => b.code), after: barcode } } });
          const row = await tx.sku.findUniqueOrThrow({ where: { id }, select: { ...withPrice(new Date()), sourceCost: true } });
          return { kind: 'updated', product: summary(row, { id: current.id, role: { code: current.role.code as RoleCode } }, await generalNearDays(tx)) } as const;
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
  app.get<{ Querystring: { page?: number; pageSize?: number; q?: string; barcode?: string } }>('/products', {
    config: { permission: 'inventory.read' },
    schema: { querystring: { type: 'object', additionalProperties: false, properties: {
      page: { type: 'integer', minimum: 1, maximum: 1000000 }, pageSize: { type: 'integer', minimum: 1, maximum: 100 }, q: { type: 'string', maxLength: 100 },
      barcode: { type: 'string', minLength: 1, maxLength: 100 },
    } } },
  }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const actor = actorFor(request, reply, currentUser); if (!actor) return;
    const query: ProductsQuery = { page: request.query.page ?? 1, pageSize: request.query.pageSize ?? 25, ...(request.query.q?.trim() ? { q: request.query.q.trim() } : {}) };
    if (request.query.barcode !== undefined) {
      const barcode = request.query.barcode.trim();
      if (!barcode || /[\s\x00-\x1f\x7f]/u.test(barcode)) return reply.code(400).send({ message: 'Ingresá un código sin espacios ni caracteres de control.' });
      query.barcode = barcode;
    }
    const result = await store.list(query, actor);
    return { products: result.products.map(row => productDto(row, actor)), total: result.total, page: query.page, pageSize: query.pageSize };
  });
  const writeFields = { code: { type: 'string', minLength: 1, maxLength: 100 }, name: { type: 'string', minLength: 1, maxLength: 191 }, brandName: { anyOf: [{ type: 'string', maxLength: 191 }, { type: 'null' }] }, unit: { type: 'string', enum: ['PENDING','UNIT','KG'] }, price: { type: 'string', pattern: '^\\d{1,12}(?:\\.\\d{1,6})?$' }, barcode: { anyOf: [{ type: 'string', maxLength: 100 }, { type: 'null' }] }, active: { type: 'boolean' }, reason: { type: 'string', minLength: 3, maxLength: 500 } };
  const params = { type: 'object', required: ['id'], properties: { id: { type: 'string', pattern: '^[1-9][0-9]{0,19}$' } } };
  const validate = async (request: FastifyRequest, reply: FastifyReply) => {
    const body = request.body as Record<string, unknown> | null;
    if (body && (Object.keys(body).some(key => !(key in writeFields)) || Object.entries(body).some(([key,value]) => key === 'active' ? typeof value !== 'boolean' : value !== null && typeof value !== 'string'))) return reply.code(400).send({ message: 'Datos de producto no válidos.' });
  };
  async function write(request: FastifyRequest, reply: FastifyReply, create = false, remove = false) {
    reply.header('Cache-Control', 'no-store');
    const actor = actorFor(request, reply, currentUser); if (!actor) return;
    const id = create ? null : BigInt((request.params as { id: string }).id);
    if (id !== null && id > 18446744073709551615n) return reply.code(400).send({ message: 'Producto no válido.' });
    const changes = { ...(request.body as ProductWrite) };
    for (const key of ['code','name','brandName','barcode','reason'] as const) if (typeof changes[key] === 'string') changes[key] = changes[key]!.trim();
    if (!changes.reason || changes.reason.length < 3 || changes.name === '' || changes.code === '' || (changes.barcode && /[\s\x00-\x1f\x7f]/u.test(changes.barcode))) return reply.code(400).send({ message: 'Revisá los datos y el motivo.' });
    if (create && changes.active === false) return reply.code(400).send({ message: 'Creá el producto activo y luego deshabilitalo si corresponde.' });
    const result = await store.write?.(id, changes, actor, remove);
    if (!result) return reply.code(503).send({ message: 'Gestión de productos no disponible.' });
    if (result.kind === 'forbidden') return reply.code(403).send({ message: 'No tenés permiso.' });
    if (result.kind === 'not-found') return reply.code(404).send({ message: 'Producto no encontrado.' });
    if (result.kind === 'conflict') return reply.code(409).send({ code: 'PRODUCT_CONFLICT', message: 'Código ya utilizado o modalidad vinculada a stock u operaciones. Conservá la modalidad histórica.' });
    return reply.code(create ? 201 : 200).send({ product: productDto(result.product, actor) });
  }
  app.post('/products', { config: { permission: 'inventory.manage' }, preValidation: validate, schema: { body: { type: 'object', additionalProperties: false, required: ['code','name','unit','price','reason'], properties: writeFields } } }, (request,reply) => write(request,reply,true));
  app.patch('/products/:id/details', { config: { permission: 'inventory.manage' }, preValidation: validate, schema: { params, body: { type: 'object', additionalProperties: false, required: ['reason'], minProperties: 2, properties: writeFields } } }, (request,reply) => write(request,reply));
  app.delete('/products/:id', { config: { permission: 'inventory.manage' }, preValidation: validate, schema: { params, body: { type: 'object', additionalProperties: false, required: ['reason'], properties: { reason: writeFields.reason } } } }, (request,reply) => write(request,reply,false,true));
  // F2.3: stock por lote de un producto (todos los roles; sin costos). Lote, vencimiento, saldo, estado y estado por fecha.
  app.get<{ Params: { id: string } }>('/products/:id/lots', { config: { permission: 'inventory.read' }, schema: { params } }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const actor = actorFor(request, reply, currentUser); if (!actor) return;
    if (!store.lots) return reply.code(503).send({ message: 'Consulta de lotes no disponible.' });
    const id = BigInt(request.params.id);
    if (id > 18446744073709551615n) return reply.code(400).send({ message: 'Producto no válido.' });
    const result = await store.lots(id, actor);
    if (!result) return reply.code(404).send({ message: 'Producto no encontrado.' });
    // Lista blanca también acá, como productDto: aunque el store devolviera algo de más, no sale (RN-COM-04).
    return { lots: result.lots.map(lot => ({ id: lot.id, code: lot.code, internal: lot.internal, origin: lot.origin, expiresOn: lot.expiresOn, receivedOn: lot.receivedOn, balance: lot.balance, state: lot.state, dateStatus: lot.dateStatus })) };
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
