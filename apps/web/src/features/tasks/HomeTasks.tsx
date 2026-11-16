import { useCallback, useEffect, useRef, useState } from 'react';
import { ListChecks, RefreshCw } from 'lucide-react';
import { errorMessage } from '../../api';
import { Alert, Button } from '../../ui';
import { canReviewTasks, pendingCountText, REVIEW_NOTICE_TITLE, reviewProblem, reviewProblemText, reviewRunText, showReviewNotice, type ReviewStatus } from './tasks';
import { countPendingTasks, readReviewStatus, runReview } from './tasksApi';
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
 * seguir trabajando.
 */
export function HomeTasks({ permissions, csrfToken, onExpired, onOpenTasks }: Props) {
  const reviewer = canReviewTasks(permissions);
  const count = useHomeRead(true, countPendingTasks, onExpired);
  const review = useHomeRead<ReviewStatus>(reviewer, readReviewStatus, onExpired);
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
  return <section className="home-tasks" aria-labelledby="home-tasks-title">
    {reviewer && status && showReviewNotice(permissions, status) && problem && <Alert tone="warning" title={REVIEW_NOTICE_TITLE} aria-busy={running}
      actions={<Button variant="primary" disabled={running} onClick={() => void retry()}><RefreshCw size={16} aria-hidden="true" />{running ? 'Reintentando…' : 'Reintentar'}</Button>}>
      <p>{reviewProblemText(problem, status.lastRun)}</p>
    </Alert>}
    {reviewer && review.error && !status && <Alert tone="warning" title="No pudimos consultar la revisión diaria de vencimientos" actions={<Button onClick={review.reload}><RefreshCw size={16} aria-hidden="true" />Volver a consultar</Button>}><p>{review.error}</p></Alert>}
    {result && <Alert tone={result.tone} blocking={false}><p>{result.text}</p></Alert>}

    <div className="home-tasks-card">
      <span className="home-tasks-icon" aria-hidden="true"><ListChecks size={20} /></span>
      <div className="home-tasks-text" aria-live="polite" aria-busy={count.loading}>
        <h2 id="home-tasks-title">{pending !== null ? pendingCountText(pending) : 'Tareas'}</h2>
        <p>{count.error ? <span className="home-tasks-error">No pudimos contar las tareas pendientes. {count.error}</span>
          : pending === null ? 'Consultando tareas…'
          : 'Lista compartida: la que hace una tarea la marca y queda registrado quién y cuándo.'}</p>
      </div>
      <div className="home-tasks-actions">
        {count.error && <Button onClick={count.reload}><RefreshCw size={16} aria-hidden="true" />Reintentar</Button>}
        <Button variant="primary" onClick={onOpenTasks}>Ver tareas</Button>
      </div>
    </div>
  </section>;
}
