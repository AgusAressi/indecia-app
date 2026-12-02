import { canReviewTasks, localDateTime } from './tasks';

/**
 * D-146 y D-147 (`06` 4.9): aviso del respaldo cifrado en el inicio para administración y superadmin. Rojo para los
 * graves; amarillo para los leves (NOT_UPLOADED y PARTIAL_OK). Ninguno bloquea la pantalla. El problema lo calcula el
 * servidor; acá solo se decide el texto para el mostrador, sin jerga técnica ni códigos de error ni tamaños.
 */
export type BackupProblem = 'NEVER' | 'STUCK' | 'FAILED' | 'STALE' | 'SMALL' | 'NOT_UPLOADED' | 'PARTIAL_OK';
export type BackupLastRun = {
  runDate: string; startedAt: string; finishedAt: string | null; result: 'RUNNING' | 'OK' | 'FAILED';
  sizeBytes: number | null; uploaded: boolean | null; localCopy: boolean | null; errorCode: string | null;
};
export type BackupStatus = { lastRun: BackupLastRun | null; lastOk: { finishedAt: string | null; sizeBytes: number | null } | null;
  /** D-147: el último OK que llegó a Drive; es el "respaldo bueno" de los textos. */
  lastGood: { finishedAt: string | null } | null; problem: BackupProblem | null };
export type BackupNotice = { tone: 'danger' | 'warning'; title: string; text: string };

/** Mismo permiso que la revisión diaria (`tasks.review`, A y S): la vendedora no pide el estado (403) ni ve el aviso. */
export const canReadBackupStatus = (permissions: readonly string[]) => canReviewTasks(permissions);

/** "16/11", en la hora de Córdoba; vacío si la fecha no se puede leer. */
function localDay(iso: string | null | undefined): string {
  return iso ? localDateTime(iso).split(' ')[0] ?? '' : '';
}

// No "al administrador": así se llama el rol de la dueña, que es quien lee el aviso.
const ASK = 'Avisale a quien mantiene el sistema.';

export function backupNoticeText(status: BackupStatus | null): BackupNotice | null {
  if (!status || status.problem === null) return null;
  // `day` es el del último OK (lo que avisan SMALL y NOT_UPLOADED); `goodDay`, el del último que llegó a Drive (D-147).
  const day = localDay(status.lastOk?.finishedAt);
  const goodDay = localDay(status.lastGood?.finishedAt);
  const lastGood = goodDay ? `El último respaldo bueno es del ${goodDay}.` : 'Todavía no hay ningún respaldo bueno.';
  switch (status.problem) {
    case 'NEVER': return { tone: 'danger', title: 'Todavía no hay respaldos de los datos', text: `El respaldo automático todavía no está configurado o nunca llegó a correr. ${ASK}` };
    case 'STUCK': return { tone: 'danger', title: 'El último respaldo quedó trabado', text: `Empezó y no terminó. ${lastGood} ${ASK}` };
    case 'FAILED': return { tone: 'danger', title: 'El último respaldo no se completó', text: `${lastGood} ${ASK}` };
    case 'STALE': return { tone: 'danger', title: 'Hace más de un día que no hay un respaldo bueno', text: `${lastGood} ${ASK}` };
    case 'SMALL': return { tone: 'danger', title: 'El último respaldo salió mucho más chico de lo normal', text: `${day ? `El del ${day} ` : 'El último '}puede estar incompleto y hay que revisarlo. ${ASK}` };
    case 'NOT_UPLOADED': return { tone: 'warning', title: 'No se completó la copia en la nube', text: `El respaldo${day ? ` del ${day}` : ''} se hizo, pero la copia en la nube quedó incompleta. Se puede seguir trabajando; si se repite, avisale a quien mantiene el sistema.` };
    case 'PARTIAL_OK': return { tone: 'warning', title: 'El respaldo se hizo, con un detalle pendiente', text: `El respaldo está en Drive, pero no se pudo guardar la copia local o borrar las viejas. ${ASK}` };
    default: return { tone: 'danger', title: 'Hay un problema con el respaldo', text: `${lastGood} ${ASK}` };
  }
}
