import { createHash } from 'node:crypto';
import { Prisma, type PrismaClient } from '@prisma/client';
import { PRODUCT_IMPORT_BATCH } from './products.js';

export const APPROVED_UNIT_CHECKSUM = 'e61d6f98da13e2208a6596e3a52e60986d894faa762d7fb65d274c11e478d49b';
export const PRODUCT_UNIT_BATCH = 'loguisoft-product-units-approved-v1';
export class UnitClassificationError extends Error {
  constructor(public readonly code: string) { super(code); this.name = 'UnitClassificationError'; }
}
function fail(code: string): never { throw new UnitClassificationError(code); }
export interface BulkProductIdentity { sourceId: string; code: string; }
export interface ClassificationReference { sourceId: string; sku: { id: bigint; code: string; unit: 'PENDING' | 'UNIT' | 'KG' }; }
export interface UnitClassificationSummary {
  catalogProducts: number; bulkProducts: number; unitProducts: number; matchedBulkProducts: number;
  pendingBefore: number; changes: number; changedFields: ['unit'];
  stockChanges: 0; priceChanges: 0; barcodeChanges: 0;
}
export interface ClassificationTarget { sourceId: string; skuId: bigint; unit: 'KG' | 'UNIT'; previousUnit: ClassificationReference['sku']['unit']; }

/** Parse identifiers only: prices, quantities, names and barcode values are never applied. */
export function parseBulkProductIdentities(text: string): BulkProductIdentity[] {
  if (Buffer.byteLength(text, 'utf8') > 2 * 1024 * 1024) fail('SOURCE_TOO_LARGE');
  let data: unknown;
  try { data = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text); } catch { fail('INVALID_SOURCE_JSON'); }
  if (!Array.isArray(data) || data.length === 0 || data.length > 10000) fail('INVALID_SOURCE_ROWS');
  const rows: BulkProductIdentity[] = [];
  for (const value of data) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) fail('INVALID_SOURCE_ROW');
    const item = value as Record<string, unknown>;
    if (!Number.isSafeInteger(item.ProductoID) || Number(item.ProductoID) <= 0 || !Number.isSafeInteger(item.Codigo) || Number(item.Codigo) < 0) fail('INVALID_SOURCE_IDENTITY');
    rows.push({ sourceId: String(item.ProductoID), code: String(item.Codigo) });
  }
  if (new Set(rows.map(r => r.sourceId)).size !== rows.length || new Set(rows.map(r => r.code)).size !== rows.length) fail('DUPLICATE_SOURCE_IDENTITY');
  return rows;
}
export function prepareUnitClassification(text: string) {
  const checksum = createHash('sha256').update(text, 'utf8').digest('hex');
  if (checksum !== APPROVED_UNIT_CHECKSUM) fail('SOURCE_NOT_APPROVED');
  const rows = parseBulkProductIdentities(text);
  if (rows.length !== 192) fail('SOURCE_COUNT_MISMATCH');
  return { checksum, rows };
}

/** Pure planner; the production callers always use the approved 2,044/192 scope. */
export function planUnitClassification(rows: BulkProductIdentity[], refs: ClassificationReference[], expected = { catalogProducts: 2044, bulkProducts: 192 }) {
  if (refs.length !== expected.catalogProducts || rows.length !== expected.bulkProducts) fail('CATALOG_COUNT_MISMATCH');
  if (new Set(refs.map(r => r.sourceId)).size !== refs.length || new Set(refs.map(r => String(r.sku.id))).size !== refs.length) fail('AMBIGUOUS_CATALOG_REFERENCES');
  if (new Set(rows.map(r => r.sourceId)).size !== rows.length || new Set(rows.map(r => r.code)).size !== rows.length) fail('DUPLICATE_SOURCE_IDENTITY');
  const catalog = new Map(refs.map(ref => [ref.sourceId, ref]));
  const bulkIds = new Set(rows.map(row => row.sourceId));
  for (const row of rows) {
    const ref = catalog.get(row.sourceId);
    if (!ref) fail('UNMATCHED_BULK_PRODUCT');
    if (ref.sku.code !== row.code) fail('PRODUCT_CODE_MISMATCH');
  }
  const targets: ClassificationTarget[] = refs.map(ref => {
    const unit = bulkIds.has(ref.sourceId) ? 'KG' as const : 'UNIT' as const;
    if (ref.sku.unit !== 'PENDING' && ref.sku.unit !== unit) fail('EXISTING_CLASSIFICATION_CONFLICT');
    return { sourceId: ref.sourceId, skuId: ref.sku.id, unit, previousUnit: ref.sku.unit };
  }).sort((a, b) => a.skuId < b.skuId ? -1 : a.skuId > b.skuId ? 1 : 0);
  const summary: UnitClassificationSummary = {
    catalogProducts: refs.length, bulkProducts: rows.length, unitProducts: refs.length - rows.length,
    matchedBulkProducts: rows.length, pendingBefore: targets.filter(t => t.previousUnit === 'PENDING').length,
    changes: targets.filter(t => t.previousUnit !== t.unit).length, changedFields: ['unit'],
    stockChanges: 0, priceChanges: 0, barcodeChanges: 0,
  };
  return { targets, summary };
}

