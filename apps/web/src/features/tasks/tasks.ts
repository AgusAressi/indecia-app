import type { AuditedChange } from '../settings/discountSettingsApi';
import { LOT_DATE_LABELS, LOT_STATE_LABELS, quantityWithUnit, type LotDateStatus, type LotState, type StockUnit } from '../lots/lots';
import { salesDate } from '../sales/salesPresentation';

/**
 * F2.4 (RF-TAR-01, RF-VTO-06, CA-TAR-01, D-114, D-115): presentación de la lista de tareas y del aviso de la revisión
 * diaria. Qué lotes entran, su estado y quién hizo cada tarea lo decide la API; acá solo se decide cómo mostrarlo y qué
 * cuerpo mandar. Sin costos: los lotes traen producto, código, vencimiento y saldo, nunca el costo (RN-COM-04).
 */
export type TaskStatus = 'PENDING' | 'DONE';
export type TaskLot = {
  lotId: string; productName: string; productCode: string; lotCode: string | null; expiresOn: string | null;
  /** F2.6: unidad del producto, para mostrar el saldo (u. / kg) y validar la baja. */
  unit: StockUnit;
  /** Cómo estaba el lote cuando la revisión lo avisó. */
  noticeStatus: 'NEAR' | 'EXPIRED';
  /** Cómo está hoy, con el umbral que vale ahora para el producto. */
  dateStatus: LotDateStatus;
  balance: string; state: LotState;
};
export type Task = {
  id: string; title: string; kind: 'MANUAL' | 'AUTOMATIC'; origin: string; taskDate: string | null; status: TaskStatus;
  assignedTo: string | null; createdBy: string | null; createdBySystem: boolean; doneBy: string | null; doneAt: string | null;
  lots: TaskLot[];
};
export type TaskPage = { tasks: Task[]; total: number; page: number; pageSize: number };
export type ReviewResult = 'RUNNING' | 'OK' | 'FAILED';
export type LastReview = { runDate: string; result: ReviewResult; startedAt: string; finishedAt: string | null; stale: boolean };
export type ReviewStatus = { lastRun: LastReview | null; today: string };
export type ReviewRunResponse = { ran: boolean; result?: 'OK' | 'FAILED'; detail?: unknown; lastRun: LastReview | null };

/** Los tres roles tienen `tasks.use` (ver y marcar, `08` 4.2); el aviso de la revisión pide `tasks.review` (A y S). */
export const TASKS_PERMISSION = 'tasks.use';
export const REVIEW_PERMISSION = 'tasks.review';
export const canUseTasks = (permissions: readonly string[]) => permissions.includes(TASKS_PERMISSION);
export const canReviewTasks = (permissions: readonly string[]) => permissions.includes(REVIEW_PERMISSION);
export const TASKS_PAGE_SIZE = 20;

const ZONE = 'America/Argentina/Cordoba';
/** La revisión corre desde las 6:00 de Córdoba (D-115); antes de esa hora, que la de hoy no exista es normal. */
export const REVIEW_HOUR = 6;
function localParts(date: Date) {
  return Object.fromEntries(new Intl.DateTimeFormat('es-AR', { timeZone: ZONE, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date).map(part => [part.type, part.value]));
}
export function localHour(now: Date): number { return Number(localParts(now).hour); }
/** "16/11 14:05", en la hora del local. */
export function localDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const parts = localParts(date);
  return `${parts.day}/${parts.month} ${parts.hour}:${parts.minute}`;
}
function localTime(iso: string): string { return localDateTime(iso).split(' ')[1] ?? ''; }

/** "Automática" o "Creada por X". */
export function taskOriginText(task: Pick<Task, 'kind' | 'createdBy' | 'createdBySystem'>): string {
  if (task.kind === 'AUTOMATIC' || task.createdBySystem) return 'Automática';
  return task.createdBy ? `Creada por ${task.createdBy}` : 'Creada a mano';
}
/** CA-TAR-01: queda quién y cuándo. "Hecha por X el dd/mm hh:mm". */
export function doneText(task: Pick<Task, 'doneBy' | 'doneAt'>): string {
  const when = task.doneAt ? localDateTime(task.doneAt) : '';
  return `Hecha${task.doneBy ? ` por ${task.doneBy}` : ''}${when ? ` el ${when}` : ''}`;
}
/** Fecha de la tarea: "16/11/2026 (hoy)". */
export function taskDateText(taskDate: string | null, today: string): string {
  if (!taskDate) return 'Sin fecha';
  return taskDate === today ? `${salesDate(taskDate)} (hoy)` : salesDate(taskDate);
}

