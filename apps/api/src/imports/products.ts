import { createHash } from 'node:crypto';
import { Prisma, type PrismaClient } from '@prisma/client';

export const APPROVED_PRODUCT_CHECKSUM = '7d814895027250c217a2ba65aad92bfb34bb6858a1f05216eb85e560d184b8bf';
export const PRODUCT_IMPORT_BATCH = 'loguisoft-products-approved-v1';
export type SourceProduct = Record<string, unknown> & {
  ProductoID: number; Codigo: number; Descripcion: string; CodigoBarra: string;
  RubroNombre: string; SubRubroNombre: string; MarcaNombre: string;
  Saldo: number; PrecioVenta1: number; PrecioCostoFinal: number; Eliminado: boolean;
};
export interface ParsedProduct { source: SourceProduct; rowNumber: number; blockNumber: number; }
export interface PreparedProduct extends ParsedProduct { barcode: string | null; barcodeCleared: boolean; }
export interface ProductImportSummary {
  sourceRows: number; products: number; skus: number; pendingUnits: number; barcodes: number;
  sharedBarcodeGroups: number; clearedBarcodes: number; missingBarcodes: number; duplicateDescriptionGroups: number;
  stockPositive: number; stockZero: number; stockNegative: number; zeroPrices: number; zeroCosts: number;
  rootCategories: number; categoryPaths: number; blocks: number[]; createdStockMovements: 0; createdAccessUsers: 0;
}
const normalize = (s: string) => s.normalize('NFKC').trim().toLocaleLowerCase('es').replace(/\s+/g, ' ');
const optional = (s: unknown) => typeof s === 'string' && s.trim() ? s.trim() : null;

/** Parse adjacent JSON arrays as data only, with bounded size and no eval. */
export function parseProductBlocks(text: string): ParsedProduct[] {
  if (Buffer.byteLength(text, 'utf8') > 16 * 1024 * 1024) throw new Error('Product source exceeds16MiB.');
  const rows: ParsedProduct[] = [];
  let offset = text.charCodeAt(0) === 0xfeff ? 1 : 0; let blockNumber = 0;
  while (offset < text.length) {
    while (offset < text.length && /\s/u.test(text[offset]!)) offset++;
    if (offset === text.length) break;
    if (text[offset] !== '[') throw new Error('Expected an array; unexpected source content.');
    const start = offset; let depth = 0; let quoted = false; let escaped = false;
    for (; offset < text.length; offset++) {
      const c = text[offset]!;
      if (quoted) { if (escaped) escaped = false; else if (c === '\\') escaped = true; else if (c === '"') quoted = false; continue; }
      if (c === '"') quoted = true;
      else if (c === '[' || c === '{') depth++;
      else if (c === ']' || c === '}') { depth--; if (depth === 0) { offset++; break; } }
    }
    if (depth !== 0 || quoted) throw new Error('Incomplete product JSON.');
    let block: unknown;
    try { block = JSON.parse(text.slice(start, offset)); } catch { throw new Error('Invalid product JSON.'); }
    if (!Array.isArray(block) || ++blockNumber > 32) throw new Error('Invalid product blocks.');
    for (const entry of block) {
      if (rows.length >= 10000 || !entry || typeof entry !== 'object' || Array.isArray(entry)) throw new Error('Invalid product row.');
      const r = entry as SourceProduct;
      if (!Number.isSafeInteger(r.ProductoID) || r.ProductoID <= 0 || !Number.isSafeInteger(r.Codigo) || r.Codigo < 0) throw new Error('Invalid product identity.');
      if (typeof r.Descripcion !== 'string' || !r.Descripcion.trim() || r.Descripcion.trim().length > 191) throw new Error('Invalid product description.');
      for (const field of ['CodigoBarra','RubroNombre','SubRubroNombre','MarcaNombre'] as const) if (typeof r[field] !== 'string' || r[field].trim().length > (field === 'CodigoBarra' ? 100 : 191)) throw new Error('Invalid product text.');
      for (const field of ['Saldo','PrecioVenta1','PrecioCostoFinal'] as const) if (typeof r[field] !== 'number' || !Number.isFinite(r[field])) throw new Error('Invalid product amount.');
      const quantity = new Prisma.Decimal(String(r.Saldo));
      if (quantity.decimalPlaces() > 12 || quantity.abs().gte('1000000000000000000')) throw new Error('Stock precision exceeds storage.');
      for (const field of ['PrecioVenta1','PrecioCostoFinal'] as const) {
        const amount = new Prisma.Decimal(String(r[field]));
        if (amount.isNegative() || amount.decimalPlaces() > 6 || amount.gte('1000000000000')) throw new Error('Price precision exceeds storage.');
      }
      if (typeof r.Eliminado !== 'boolean') throw new Error('Missing product state.');
      rows.push({ source: r, rowNumber: rows.length + 1, blockNumber });
    }
  }
  if (!rows.length || new Set(rows.map(r => r.source.ProductoID)).size !== rows.length || new Set(rows.map(r => String(r.source.Codigo))).size !== rows.length) throw new Error('Empty source or repeated product identities.');
  return rows;
}

