import test from 'node:test';
import assert from 'node:assert/strict';
import { canReviewTasks, canUseTasks, doneText, lastPage, localDateTime, newTaskChange, pendingCountText, reviewProblem, reviewProblemText, reviewRunText, showReviewNotice, taskDateText, taskDoneChange, taskLotRow, taskOriginText, titleError, type LastReview, type ReviewStatus, type TaskLot, taskDateMax } from '../src/features/tasks/tasks.ts';

// Datos ficticios. Qué lotes entran, su estado y quién hizo la tarea lo decide la API (F2.4); la web solo lo muestra.
const ADMIN = ['tasks.use', 'tasks.review', 'inventory.read'];
const SELLER = ['tasks.use', 'sales.write', 'inventory.read'];
const lot = (extra: Partial<TaskLot> = {}): TaskLot => ({ lotId: '41', productName: 'Yogur griego natural', productCode: 'YOG-001', unit: 'UNIT', lotCode: 'L-2305', expiresOn: '2026-11-20', noticeStatus: 'NEAR', dateStatus: 'NEAR', balance: '6', state: 'ACTIVE', ...extra });

test('RF-VTO-06: fila de lote de la tarea automática con producto (código), lote, vence, saldo y estado por fecha', () => {
  assert.deepEqual(taskLotRow(lot()), { id: '41', product: 'Yogur griego natural (YOG-001)', lot: 'L-2305', lotKind: 'supplier', expires: '20/11/2026', balance: '6 u.', dateStatus: 'NEAR', dateLabel: 'Vence pronto', stateLabel: null });
  // Lote interno (sin código del proveedor) y lote sin código.
  const internal = taskLotRow(lot({ lotCode: 'INT-20261105-000042' }));
  assert.equal(internal.lot, 'Interno INT-20261105-000042');
  assert.equal(internal.lotKind, 'internal');
  const none = taskLotRow(lot({ lotCode: null, expiresOn: null }));
  assert.equal(none.lot, 'Sin código');
  assert.equal(none.lotKind, 'none');
  assert.equal(none.expires, 'Sin fecha');
  // Granel: el saldo sin pasar por float, con coma, sin ceros de más y con la unidad (F2.6).
  assert.equal(taskLotRow(lot({ unit: 'KG', balance: '0.250' })).balance, '0,25 kg');
  assert.equal(taskLotRow(lot({ unit: 'KG', balance: '1250.500' })).balance, '1.250,5 kg');
  // Unidad pendiente o desconocida: sin sufijo, nunca el valor crudo.
  assert.equal(taskLotRow(lot({ unit: 'PENDING' })).balance, '6');
  assert.equal(taskLotRow(lot({ unit: 'OTRA' as never })).balance, '6');
});

test('estado por fecha: "Vencido" si lo estaba al avisarse o lo está hoy; si no, el de hoy', () => {
  assert.equal(taskLotRow(lot({ noticeStatus: 'EXPIRED', dateStatus: 'EXPIRED' })).dateLabel, 'Vencido');
  // Se avisó vencido (recibido el mismo día o la revisión estuvo caída) aunque hoy figure otro estado.
  assert.equal(taskLotRow(lot({ noticeStatus: 'EXPIRED', dateStatus: 'NEAR' })).dateStatus, 'EXPIRED');
  // Se avisó por vencer y hoy ya venció.
  assert.equal(taskLotRow(lot({ noticeStatus: 'NEAR', dateStatus: 'EXPIRED' })).dateStatus, 'EXPIRED');
  // Se avisó por vencer y hoy está vigente (cambió el umbral): se muestra el estado de hoy.
  assert.equal(taskLotRow(lot({ noticeStatus: 'NEAR', dateStatus: 'VALID' })).dateLabel, 'Vigente');
  assert.equal(taskLotRow(lot({ dateStatus: 'UNKNOWN' })).dateLabel, 'Sin fecha');
  // Un valor desconocido no se muestra crudo.
  assert.equal(taskLotRow(lot({ dateStatus: 'OTRO' as never })).dateLabel, 'Sin fecha');
  // Lote que ya no está activo: se aclara.
  assert.equal(taskLotRow(lot({ state: 'EXHAUSTED', balance: '0' })).stateLabel, 'Agotado');
  assert.equal(taskLotRow(lot({ state: 'WRITTEN_OFF', balance: '0' })).stateLabel, 'Dado de baja');
});

