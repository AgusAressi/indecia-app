import type { PrismaClient } from '@prisma/client';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { isRole } from './auth/policy.js';

// D-146 (`06` 4.9, `08` §7): estado del respaldo cifrado. Las filas de `ScheduledRun` con `job='BACKUP'` las escribe un
// script externo (`scripts/ops/respaldo.mjs`, usuario `indecia_backup`), así que acá su `detail` no es confiable: cada
// campo con un tipo inesperado se toma como ausente y la respuesta nunca se rompe. No se devuelven `counts` ni
// `sha256Prefix` (quedan para la restauración).

export const BACKUP_JOB = 'BACKUP';
export const BACKUP_STUCK_MS = 2 * 60 * 60_000;
export const BACKUP_STALE_MS = 26 * 60 * 60_000;
/** Filas que se leen: alcanza para el último terminado y los dos últimos OK de casi dos semanas. */
export const BACKUP_READ_LIMIT = 10;
export const BACKUP_ERROR_CODES = ['CONFIG_INVALID', 'INSTALL_IN_PROGRESS', 'DUMP_FAILED', 'DUMP_INCOMPLETE', 'ENCRYPT_FAILED', 'LOCAL_COPY_FAILED', 'UPLOAD_FAILED', 'RETENTION_FAILED'] as const;

export type BackupResult = 'RUNNING' | 'OK' | 'FAILED';
export type BackupProblem = 'NEVER' | 'STUCK' | 'FAILED' | 'STALE' | 'SMALL' | 'NOT_UPLOADED' | 'PARTIAL_OK';
export interface BackupRun {
  runDate: string; startedAt: Date; finishedAt: Date | null; result: BackupResult;
  sizeBytes: number | null; uploaded: boolean | null; localCopy: boolean | null; errorCode: typeof BACKUP_ERROR_CODES[number] | null;
}
export interface RawScheduledRun { runDate: Date; startedAt: Date; finishedAt: Date | null; result: string; detail: unknown }

/**
 * Normaliza una fila escrita por el script. Un `result` desconocido se trata como `FAILED` (algo anduvo mal y el
 * servidor no inventa un OK); un `errorCode` fuera de la lista se descarta para no reenviar texto arbitrario.
 */
export function parseBackupRun(row: RawScheduledRun): BackupRun {
  const detail = row.detail && typeof row.detail === 'object' && !Array.isArray(row.detail) ? row.detail as Record<string, unknown> : {};
  const size = detail.sizeBytes;
  const code = detail.errorCode;
  return {
    runDate: row.runDate.toISOString().slice(0, 10),
    startedAt: row.startedAt,
    finishedAt: row.finishedAt,
    result: row.result === 'RUNNING' || row.result === 'OK' || row.result === 'FAILED' ? row.result : 'FAILED',
    sizeBytes: typeof size === 'number' && Number.isSafeInteger(size) && size >= 0 ? size : null,
    uploaded: typeof detail.uploaded === 'boolean' ? detail.uploaded : null,
    localCopy: typeof detail.localCopy === 'boolean' ? detail.localCopy : null,
    errorCode: typeof code === 'string' && (BACKUP_ERROR_CODES as readonly string[]).includes(code) ? code as BackupRun['errorCode'] : null,
  };
}

/**
 * `problem` de `06` 4.9, en este orden. `runs` va ordenado por `runDate` desc (el primero es el último).
 * Un RUNNING de hasta 2 h no es falla: se evalúan las demás reglas con el último terminado.
 */