/** Keep descriptions separate. Every member of a shared-barcode group receives no barcode. */
export function prepareProductRows(parsed: ParsedProduct[]): { rows: PreparedProduct[]; summary: ProductImportSummary } {
  const barcodes = new Map<string, number>(); const descriptions = new Map<string, number>();
  for (const { source: r } of parsed) {
    const code = r.CodigoBarra.trim(); if (code) barcodes.set(code, (barcodes.get(code) ?? 0) + 1);
    const name = normalize(r.Descripcion); descriptions.set(name, (descriptions.get(name) ?? 0) + 1);
  }
  const rows = parsed.map(row => { const code = row.source.CodigoBarra.trim(); const barcodeCleared = !!code && barcodes.get(code)! > 1; return { ...row, barcode: code && !barcodeCleared ? code : null, barcodeCleared }; });
  const blocks = Array.from({ length: Math.max(...parsed.map(r => r.blockNumber)) }, (_, i) => parsed.filter(r => r.blockNumber === i + 1).length);
  return { rows, summary: {
    sourceRows: rows.length, products: rows.length, skus: rows.length, pendingUnits: rows.length,
    barcodes: rows.filter(r => r.barcode !== null).length, sharedBarcodeGroups: [...barcodes.values()].filter(n => n > 1).length,
    clearedBarcodes: rows.filter(r => r.barcodeCleared).length, missingBarcodes: rows.filter(r => !r.source.CodigoBarra.trim()).length,
    duplicateDescriptionGroups: [...descriptions.values()].filter(n => n > 1).length,
    stockPositive: rows.filter(r => r.source.Saldo > 0).length, stockZero: rows.filter(r => r.source.Saldo === 0).length, stockNegative: rows.filter(r => r.source.Saldo < 0).length,
    zeroPrices: rows.filter(r => r.source.PrecioVenta1 === 0).length, zeroCosts: rows.filter(r => r.source.PrecioCostoFinal === 0).length,
    rootCategories: new Set(rows.map(r => normalize(r.source.RubroNombre))).size,
    categoryPaths: new Set(rows.map(r => JSON.stringify([normalize(r.source.RubroNombre),normalize(r.source.SubRubroNombre)]))).size,
    blocks, createdStockMovements: 0, createdAccessUsers: 0,
  } };
}

export function prepareApprovedProducts(text: string) {
  const checksum = createHash('sha256').update(text, 'utf8').digest('hex');
  if (checksum !== APPROVED_PRODUCT_CHECKSUM) throw new Error('Product file differs from reviewed source.');
  const plan = prepareProductRows(parseProductBlocks(text)); const s = plan.summary;
  if (s.products !== 2044 || s.barcodes !== 1415 || s.clearedBarcodes !== 10 || s.sharedBarcodeGroups !== 5 || s.duplicateDescriptionGroups !== 5 || s.rootCategories !== 14 || s.categoryPaths !== 75 || s.stockPositive !== 939 || s.stockZero !== 884 || s.stockNegative !== 221 || JSON.stringify(s.blocks) !== JSON.stringify([500,...Array<number>(15).fill(100),44])) throw new Error('Approved product reconciliation differs.');
  return { ...plan, checksum };
}