test('la fila de lote solo copia lo que se muestra: nada de costos aunque la respuesta los trajera', () => {
  const row = taskLotRow({ ...lot(), unitCost: '1450.00', margin: '0.40' } as TaskLot);
  assert.deepEqual(Object.keys(row).sort(), ['balance', 'dateLabel', 'dateStatus', 'expires', 'id', 'lot', 'lotKind', 'product', 'stateLabel']);
  assert.ok(!JSON.stringify(row).includes('1450'));
});

test('CA-TAR-01: "Hecha por X el dd/mm hh:mm" en la hora del local', () => {
  // 17:05 UTC = 14:05 en Córdoba (UTC-3).
  assert.equal(doneText({ doneBy: 'la dueña', doneAt: '2026-11-16T17:05:00.000Z' }), 'Hecha por la dueña el 16/11 14:05');
  // Pasada la medianoche UTC sigue siendo el día anterior en el local.
  assert.equal(doneText({ doneBy: 'Carla', doneAt: '2026-11-17T01:30:00.000Z' }), 'Hecha por Carla el 16/11 22:30');
  assert.equal(doneText({ doneBy: null, doneAt: '2026-11-16T17:05:00.000Z' }), 'Hecha el 16/11 14:05');
  assert.equal(doneText({ doneBy: 'la dueña', doneAt: null }), 'Hecha por la dueña');
  assert.equal(localDateTime('no es fecha'), '');
});

test('origen, fecha y conteo de la tarea', () => {
  assert.equal(taskOriginText({ kind: 'AUTOMATIC', createdBy: null, createdBySystem: true }), 'Automática');
  assert.equal(taskOriginText({ kind: 'MANUAL', createdBy: 'Carla', createdBySystem: false }), 'Creada por Carla');
  assert.equal(taskDateText('2026-11-16', '2026-11-16'), '16/11/2026 (hoy)');
  assert.equal(taskDateText('2026-11-14', '2026-11-16'), '14/11/2026');
  assert.equal(pendingCountText(0), 'No hay tareas pendientes');
  assert.equal(pendingCountText(1), '1 tarea pendiente');
  assert.equal(pendingCountText(4), '4 tareas pendientes');
  assert.equal(lastPage(0, 20), 1);
  assert.equal(lastPage(20, 20), 1);
  assert.equal(lastPage(21, 20), 2);
});

test('nueva tarea: título, fecha y la clave, nada de más; marcar hecha: solo la clave', () => {
  assert.deepEqual(newTaskChange('  Reponer la góndola de granolas ', '2026-11-16', 'k-task-1'), { method: 'POST', path: '/tasks', body: { title: 'Reponer la góndola de granolas', taskDate: '2026-11-16', idempotencyKey: 'k-task-1' } });
  // Sin fecha, la pone el servidor (hoy en el local).
  assert.deepEqual(newTaskChange('Llamar al proveedor', '', 'k-task-2').body, { title: 'Llamar al proveedor', idempotencyKey: 'k-task-2' });
  assert.deepEqual(taskDoneChange('17', 'k-done-1'), { method: 'POST', path: '/tasks/17/done', body: { idempotencyKey: 'k-done-1' } });
  // El reintento reenvía el mismo objeto: con la misma clave se obtiene el mismo resultado sin duplicar.
  const first = taskDoneChange('17', 'k-done-1');
  assert.deepEqual(first, taskDoneChange('17', 'k-done-1'));
  assert.equal(taskDoneChange('1/../2', 'k').path, '/tasks/1%2F..%2F2/done');
});

test('título de la tarea: de 3 a 160 caracteres, como la API', () => {
  assert.equal(titleError('ab'), 'Escribí la tarea con al menos 3 caracteres.');
  assert.equal(titleError('   ab   '), 'Escribí la tarea con al menos 3 caracteres.');
  assert.equal(titleError('abc'), null);
  assert.equal(titleError('x'.repeat(160)), null);
  assert.equal(titleError('x'.repeat(161)), 'La tarea puede tener hasta 160 caracteres.');
});

const run = (extra: Partial<LastReview> = {}): LastReview => ({ runDate: '2026-11-16', result: 'OK', startedAt: '2026-11-16T09:00:00.000Z', finishedAt: '2026-11-16T09:00:02.000Z', stale: false, ...extra });
const status = (lastRun: LastReview | null): ReviewStatus => ({ lastRun, today: '2026-11-16' });
// 10:00 UTC = 7:00 en Córdoba; 8:00 UTC = 5:00 en Córdoba.
const AFTER_SIX = new Date('2026-11-16T10:00:00.000Z'), BEFORE_SIX = new Date('2026-11-16T08:00:00.000Z');

