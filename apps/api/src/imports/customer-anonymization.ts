import { Prisma } from '@prisma/client';
import { HISTORY_SOURCE } from './sales-history.js';

type Tx = Prisma.TransactionClient;

/** Origen de las referencias de personas de Loguisoft (`personas.ts`). Ojo: el de las ventas es `'loguisoft'`. */
const PERSON_SOURCE = 'Loguisoft';
/** `HistoricalSale.customerSourceId` es BIGINT UNSIGNED; `ExternalPersonReference.sourceId`, texto. */
const NUMERIC_ID = /^[1-9][0-9]{0,19}$/;
const MAX_UNSIGNED_BIGINT = 18446744073709551615n;

/**
 * F3.1 PR B (`06` 4.8, D-32): servicio de Migración que borra las copias de una persona anonimizada en sus tablas, dentro
 * de la transacción de `customers/anonymize.ts` (`06` 3.2, regla 2): `HistoricalSale.customerName` de sus filas y
 * `PersonImportRow.raw` de las filas todavía no purgadas (`raw-purge.ts`), por todas sus referencias, alias incluidos.
 * Las referencias (`ExternalPersonReference`) quedan: son ids de origen, no datos personales, y la reimportación las usa.
 */
export async function anonymizeImportCopies(tx: Tx, personId: bigint, name: string): Promise<{ historicalSales: number; importRows: number }> {
  const references = await tx.externalPersonReference.findMany({ where: { personId, sourceSystem: PERSON_SOURCE }, select: { sourceId: true, batchId: true } });
  if (!references.length) return { historicalSales: 0, importRows: 0 };
  // Se convierte en JS y no con CAST en SQL: en modo estricto un texto no numérico haría fallar el UPDATE.
  const numeric = [...new Set(references.map(r => r.sourceId.trim()).filter(id => NUMERIC_ID.test(id) && BigInt(id) <= MAX_UNSIGNED_BIGINT))].map(id => BigInt(id));
  const historicalSales = numeric.length
    ? await tx.$executeRaw`UPDATE HistoricalSale SET customerName = ${name} WHERE source = ${HISTORY_SOURCE} AND customerSourceId IN (${Prisma.join(numeric)})`
    : 0;
  let importRows = 0;
  for (const batchId of [...new Set(references.map(r => r.batchId))]) {
    const ids = references.filter(r => r.batchId === batchId).map(r => r.sourceId);
    importRows += await tx.$executeRaw`UPDATE PersonImportRow SET raw = NULL WHERE batchId = ${batchId} AND raw IS NOT NULL AND (sourceId IN (${Prisma.join(ids)}) OR selectedSourceId IN (${Prisma.join(ids)}))`;
  }
  return { historicalSales, importRows };
}