export function backupProblem(runs: readonly BackupRun[], now: Date): BackupProblem | null {
  const last = runs[0];
  if (!last) return 'NEVER';
  if (last.result === 'RUNNING' && now.getTime() - last.startedAt.getTime() > BACKUP_STUCK_MS) return 'STUCK';
  const lastFinished = runs.find(run => run.result !== 'RUNNING');
  if (lastFinished?.result === 'FAILED') return 'FAILED';
  const oks = runs.filter(run => run.result === 'OK');
  // D-147: para STALE, "bueno" es un OK que llegó a Drive. Un OK con solo la copia local no cuenta: si la PC se pierde,
  // esa copia se pierde con ella.
  if (!oks.some(run => isGoodBackup(run) && run.finishedAt && now.getTime() - run.finishedAt.getTime() <= BACKUP_STALE_MS)) return 'STALE';
  const [lastOk, previousOk] = oks;
  if (lastOk && previousOk && lastOk.sizeBytes !== null && previousOk.sizeBytes !== null && lastOk.sizeBytes * 2 < previousOk.sizeBytes) return 'SMALL';
  if (lastOk?.uploaded === false) return 'NOT_UPLOADED';
  // D-147: llegó entero a Drive, pero falló la copia local o el borrado de las viejas. Sin aviso, el disco o el Drive se
  // llenarían sin que nadie se entere.
  if (lastOk?.uploaded === true && (lastOk.errorCode === 'LOCAL_COPY_FAILED' || lastOk.errorCode === 'RETENTION_FAILED')) return 'PARTIAL_OK';
  return null;
}

/** D-147: un respaldo "bueno" es un OK que llegó entero a Drive (`uploaded: true`). */
export const isGoodBackup = (run: BackupRun) => run.result === 'OK' && run.uploaded === true;

export function backupStatus(runs: readonly BackupRun[], now: Date) {
  const last = runs[0];
  const lastOk = runs.find(run => run.result === 'OK');
  const lastGood = runs.find(isGoodBackup);
  return {
    lastRun: last ? { runDate: last.runDate, startedAt: last.startedAt.toISOString(), finishedAt: last.finishedAt?.toISOString() ?? null, result: last.result,
      sizeBytes: last.sizeBytes, uploaded: last.uploaded, localCopy: last.localCopy, errorCode: last.errorCode } : null,
    lastOk: lastOk ? { finishedAt: lastOk.finishedAt?.toISOString() ?? null, sizeBytes: lastOk.sizeBytes } : null,
    lastGood: lastGood ? { finishedAt: lastGood.finishedAt?.toISOString() ?? null } : null,
    problem: backupProblem(runs, now),
  };
}

export async function readBackupStatus(db: PrismaClient, now = new Date()) {
  const select = { runDate: true, startedAt: true, finishedAt: true, result: true, detail: true } as const;
  const rows = await db.scheduledRun.findMany({ where: { job: BACKUP_JOB }, orderBy: { runDate: 'desc' }, take: BACKUP_READ_LIMIT, select });
  const runs = rows.map(parseBackupRun);
  // Si la ventana está llena y no trae un respaldo bueno (OK que llegó a Drive), el último bueno quedó afuera: se busca
  // aparte para que el aviso diga su fecha en lugar de "todavía no hay ningún respaldo bueno". Es más viejo que todas las
  // filas leídas, así que va al final; las reglas de `backupProblem` siguen mirando primero las filas recientes.
  if (rows.length === BACKUP_READ_LIMIT && !runs.some(isGoodBackup)) {
    const older = await db.scheduledRun.findFirst({ where: { job: BACKUP_JOB, result: 'OK', detail: { path: '$.uploaded', equals: true } }, orderBy: { runDate: 'desc' }, select });
    if (older) runs.push(parseBackupRun(older));
  }
  return backupStatus(runs, now);
}

interface Options { db: PrismaClient; currentUser: (request: FastifyRequest) => { id: bigint; role: { code: string } } | undefined }
export function registerBackupStatus(app: FastifyInstance, { db, currentUser }: Options) {
  // Mismo permiso que la revisión diaria (`tasks.review`: A y S; la vendedora recibe 403 del hook de permisos).
  app.get('/system/backup/status', { config: { permission: 'tasks.review' } }, async (request: FastifyRequest, reply: FastifyReply) => {
    reply.header('Cache-Control', 'no-store');
    const user = currentUser(request);
    if (!user || !isRole(user.role.code)) return reply.code(401).send({ message: 'Iniciá sesión para continuar.' });
    return readBackupStatus(db);
  });
}