export async function importApprovedProducts(db: PrismaClient, text: string): Promise<{ applied: boolean; summary: ProductImportSummary }> {
  return applyPreparedProducts(db, prepareApprovedProducts(text));
}
/** La parte de base de datos de la importación (F3.8: separada para probar la reimportación con un plan ficticio). */
export async function applyPreparedProducts(db: PrismaClient, plan: ReturnType<typeof prepareApprovedProducts>): Promise<{ applied: boolean; summary: ProductImportSummary }> {
  return db.$transaction(async tx => {
    await tx.$executeRaw`INSERT INTO ProductImportBatch (id, checksum, sourceSystem) VALUES (${PRODUCT_IMPORT_BATCH}, ${plan.checksum}, 'Loguisoft') ON DUPLICATE KEY UPDATE id = id`;
    await tx.$queryRaw`SELECT id FROM ProductImportBatch WHERE id = ${PRODUCT_IMPORT_BATCH} FOR UPDATE`;
    const batch = await tx.productImportBatch.findUniqueOrThrow({ where: { id: PRODUCT_IMPORT_BATCH } });
    if (batch.checksum !== plan.checksum) throw new Error('Reviewed product batch source differs.');
    if (batch.status === 'APPLIED') return { applied: false, summary: plan.summary };
    if (await tx.externalProductReference.count({ where: { sourceSystem: 'Loguisoft' } })) throw new Error('Existing product references need reconciliation.');
    // Do not silently join pre-existing, potentially unrelated catalogue rows.
    if (await tx.sku.count({ where: { code: { in: plan.rows.map(r => String(r.source.Codigo)) } } })) throw new Error('Existing SKU codes need reconciliation.');
    const rootIds = new Map<string,bigint>(); const childIds = new Map<string,bigint>();
    for (const { source: r } of plan.rows) {
      const rootKey = normalize(r.RubroNombre); const childKey = JSON.stringify([rootKey,normalize(r.SubRubroNombre)]);
      if (!rootIds.has(rootKey)) {
        const root = await tx.category.create({ data: { name: r.RubroNombre.trim() }, select: { id: true } }); rootIds.set(rootKey,root.id);
      }
      if (!childIds.has(childKey)) {
        const child = await tx.category.create({ data: { name: r.SubRubroNombre.trim(), parentId: rootIds.get(rootKey)! }, select: { id: true } }); childIds.set(childKey,child.id);
      }
    }
    for (const row of plan.rows) {
      const r = row.source; const childKey = JSON.stringify([normalize(r.RubroNombre),normalize(r.SubRubroNombre)]);
      const sku = await tx.sku.create({ data: {
        code: String(r.Codigo), unit: 'PENDING', sourceStock: new Prisma.Decimal(String(r.Saldo)), sourceCost: new Prisma.Decimal(String(r.PrecioCostoFinal)), tracksStock: true, active: !r.Eliminado,
        product: { create: { name: r.Descripcion.trim(), brandName: optional(r.MarcaNombre), active: !r.Eliminado, categoryId: childIds.get(childKey)! } },
        basePrice_sku: { create: { amount: new Prisma.Decimal(String(r.PrecioVenta1)), validFrom: batch.createdAt } },
        ...(row.barcode ? { barcode_sku: { create: { code: row.barcode } } } : {}),
      }, select: { id: true } });
      const raw = Object.fromEntries(Object.entries(r).filter(([key]) => !['EmailUsuarioActualiza','ImagenBase64'].includes(key))) as Prisma.InputJsonObject;
      await tx.productImportRow.create({ data: { batchId: PRODUCT_IMPORT_BATCH, rowNumber: row.rowNumber, blockNumber: row.blockNumber, sourceId: String(r.ProductoID), barcodeCleared: row.barcodeCleared, raw } });
      await tx.externalProductReference.create({ data: { sourceSystem: 'Loguisoft', sourceId: String(r.ProductoID), skuId: sku.id, batchId: PRODUCT_IMPORT_BATCH } });
    }
    await tx.productImportBatch.update({ where: { id: PRODUCT_IMPORT_BATCH }, data: { status: 'APPLIED', appliedAt: new Date(), report: plan.summary as unknown as Prisma.InputJsonObject } });
    return { applied: true, summary: plan.summary };
  }, { maxWait: 15000, timeout: 180000 });
}
