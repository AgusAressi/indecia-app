import { request } from '../../api';
import type { ReviewRunResponse, ReviewStatus, TaskPage, TaskStatus } from './tasks';
import type { BackupStatus } from './backup';

/** F2.4: lista compartida (`tasks.use`, los tres roles). Pendientes por fecha ascendente; hechas, las más nuevas primero. */
export function listTasks(status: TaskStatus, page: number, pageSize: number, signal?: AbortSignal): Promise<TaskPage> {
  const query = new URLSearchParams({ status, page: String(page), pageSize: String(pageSize) });
  return request<TaskPage>(`/tasks?${query.toString()}`, { signal });
}
/** Solo la cantidad de pendientes, para el inicio. */
export async function countPendingTasks(signal?: AbortSignal): Promise<number> {
  return (await listTasks('PENDING', 1, 1, signal)).total;
}
/** Estado de la revisión diaria (`tasks.review`, solo administración y superadmin; la vendedora recibe 403). */
export function readReviewStatus(signal?: AbortSignal): Promise<ReviewStatus> {
  return request<ReviewStatus>('/tasks/daily-review/status', { signal });
}
/** "Reintentar": la API corre la de hoy si no está OK o quedó trabada. Es idempotente del lado del servidor. */
export function runReview(csrfToken: string): Promise<ReviewRunResponse> {
  return request<ReviewRunResponse>('/tasks/daily-review/run', { method: 'POST', csrfToken });
}
/** D-146: estado del respaldo cifrado (`tasks.review`, solo administración y superadmin; la vendedora recibe 403). */
export function readBackupStatus(signal?: AbortSignal): Promise<BackupStatus> {
  return request<BackupStatus>('/system/backup/status', { signal });
}
