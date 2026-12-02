import test from 'node:test';
import assert from 'node:assert/strict';
import { backupNoticeText, canReadBackupStatus, type BackupLastRun, type BackupProblem, type BackupStatus } from '../src/features/tasks/backup.ts';

// Datos ficticios. El problema lo calcula la API (`06` 4.9, D-146); la web solo elige el texto del aviso.
const ADMIN = ['tasks.use', 'tasks.review', 'inventory.read'];
const SELLER = ['tasks.use', 'sales.write', 'inventory.read'];
const run: BackupLastRun = { runDate: '2026-12-01', startedAt: '2026-12-01T06:00:00.000Z', finishedAt: '2026-12-01T06:04:00.000Z', result: 'FAILED', sizeBytes: 123456, uploaded: false, localCopy: true, errorCode: 'UPLOAD_FAILED' };
// 01:30 UTC del 30/11 = 22:30 del 29/11 en Córdoba: la fecha se muestra en la hora del local.
const status = (problem: BackupProblem | null, lastOk: BackupStatus['lastOk'] = { finishedAt: '2026-11-30T01:30:00.000Z', sizeBytes: 98765 }, lastGood: BackupStatus['lastGood'] = lastOk && { finishedAt: lastOk.finishedAt }): BackupStatus => ({ lastRun: run, lastOk, lastGood, problem });
const PROBLEMS: BackupProblem[] = ['NEVER', 'STUCK', 'FAILED', 'STALE', 'SMALL', 'NOT_UPLOADED', 'PARTIAL_OK'];

test('D-146: un último OK sin hora de fin se trata como sin fecha', () => {
  assert.equal(backupNoticeText(status('FAILED', { finishedAt: null, sizeBytes: 1 }))?.text, 'Todavía no hay ningún respaldo bueno. Avisale a quien mantiene el sistema.');
});

test('D-147: "el último respaldo bueno" es el último que llegó a Drive, no el último OK', () => {
  // Anoche solo quedó la copia local (OK sin Drive); el último que llegó a Drive es del 27/11.
  const localOnly = { finishedAt: '2026-12-01T02:04:00.000Z', sizeBytes: 98765 };
  assert.equal(backupNoticeText(status('STALE', localOnly, { finishedAt: '2026-11-28T02:00:00.000Z' }))?.text, 'El último respaldo bueno es del 27/11. Avisale a quien mantiene el sistema.');
  assert.equal(backupNoticeText(status('STALE', localOnly, null))?.text, 'Todavía no hay ningún respaldo bueno. Avisale a quien mantiene el sistema.');
  // NOT_UPLOADED sigue hablando del último OK (el que no llegó a la nube).
  assert.match(backupNoticeText(status('NOT_UPLOADED', localOnly, null))!.text, /^El respaldo del 30\/11 se hizo/);
});

test('D-146: sin problema no hay aviso', () => {
  assert.equal(backupNoticeText(status(null)), null);
  assert.equal(backupNoticeText(null), null);
});

test('D-146 y D-147: un aviso por cada problema, con título, texto y tono (rojo los graves; amarillo NOT_UPLOADED y PARTIAL_OK)', () => {
  assert.deepEqual(backupNoticeText({ lastRun: null, lastOk: null, lastGood: null, problem: 'NEVER' }), { tone: 'danger', title: 'Todavía no hay respaldos de los datos', text: 'El respaldo automático todavía no está configurado o nunca llegó a correr. Avisale a quien mantiene el sistema.' });
  assert.deepEqual(backupNoticeText(status('STUCK')), { tone: 'danger', title: 'El último respaldo quedó trabado', text: 'Empezó y no terminó. El último respaldo bueno es del 29/11. Avisale a quien mantiene el sistema.' });
  assert.deepEqual(backupNoticeText(status('FAILED')), { tone: 'danger', title: 'El último respaldo no se completó', text: 'El último respaldo bueno es del 29/11. Avisale a quien mantiene el sistema.' });
  assert.deepEqual(backupNoticeText(status('STALE')), { tone: 'danger', title: 'Hace más de un día que no hay un respaldo bueno', text: 'El último respaldo bueno es del 29/11. Avisale a quien mantiene el sistema.' });
  assert.deepEqual(backupNoticeText(status('SMALL')), { tone: 'danger', title: 'El último respaldo salió mucho más chico de lo normal', text: 'El del 29/11 puede estar incompleto y hay que revisarlo. Avisale a quien mantiene el sistema.' });
  assert.deepEqual(backupNoticeText(status('NOT_UPLOADED')), { tone: 'warning', title: 'No se completó la copia en la nube', text: 'El respaldo del 29/11 se hizo, pero la copia en la nube quedó incompleta. Se puede seguir trabajando; si se repite, avisale a quien mantiene el sistema.' });
  assert.deepEqual(backupNoticeText(status('PARTIAL_OK')), { tone: 'warning', title: 'El respaldo se hizo, con un detalle pendiente', text: 'El respaldo está en Drive, pero no se pudo guardar la copia local o borrar las viejas. Avisale a quien mantiene el sistema.' });
});

test('D-146: sin un respaldo bueno, lo dice en vez de mostrar una fecha', () => {
  assert.equal(backupNoticeText(status('FAILED', null))?.text, 'Todavía no hay ningún respaldo bueno. Avisale a quien mantiene el sistema.');
  assert.equal(backupNoticeText(status('STUCK', null))?.text, 'Empezó y no terminó. Todavía no hay ningún respaldo bueno. Avisale a quien mantiene el sistema.');
});

test('D-146: textos para el mostrador, sin jerga técnica, códigos de error ni tamaños', () => {
  const forbidden = /dump|rclone|drive|api|mysql|cifrad|sha|byte|\bkb\b|\bmb\b|\bgb\b|error|code|[A-Z]{2,}_[A-Z]|123456|98765|null|undefined/i;
  for (const problem of PROBLEMS) {
    for (const lastOk of [status(problem).lastOk, null]) {
      const notice = backupNoticeText(status(problem, lastOk));
      assert.ok(notice, problem);
      const text = `${notice.title} ${notice.text}`;
      // "Drive" solo en PARTIAL_OK: es el texto que pidió Agus (D-147) y la dueña conoce el Drive de Indecia.
      assert.doesNotMatch(problem === 'PARTIAL_OK' ? text.replace(/\bDrive\b/g, '') : text, forbidden, `${problem}: ${text}`);
      assert.match(text, /avisale a quien mantiene el sistema/i, `${problem} dice qué hacer`);
    }
  }
});

test('D-146: la vendedora no pide el estado del respaldo; administración y superadmin, sí', () => {
  assert.equal(canReadBackupStatus(SELLER), false);
  assert.equal(canReadBackupStatus(ADMIN), true);
  assert.equal(canReadBackupStatus([]), false);
});