test('D-115: cuándo el inicio avisa que la revisión diaria no se completó', () => {
  assert.equal(reviewProblem(status(null), AFTER_SIX), 'NEVER');
  assert.equal(reviewProblem(status(null), BEFORE_SIX), 'NEVER');
  assert.equal(reviewProblem(status(run({ result: 'FAILED' })), AFTER_SIX), 'FAILED');
  assert.equal(reviewProblem(status(run({ result: 'RUNNING', finishedAt: null, stale: true })), AFTER_SIX), 'STALE');
  // En curso hace menos de 15 minutos: no se avisa.
  assert.equal(reviewProblem(status(run({ result: 'RUNNING', finishedAt: null, stale: false })), AFTER_SIX), null);
  // La última es de ayer: después de las 6:00 se avisa; antes, todavía no le tocaba.
  assert.equal(reviewProblem(status(run({ runDate: '2026-11-15' })), AFTER_SIX), 'NOT_RUN');
  assert.equal(reviewProblem(status(run({ runDate: '2026-11-15' })), BEFORE_SIX), null);
  // OK de hoy: no hay aviso.
  assert.equal(reviewProblem(status(run()), AFTER_SIX), null);
  // Las 6:00 en punto ya cuentan (9:00 UTC).
  assert.equal(reviewProblem(status(run({ runDate: '2026-11-15' })), new Date('2026-11-16T09:00:00.000Z')), 'NOT_RUN');
});

test('la vendedora no ve el aviso de la revisión; administración sí', () => {
  assert.equal(canUseTasks(SELLER), true);
  assert.equal(canReviewTasks(SELLER), false);
  assert.equal(showReviewNotice(SELLER, status(null), AFTER_SIX), false);
  assert.equal(showReviewNotice(SELLER, status(run({ result: 'FAILED' })), AFTER_SIX), false);
  assert.equal(showReviewNotice(ADMIN, status(run({ result: 'FAILED' })), AFTER_SIX), true);
  assert.equal(showReviewNotice(ADMIN, status(run()), AFTER_SIX), false);
  // Sin el estado (todavía cargando o con error), no hay aviso.
  assert.equal(showReviewNotice(ADMIN, null, AFTER_SIX), false);
});

test('textos del aviso y del resultado de "Reintentar"', () => {
  assert.match(reviewProblemText('FAILED', run({ result: 'FAILED' })), /^La revisión del 16\/11\/2026 falló\./);
  assert.match(reviewProblemText('STALE', run({ result: 'RUNNING', stale: true })), /^Empezó a las 06:00 y no terminó\./);
  assert.match(reviewProblemText('NOT_RUN', run({ runDate: '2026-11-15' })), /\(la última fue del 15\/11\/2026\)/);
  assert.match(reviewProblemText('NEVER', null), /^Todavía no corrió ninguna vez\./);
  const today = '2026-11-16';
  assert.deepEqual(reviewRunText({ ran: true, result: 'OK', detail: { lots: 4, near: 3, expired: 1, taskId: '9' }, lastRun: run() }, today), { tone: 'success', text: 'Revisión completa: 4 lotes nuevos en Tareas.' });
  assert.deepEqual(reviewRunText({ ran: true, result: 'OK', detail: { lots: 1 }, lastRun: run() }, today).text, 'Revisión completa: 1 lote nuevo en Tareas.');
  assert.deepEqual(reviewRunText({ ran: true, result: 'OK', detail: { lots: 0 }, lastRun: run() }, today).text, 'Revisión completa: no hay lotes nuevos por vencer.');
  assert.equal(reviewRunText({ ran: true, result: 'FAILED', detail: { error: 'P2034' }, lastRun: run({ result: 'FAILED' }) }, today).tone, 'danger');
  assert.equal(reviewRunText({ ran: false, lastRun: run() }, today).text, 'La revisión de hoy ya estaba completa.');
  assert.equal(reviewRunText({ ran: false, lastRun: run({ result: 'RUNNING', stale: false }) }, today).tone, 'warning');
});

test('D-120: la fecha máxima de una tarea es un año adelante, igual que en la API (el 29/2 pasa al 28/2)', () => {
  assert.equal(taskDateMax('2026-11-16'), '2027-11-16');
  assert.equal(taskDateMax('2028-02-29'), '2029-02-28');
  assert.equal(taskDateMax('2026-12-31'), '2027-12-31');
});