type ReadClient = Pick<Prisma.TransactionClient, 'productImportBatch' | 'externalProductReference'>;
async function readCatalog(db: ReadClient) {
  const original = await db.productImportBatch.findUnique({ where: { id: PRODUCT_IMPORT_BATCH }, select: { status: true } });
  if (original?.status !== 'APPLIED') fail('ORIGINAL_CATALOG_NOT_IMPORTED');
  return db.externalProductReference.findMany({
    where: { batchId: PRODUCT_IMPORT_BATCH, sourceSystem: 'Loguisoft' },
    select: { sourceId: true, sku: { select: { id: true, code: true, unit: true } } }, orderBy: { skuId: 'asc' },
  });
}
function assertExistingBatch(batch: { checksum: string; status: string } | null, checksum: string, summary: UnitClassificationSummary) {
  if (batch && batch.checksum !== checksum) fail('CLASSIFICATION_BATCH_CONFLICT');
  if (batch?.status === 'APPLIED' && summary.changes !== 0) fail('APPLIED_CLASSIFICATION_HAS_CHANGED');
  if (batch && !['PENDING', 'APPLIED'].includes(batch.status)) fail('CLASSIFICATION_BATCH_CONFLICT');
}
export async function previewUnitClassification(db: PrismaClient, text: string) {
  const prepared = prepareUnitClassification(text);
  return db.$transaction(async tx => {
    const plan = planUnitClassification(prepared.rows, await readCatalog(tx));
    const batch = await tx.productImportBatch.findUnique({ where: { id: PRODUCT_UNIT_BATCH }, select: { checksum: true, status: true } });
    assertExistingBatch(batch, prepared.checksum, plan.summary);
    return { alreadyApplied: batch?.status === 'APPLIED', summary: plan.summary };
  }, { isolationLevel: 'RepeatableRead', timeout: 30000 });
}
export async function applyUnitClassification(db: PrismaClient, text: string) {
  const prepared = prepareUnitClassification(text);
  return db.$transaction(async tx => {
    await tx.$executeRaw`INSERT INTO ProductImportBatch (id, checksum, sourceSystem) VALUES (${PRODUCT_UNIT_BATCH}, ${prepared.checksum}, 'Loguisoft') ON DUPLICATE KEY UPDATE id = id`;
    await tx.$queryRaw`SELECT id FROM ProductImportBatch WHERE id = ${PRODUCT_UNIT_BATCH} FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM ProductImportBatch WHERE id = ${PRODUCT_IMPORT_BATCH} FOR UPDATE`;
    const refs = await readCatalog(tx);
    const initialPlan = planUnitClassification(prepared.rows, refs);
    const ids = initialPlan.targets.map(target => target.skuId);
    await tx.$queryRaw`SELECT id FROM Sku WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`;
    const plan = planUnitClassification(prepared.rows, await readCatalog(tx));
    const batch = await tx.productImportBatch.findUniqueOrThrow({ where: { id: PRODUCT_UNIT_BATCH } });
    assertExistingBatch(batch, prepared.checksum, plan.summary);
    if (batch.status === 'APPLIED') return { applied: false, summary: plan.summary };
    let changed = 0;
    for (const unit of ['KG', 'UNIT'] as const) {
      const pending = plan.targets.filter(target => target.unit === unit && target.previousUnit === 'PENDING').map(target => target.skuId);
      if (pending.length) changed += (await tx.sku.updateMany({ where: { id: { in: pending }, unit: 'PENDING' }, data: { unit } })).count;
    }
    if (changed !== plan.summary.changes) fail('CATALOG_CHANGED_DURING_CLASSIFICATION');
    await tx.productImportBatch.update({ where: { id: PRODUCT_UNIT_BATCH }, data: {
      status: 'APPLIED', appliedAt: new Date(), report: {
        ...plan.summary, checksum: prepared.checksum, bulkSourceIds: prepared.rows.map(row => row.sourceId),
      } as unknown as Prisma.InputJsonObject,
    } });
    return { applied: true, summary: plan.summary };
  }, { isolationLevel: 'ReadCommitted', maxWait: 15000, timeout: 60000 });
}
