import { Prisma, type PrismaClient } from '@prisma/client';

// F3.8 (decisión 5; `05` §6.4, CA-SEG-08) · Purga de las filas crudas de importación a los 90 días de APLICADA la
// importación (se aplica después de conciliar). Se vacía solo `raw`: el resto de la fila, el `report` del batch y las
// External*Reference se conservan, y la reimportación no lee `raw` (corta por `status === 'APPLIED'`).
// La llama la tarea diaria RETENTION_PURGE (`src/retention.ts`); lo que hizo queda en ScheduledRun.detail, solo con
// cantidades.
export const RAW_RETENTION_DAYS = 90;

export function rawCutoff(now: Date): Date { return new Date(now.getTime() - RAW_RETENTION_DAYS * 86_400_000); }

export interface RawPurgeResult { personBatches: number; personRows: number; productBatches: number; productRows: number; truncated: boolean; }

type Kind = 'person' | 'product';
const tables: Record<Kind, { batch: Prisma.Sql; row: Prisma.Sql }> = {
  person: { batch: Prisma.raw('PersonImportBatch'), row: Prisma.raw('PersonImportRow') },
  product: { batch: Prisma.raw('ProductImportBatch'), row: Prisma.raw('ProductImportRow') },
};

/**
 * Por batch (`seguridad`, M-4): cada `UPDATE ... SET raw = NULL ... LIMIT n` es su propia transacción (una tanda chica no
 * retiene bloqueos mientras corren las demás). Al final, `rawPurgedAt` se marca en una sola sentencia y solo si ya no queda
 * ninguna fila del batch con `raw` cargado. Si se llega al tope de tandas o algo falla, el batch queda sin marcar y la
 * próxima corrida lo retoma (solo toca las filas con `raw` todavía cargado). Un batch ya marcado no se vuelve a tocar.
 */
export async function purgeImportRaw(db: PrismaClient, now: Date, batchSize = 500, maxBatches = 1000): Promise<RawPurgeResult> {
  const cutoff = rawCutoff(now);
  const result: RawPurgeResult = { personBatches: 0, personRows: 0, productBatches: 0, productRows: 0, truncated: false };
  for (const kind of ['person', 'product'] as const) {
    const { batch, row } = tables[kind];
    const due = await db.$queryRaw<{ id: string }[]>`SELECT id FROM ${batch} WHERE appliedAt IS NOT NULL AND appliedAt < ${cutoff} AND rawPurgedAt IS NULL ORDER BY id`;
    for (const { id } of due) {
      let rows = 0;
      for (let i = 0; i < maxBatches; i++) {
        const updated = await db.$executeRaw`UPDATE ${row} SET raw = NULL WHERE batchId = ${id} AND raw IS NOT NULL ORDER BY id LIMIT ${batchSize}`;
        rows += updated; if (updated < batchSize) break;
      }
      const marked = await db.$executeRaw`UPDATE ${batch} SET rawPurgedAt = ${now} WHERE id = ${id} AND rawPurgedAt IS NULL AND NOT EXISTS (SELECT 1 FROM ${row} WHERE batchId = ${id} AND raw IS NOT NULL)`;
      if (kind === 'person') { result.personRows += rows; result.personBatches += marked; }
      else { result.productRows += rows; result.productBatches += marked; }
      if (!marked) result.truncated = true;
    }
  }
  return result;
}
