import type { PrismaClient } from '@prisma/client';
import { businessDate } from './commerce/calculation.js';
import { claimRun } from './inventory/daily-review.js';
import { purgeAccessData } from './auth/store.js';
import { purgeImportRaw } from './imports/raw-purge.js';

// F3.8 · Purga diaria de retención (`05` §6.4; H-SEG-04; CA-SEG-08 para `raw` de las importaciones).
// Es una tarea de ScheduledRun APARTE de la revisión de
// vencimientos (job propio): si falla, queda FAILED solo esta, y la revisión diaria sigue igual (D-115). Corre con el
// mismo programador (al arrancar y cada 15 minutos, una vez por día después de las 6:00 de Córdoba). No hay usuario:
// lo que hizo queda en ScheduledRun.detail, solo con cantidades.
export const RETENTION_PURGE_JOB = 'RETENTION_PURGE';

/** Un año antes del instante dado (en UTC; el 29/2 pasa al 1/3 del año anterior). */
export function retentionCutoff(now: Date): Date {
  const cutoff = new Date(now.getTime());
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - 1);
  return cutoff;
}

const dateOf = (day: string) => new Date(`${day}T00:00:00.000Z`);

/** Corre la purga del día si le toca. Nunca tira: un error queda como FAILED, solo con su código. */
export async function runRetentionPurge(db: PrismaClient, now = new Date(), force = false, purge: typeof purgeAccessData = purgeAccessData, purgeRaw: typeof purgeImportRaw = purgeImportRaw): Promise<{ ran: boolean; result?: 'OK' | 'FAILED'; detail?: unknown }> {
  const today = businessDate(now);
  if (!await claimRun(db, today, now, force, RETENTION_PURGE_JOB)) return { ran: false };
  const where = { job_runDate: { job: RETENTION_PURGE_JOB, runDate: dateOf(today) } };
  try {
    // F3.8 PR B (decisión 5): además, `raw` de las importaciones aplicadas hace más de 90 días.
    const detail = { ...await purge(db, retentionCutoff(now)), importRaw: { ...await purgeRaw(db, now) } };
    await db.scheduledRun.update({ where, data: { result: 'OK', finishedAt: new Date(), detail } });
    return { ran: true, result: 'OK', detail };
  } catch (error) {
    const code = String((error as { code?: unknown }).code ?? (error as Error)?.name ?? 'ERROR').slice(0, 40);
    await db.scheduledRun.update({ where, data: { result: 'FAILED', finishedAt: new Date(), detail: { error: code } } }).catch(() => undefined);
    return { ran: true, result: 'FAILED', detail: { error: code } };
  }
}
