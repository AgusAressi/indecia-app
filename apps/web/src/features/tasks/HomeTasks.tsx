import { useCallback, useEffect, useRef, useState } from 'react';
import { ListChecks, RefreshCw } from 'lucide-react';
import { errorMessage } from '../../api';
import { Alert, AttentionList, Button, type AttentionItem } from '../../ui';
import { homePendingLabel } from '../home/home';
import { canReviewTasks, pendingCountText, REVIEW_HOUR, REVIEW_NOTICE_TITLE, reviewProblem, reviewProblemText, reviewRunText, showReviewNotice, type ReviewStatus } from './tasks';
import { backupNoticeText, canReadBackupStatus, type BackupStatus } from './backup';
import { countPendingTasks, readBackupStatus, readReviewStatus, runReview } from './tasksApi';
import './tasks.css';

type Props = { permissions: readonly string[]; csrfToken: string; onExpired: (error: unknown) => void; onOpenTasks: () => void };

/** Lectura cancelable para el inicio; `enabled` evita pedir lo que el rol no puede ver (la vendedora no pide el estado). */
function useHomeRead<T>(enabled: boolean, read: (signal: AbortSignal) => Promise<T>, onExpired: Props['onExpired']) {
  const [data, setData] = useState<T | null>(null), [loading, setLoading] = useState(enabled), [error, setError] = useState(''), [refresh, setRefresh] = useState(0);
  const expired = useRef(onExpired); expired.current = onExpired;
  const reader = useRef(read); reader.current = read;
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    setLoading(true); setError('');
    void reader.current(controller.signal).then(value => { if (!controller.signal.aborted) setData(value); }).catch(failure => {
      if (controller.signal.aborted) return;
      expired.current(failure); setError(errorMessage(failure));
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [enabled, refresh]);
  return { data, setData, loading, error, reload: useCallback(() => setRefresh(value => value + 1), []) };
}

/**
 * F2.4 · Inicio: "N tareas pendientes" con acceso a Tareas (los tres roles) y, para administración y superadmin, el aviso
 * de que la revisión diaria de vencimientos no se completó, con "Reintentar" (D-115). El aviso no bloquea: se puede
 * seguir trabajando. Arriba de todo, también para A y S, el aviso del respaldo cifrado si tiene un problema (D-146).
 */
export function HomeTasks({ permissions, csrfToken, onExpired, onOpenTasks }: Props) {
  const reviewer = canReviewTasks(permissions);
  const count = useHomeRead(true, countPendingTasks, onExpired);
  const review = useHomeRead<ReviewStatus>(reviewer, readReviewStatus, onExpired);
  // D-146: estado del respaldo, solo A y S. Sin "Reintentar": el respaldo lo corre la tarea nocturna, no la app.
  const backupReader = canReadBackupStatus(permissions);
  const backup = useHomeRead<BackupStatus>(backupReader, readBackupStatus, onExpired);
  const backupNotice = backupReader ? backupNoticeText(backup.data) : null;
  const [running, setRunning] = useState(false), [result, setResult] = useState<{ tone: 'success' | 'warning' | 'danger'; text: string } | null>(null);
  const status = review.data, problem = status ? reviewProblem(status) : null;

  async function retry() {
    if (running || !status) return;
    setRunning(true); setResult(null);
    try {
      const response = await runReview(csrfToken);
      review.setData({ lastRun: response.lastRun, today: status.today });
      setResult(reviewRunText(response, status.today));
      // Una revisión que terminó bien puede haber sumado la tarea de vencimientos.
      if (response.ran && response.result === 'OK') count.reload();
    } catch (failure) {
      onExpired(failure);
      setResult({ tone: 'danger', text: errorMessage(failure) });
    } finally { setRunning(false); }
  }

  const pending = count.data;
  // P1 (DESIGN.md §5): el contador de tareas va como "Qué pide atención". Mismo contenido y misma carga que antes; los
  // avisos de la revisión diaria (solo administración y superadmin) siguen arriba, sin bloquear.
  const items: AttentionItem[] = pending ? [{ id: 'tasks', icon: ListChecks, tone: 'pending', title: pendingCountText(pending), detail: 'Lista compartida: la que hace una tarea la marca y queda registrado quién y cuándo.', onOpen: onOpenTasks }] : [];
  return <div className="home-tasks">
    {backupNotice && <Alert tone={backupNotice.tone} title={backupNotice.title} blocking={false}><p>{backupNotice.text}</p></Alert>}
    {backupReader && backup.error && !backup.data && <Alert tone="warning" title="No pudimos consultar el estado del respaldo" actions={<Button onClick={backup.reload}><RefreshCw size={16} aria-hidden="true" />Volver a consultar</Button>}><p>{backup.error}</p></Alert>}
    {reviewer && status && showReviewNotice(permissions, status) && problem && <Alert tone="warning" title={REVIEW_NOTICE_TITLE} aria-busy={running}
      actions={<Button variant="primary" disabled={running} onClick={() => void retry()}><RefreshCw size={16} aria-hidden="true" />{running ? 'Reintentando…' : 'Reintentar'}</Button>}>
      <p>{reviewProblemText(problem, status.lastRun)}</p>
    </Alert>}
    {reviewer && review.error && !status && <Alert tone="warning" title="No pudimos consultar la revisión diaria de vencimientos" actions={<Button onClick={review.reload}><RefreshCw size={16} aria-hidden="true" />Volver a consultar</Button>}><p>{review.error}</p></Alert>}
    {result && <Alert tone={result.tone} blocking={false}><p>{result.text}</p></Alert>}
    {count.error && <Alert tone="warning" title="No pudimos contar las tareas pendientes" actions={<Button onClick={count.reload}><RefreshCw size={16} aria-hidden="true" />Reintentar</Button>}><p>{count.error}</p></Alert>}

    <div aria-live="polite" aria-busy={count.loading}>
      <AttentionList eyebrow={`Hoy · revisión de las ${String(REVIEW_HOUR).padStart(2, '0')}:00`} items={items} countLabel={count.error ? 'sin datos' : homePendingLabel(pending) ?? 'consultando…'}
        emptyText={count.error ? 'No pudimos consultar las tareas. Probá de nuevo con "Reintentar".' : pending === null ? 'Consultando tareas…' : `${pendingCountText(0)}. Cuando haya algo para hacer, va a aparecer acá.`}
        onViewAll={onOpenTasks} viewAllLabel="Ver tareas" />
    </div>
  </div>;
}