/** Los códigos internos los genera la recepción como `INT-AAAAMMDD-NNNNNN` (F2.2). */
const INTERNAL_CODE = /^INT-/;
export type TaskLotRow = {
  id: string; product: string; lot: string; lotKind: 'supplier' | 'internal' | 'none'; expires: string; balance: string;
  /** Estado por fecha que se muestra (con ícono y texto). Vencido si lo estaba al avisarse o lo está hoy. */
  dateStatus: LotDateStatus; dateLabel: string;
  /** "Agotado" o "Dado de baja" si el lote ya no está activo; null si sigue activo. */
  stateLabel: string | null;
};
/** Unidad conocida o 'PENDING' (sin sufijo): un valor desconocido no se muestra crudo. */
export const lotUnit = (unit: unknown): StockUnit => unit === 'UNIT' || unit === 'KG' ? unit : 'PENDING';
/** Fila de lote de una tarea automática. Solo copia lo que se muestra: si la respuesta trajera algo más, no llega a la vista. */
export function taskLotRow(lot: TaskLot): TaskLotRow {
  const lotKind = lot.lotCode === null ? 'none' : INTERNAL_CODE.test(lot.lotCode) ? 'internal' : 'supplier';
  const known = lot.dateStatus in LOT_DATE_LABELS ? lot.dateStatus : 'UNKNOWN';
  // D-129: un producto "no vence" muestra "no aplica", aunque se haya avisado como vencido antes de cambiarle el tipo.
  const dateStatus: LotDateStatus = known === 'NOT_APPLICABLE' ? known : lot.noticeStatus === 'EXPIRED' || known === 'EXPIRED' ? 'EXPIRED' : known;
  return {
    id: lot.lotId,
    product: `${lot.productName} (${lot.productCode})`,
    lot: lot.lotCode === null ? 'Sin código' : lotKind === 'internal' ? `Interno ${lot.lotCode}` : lot.lotCode,
    lotKind,
    expires: lot.expiresOn ? salesDate(lot.expiresOn) : 'Sin fecha',
    balance: quantityWithUnit(lot.balance, lotUnit(lot.unit)),
    dateStatus, dateLabel: LOT_DATE_LABELS[dateStatus],
    stateLabel: lot.state !== 'ACTIVE' && lot.state in LOT_STATE_LABELS ? LOT_STATE_LABELS[lot.state] : null,
  };
}

export function pendingCountText(count: number): string {
  if (count === 0) return 'No hay tareas pendientes';
  return count === 1 ? '1 tarea pendiente' : `${count} tareas pendientes`;
}
export function lastPage(total: number, pageSize: number): number { return Math.max(1, Math.ceil(total / pageSize)); }

/** Texto del título: 3 a 160 caracteres, como valida la API (INVALID_TITLE). */
export function titleError(title: string): string | null {
  const length = title.trim().length;
  if (length < 3) return 'Escribí la tarea con al menos 3 caracteres.';
  if (length > 160) return 'La tarea puede tener hasta 160 caracteres.';
  return null;
}
/**
 * "Nueva tarea": título, fecha (si se eligió) y la clave. La asignación no se manda en la tanda 1 (no hay un listado de
 * personas que la vendedora pueda consultar). Un reintento reenvía este mismo objeto, con la misma clave.
 */
export function newTaskChange(title: string, taskDate: string, key: string): AuditedChange {
  const body: Record<string, unknown> = { title: title.trim() };
  if (taskDate) body.taskDate = taskDate;
  body.idempotencyKey = key;
  return { method: 'POST', path: '/tasks', body };
}
/** "Marcar como hecha": solo la clave. Quién y cuándo los pone el servidor (CA-TAR-01). */
export function taskDoneChange(id: string, key: string): AuditedChange {
  return { method: 'POST', path: `/tasks/${encodeURIComponent(id)}/done`, body: { idempotencyKey: key } };
}

export type ReviewProblem = 'NEVER' | 'FAILED' | 'STALE' | 'NOT_RUN';
/**
 * D-115: cuándo el inicio avisa que la revisión diaria no se completó. Nunca corrió, falló, quedó trabada (RUNNING hace
 * más de 15 minutos, `stale` lo calcula la API) o ya pasaron las 6:00 y la última no es de hoy. La fecha de hoy es la
 * del servidor; la hora, la de Córdoba.
 */
export function reviewProblem(status: ReviewStatus, now = new Date()): ReviewProblem | null {
  const last = status.lastRun;
  if (!last) return 'NEVER';
  if (last.result === 'FAILED') return 'FAILED';
  if (last.result === 'RUNNING' && last.stale) return 'STALE';
  if (last.runDate !== status.today && localHour(now) >= REVIEW_HOUR) return 'NOT_RUN';
  return null;
}
/** Solo A y S ven el aviso: la vendedora no tiene `tasks.review` ni recibe el estado (403). */
export function showReviewNotice(permissions: readonly string[], status: ReviewStatus | null, now = new Date()): boolean {
  return canReviewTasks(permissions) && status !== null && reviewProblem(status, now) !== null;
}
export const REVIEW_NOTICE_TITLE = 'La revisión diaria de vencimientos no se completó';
export function reviewProblemText(problem: ReviewProblem, last: LastReview | null): string {
  const tail = 'Mientras tanto, los lotes por vencer no aparecen en Tareas.';
  switch (problem) {
    case 'NEVER': return `Todavía no corrió ninguna vez. ${tail}`;
    case 'FAILED': return `La revisión del ${last ? salesDate(last.runDate) : 'último día'} falló. ${tail}`;
    case 'STALE': return `Empezó${last ? ` a las ${localTime(last.startedAt)}` : ''} y no terminó. ${tail}`;
    case 'NOT_RUN': return `Hoy todavía no corrió${last ? ` (la última fue del ${salesDate(last.runDate)})` : ''}. ${tail}`;
  }
}

/** Lo que trae `detail` de una revisión OK: solo conteos. */
function reviewedLots(detail: unknown): number | null {
  if (!detail || typeof detail !== 'object') return null;
  const lots = (detail as { lots?: unknown }).lots;
  return typeof lots === 'number' && Number.isInteger(lots) && lots >= 0 ? lots : null;
}
/** Resultado de "Reintentar": `ok` decide si el aviso se va (verde) o sigue (rojo o amarillo). */
export function reviewRunText(response: ReviewRunResponse, today: string): { tone: 'success' | 'warning' | 'danger'; text: string } {
  if (response.ran && response.result === 'OK') {
    const lots = reviewedLots(response.detail);
    if (lots === 0) return { tone: 'success', text: 'Revisión completa: no hay lotes nuevos por vencer.' };
    if (lots === null) return { tone: 'success', text: 'Revisión completa. Los lotes por vencer están en Tareas.' };
    return { tone: 'success', text: `Revisión completa: ${lots === 1 ? '1 lote nuevo' : `${lots} lotes nuevos`} en Tareas.` };
  }
  if (response.ran) return { tone: 'danger', text: 'La revisión volvió a fallar. Probá de nuevo en unos minutos; si sigue, avisale al superadministrador.' };
  const last = response.lastRun;
  if (last && last.runDate === today && last.result === 'OK') return { tone: 'success', text: 'La revisión de hoy ya estaba completa.' };
  if (last && last.result === 'RUNNING' && !last.stale) return { tone: 'warning', text: 'La revisión está corriendo en este momento. Actualizá en unos minutos.' };
  return { tone: 'warning', text: 'La revisión no corrió. Probá de nuevo en unos minutos.' };
}

/** D-120: la fecha de una tarea manual va desde hoy hasta un año adelante (mismo criterio que la API). */
export function taskDateMax(today: string): string {
  const [y, m, d] = today.split('-').map(Number) as [number, number, number];
  const next = new Date(Date.UTC(y + 1, m - 1, d));
  return next.getUTCMonth() === m - 1 ? next.toISOString().slice(0, 10) : new Date(Date.UTC(y + 1, m - 1, d - 1)).toISOString().slice(0, 10);
}
