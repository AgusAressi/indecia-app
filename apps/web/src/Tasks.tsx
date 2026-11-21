import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Ban, Bot, CalendarDays, Check, CircleCheck, CircleHelp, CircleX, Clock, ListChecks, PackageMinus, PackageX, Plus, RefreshCw, UserRound, type LucideIcon } from 'lucide-react';
import { ApiError, errorMessage, type Session } from './api';
import { Alert, Badge, Button, ModuleHeader, TextInput, type TagColor } from './ui';
import { useAuditedChange } from './features/settings/useAuditedChange';
import { sendChange, type AuditedChange } from './features/settings/discountSettingsApi';
import { listTasks } from './features/tasks/tasksApi';
import { doneText, lotUnit, lastPage, newTaskChange, taskDateText, taskDoneChange, taskLotRow, taskOriginText, TASKS_PAGE_SIZE, titleError, type Task, type TaskPage, type TaskStatus, taskDateMax } from './features/tasks/tasks';
import { businessToday } from './features/sales/salesPresentation';
import type { LotDateStatus } from './features/lots/lots';
import './features/tasks/tasks.css';
import { WriteOffModal, type WriteOffLot } from './features/stock/WriteOffForm';
import { canSeeWriteOffCost, canWriteOff, positive } from './features/stock/stock';

type Props = { session: Session; onExpired: (error: unknown) => void };

/** Lectura cancelable de una página de tareas; `reload` sirve para "Actualizar", el reintento y después de cada cambio. */
function useTaskPage(status: TaskStatus, page: number, onExpired: Props['onExpired']) {
  const [data, setData] = useState<TaskPage | null>(null), [loading, setLoading] = useState(true), [error, setError] = useState(''), [refresh, setRefresh] = useState(0);
  const expired = useRef(onExpired); expired.current = onExpired;
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError('');
    void listTasks(status, page, TASKS_PAGE_SIZE, controller.signal).then(result => {
      if (!controller.signal.aborted) setData(result);
    }).catch(failure => {
      if (controller.signal.aborted) return;
      expired.current(failure); setError(errorMessage(failure)); setData(null);
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [status, page, refresh]);
  return { data, loading, error, reload: useCallback(() => setRefresh(value => value + 1), []) };
}

// Ícono y texto siempre juntos: el estado no se comunica solo con color (DESIGN.md §7). Mismos colores que los lotes de Productos.
const DATE_TAGS: Record<LotDateStatus, { color: TagColor; icon: LucideIcon }> = {
  VALID: { color: 'green', icon: CircleCheck }, NEAR: { color: 'yellow', icon: Clock }, EXPIRED: { color: 'red', icon: CircleX }, UNKNOWN: { color: 'gray', icon: CircleHelp }, NOT_APPLICABLE: { color: 'gray', icon: Ban },
};
function Tag({ color, icon: Icon, children }: { color: TagColor; icon: LucideIcon; children: string }) {
  return <Badge color={color}><span className="tasks-tag"><Icon size={13} aria-hidden="true" />{children}</span></Badge>;
}

/** Marcar como hecha con la confirmación ya aceptada: un 409 de "ya estaba hecha" no es un error para quien recorre el local. */
type DoneResult = { alreadyDone: boolean };
const markId = (id: string) => `task-mark-${id}`;
// Un mismo lote puede estar en dos tareas: el id del botón lleva la tarea y el lote.
const writeOffId = (taskId: string, lotId: string) => `task-writeoff-${taskId}-${lotId}`;

/** F2.4: lista compartida de tareas (RF-TAR-01). Los tres roles ven, agregan y marcan; una tarea hecha no se reabre (D-114). */
export function Tasks({ session, onExpired }: Props) {
  const [status, setStatus] = useState<TaskStatus>('PENDING'), [page, setPage] = useState(1);
  const list = useTaskPage(status, page, onExpired);
  // Dos cambios con su propia clave: un reintento reenvía exactamente el mismo cuerpo. No se traba la navegación
  // (`onPendingChange`): repetir "marcar hecha" con otra clave a lo sumo da TASK_ALREADY_DONE.
  const create = useAuditedChange(session.csrfToken, onExpired);
  const done = useAuditedChange(session.csrfToken, onExpired);
  const locked = create.pending || done.pending;
  const [title, setTitle] = useState(''), [taskDate, setTaskDate] = useState(() => businessToday());
  const [confirming, setConfirming] = useState<string | null>(null), [target, setTarget] = useState<{ id: string; title: string } | null>(null);
  const [notice, setNotice] = useState('');
  // F2.6: "Dar de baja" cada lote activo con saldo de una tarea de vencimientos (`stock.writeoff`, los tres roles; RF-VTO-10).
  const writeOffAllowed = canWriteOff(session.permissions), showCost = canSeeWriteOffCost(session.permissions);
  // D-130b: `expired` decide si el formulario abre con todo el saldo (lote vencido) o vacío.
  const [writing, setWriting] = useState<(WriteOffLot & { expired: boolean }) | null>(null);
  const writeOffFocus = useRef('');
  const noticeRef = useRef<HTMLParagraphElement>(null);
  const today = businessToday();
  const tasks = list.data?.tasks ?? [];
  const total = list.data?.total ?? 0, pages = lastPage(total, TASKS_PAGE_SIZE);

  // Si se marcó la última tarea de la última página, se vuelve a la página que existe.
  useEffect(() => { if (list.data && list.data.tasks.length === 0 && page > 1) setPage(lastPage(list.data.total, TASKS_PAGE_SIZE)); }, [list.data, page]);
  useEffect(() => { if (notice) noticeRef.current?.focus(); }, [notice]);

  function changeStatus(next: TaskStatus) {
    if (locked || next === status) return;
    setStatus(next); setPage(1); setConfirming(null); setNotice(''); done.clear();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (locked && !create.uncertain) return;
    if (!create.uncertain) {
      const problem = titleError(title);
      if (problem) { create.setError(problem); return; }
    }
    const written = title.trim();
    if (await create.apply(() => newTaskChange(written, taskDate, crypto.randomUUID()))) {
      setTitle(''); setTaskDate(businessToday()); setNotice(`Tarea agregada: «${written}».`);
      if (status === 'PENDING') list.reload();
    }
  }

  function ask(task: Task) {
    if (locked) return;
    done.clear(); setNotice(''); setTarget(null); setConfirming(task.id);
  }
  function cancel(id: string) {
    setConfirming(null);
    // Al cancelar, el foco vuelve al botón "Marcar como hecha" de esa tarea.
    requestAnimationFrame(() => document.getElementById(markId(id))?.focus());
  }
  async function markDone(id: string, taskTitle: string) {
    setTarget({ id, title: taskTitle }); setConfirming(null);
    // `done.uncertain` se lee del render anterior: la falla de este intento se guarda acá para decidir si recargar.
    let failed: unknown;
    const send = async (change: AuditedChange): Promise<DoneResult> => {
      try { await sendChange(change, session.csrfToken); return { alreadyDone: false }; }
      catch (failure) { if (failure instanceof ApiError && failure.code === 'TASK_ALREADY_DONE') return { alreadyDone: true }; failed = failure; throw failure; }
    };
    let result: DoneResult = { alreadyDone: false };
    const ok = await done.apply(() => taskDoneChange(id, crypto.randomUUID()), value => { result = value as DoneResult; }, send);
    if (ok) {
      setTarget(null);
      setNotice(result.alreadyDone ? `«${taskTitle}» ya la había marcado otra persona. Actualizamos la lista.` : `Listo: «${taskTitle}» quedó como hecha por vos.`);
      list.reload();
    } else if (failed instanceof ApiError && failed.status >= 400 && failed.status < 500 && failed.status !== 401) {
      // TASK_NOT_FOUND u otro error definitivo: la lista puede haber cambiado. Sin respuesta (0/5xx) queda el reintento.
      list.reload();
    }
  }

  return <div className="tasks">
    <ModuleHeader title="Tareas" description="Lista compartida: cualquiera puede hacer una tarea y queda registrado quién y cuándo. Las de vencimientos las arma el sistema en la revisión de las 6:00." actions={<Button disabled={list.loading || locked} onClick={list.reload}><RefreshCw size={16} aria-hidden="true" />Actualizar</Button>} />

    <div className="tasks-filter" role="group" aria-label="Qué tareas ver">
      <Button aria-pressed={status === 'PENDING'} disabled={locked} onClick={() => changeStatus('PENDING')}>Pendientes</Button>
      <Button aria-pressed={status === 'DONE'} disabled={locked} onClick={() => changeStatus('DONE')}>Hechas</Button>
    </div>

    {notice && <p className="message tasks-notice" role="status" tabIndex={-1} ref={noticeRef}>{notice}</p>}
    {/* Si la tarea del error ya no está en la página (otra persona la marcó o se movió), el mensaje no se pierde. */}
    {target && done.error && !list.loading && !tasks.some(task => task.id === target.id) && <p className="tasks-error" role="alert"><CircleX size={16} aria-hidden="true" />«{target.title}»: {done.error}</p>}

    {status === 'PENDING' && <form className="tasks-new" aria-labelledby="tasks-new-title" onSubmit={event => void submit(event)} aria-busy={create.busy} noValidate>
      <h2 id="tasks-new-title">Nueva tarea</h2>
      <fieldset disabled={create.pending}>
        <div className="tasks-new-fields">
          <div className="tasks-new-title"><TextInput label="Qué hay que hacer" placeholder="Ej.: reponer la góndola de granolas" description="La lista la ven todos: no anotes datos de salud ni preferencias de clientes." maxLength={160} value={title} aria-invalid={!!create.error && !create.uncertain} aria-describedby={create.error ? 'tasks-new-error' : undefined} onChange={event => { setTitle(event.target.value); if (create.error) create.clear(); }} /></div>
          <div className="tasks-new-date"><TextInput label="Fecha" type="date" required min={today} max={taskDateMax(today)} description="Desde hoy hasta un año adelante." value={taskDate} onChange={event => setTaskDate(event.target.value)} /></div>
        </div>
      </fieldset>
      {create.error && <p className="tasks-error" id="tasks-new-error" role="alert"><CircleX size={16} aria-hidden="true" />{create.error}</p>}
      <div className="tasks-new-actions">
        <Button type="submit" variant="primary" disabled={create.busy || done.pending}><Plus size={16} aria-hidden="true" />{create.busy ? 'Agregando…' : create.uncertain ? 'Reintentar la misma tarea' : 'Agregar tarea'}</Button>
      </div>
    </form>}

    <section className="tasks-list-section" aria-labelledby="tasks-list-title" aria-busy={list.loading}>
      <h2 id="tasks-list-title" className="ui-sr-only">{status === 'PENDING' ? 'Tareas pendientes' : 'Tareas hechas'}</h2>
      {list.loading && !list.data ? <><p className="ui-sr-only" role="status">Cargando tareas…</p><ul className="tasks-list" aria-hidden="true">{[0, 1, 2].map(index => <li key={index} className="tasks-card"><span className="ui-skeleton" /><span className="ui-skeleton tasks-skeleton-short" /></li>)}</ul></>
        : list.error ? <Alert tone="danger" title="No se pudieron cargar las tareas" actions={<Button onClick={list.reload}><RefreshCw size={16} aria-hidden="true" />Reintentar</Button>}><p>{list.error}</p></Alert>
        : tasks.length === 0 ? <div className="tasks-empty"><ListChecks size={28} aria-hidden="true" /><div><strong>{status === 'PENDING' ? 'No hay tareas pendientes' : 'Todavía no hay tareas hechas'}</strong><p>{status === 'PENDING' ? 'Las de vencimientos aparecen después de la revisión de las 6:00. Podés agregar una arriba.' : 'Cuando alguien marque una tarea como hecha, aparece acá con quién y cuándo.'}</p></div></div>
        : <ul className="tasks-list">{tasks.map(task => {
          const rows = task.lots.map(taskLotRow);
          const expired = rows.filter(row => row.dateStatus === 'EXPIRED').length;
          const isTarget = target?.id === task.id;
          return <li key={task.id} className={task.status === 'DONE' ? 'tasks-card tasks-card-done' : 'tasks-card'}>
            <div className="tasks-card-head">
              <h3>{task.title}</h3>
              <div className="tasks-meta">
                <span className="tasks-meta-item"><CalendarDays size={14} aria-hidden="true" />{taskDateText(task.taskDate, today)}</span>
                {task.kind === 'AUTOMATIC' || task.createdBySystem ? <Tag color="purple" icon={Bot}>{taskOriginText(task)}</Tag> : <span className="tasks-meta-item">{taskOriginText(task)}</span>}
                {task.assignedTo && <Tag color="blue" icon={UserRound}>{`Asignada a ${task.assignedTo}`}</Tag>}
              </div>
            </div>

            {rows.length > 0 && <details className="tasks-lots">
              <summary><span>Ver {rows.length === 1 ? '1 lote' : `${rows.length} lotes`}</span>{expired > 0 && <Tag color="red" icon={CircleX}>{expired === 1 ? '1 vencido' : `${expired} vencidos`}</Tag>}</summary>
              {/* Se recorre task.lots y la fila se arma adentro: el lote, su saldo y su unidad van siempre juntos a "Dar de baja". */}
              <ul>{task.lots.map(lot => { const row = taskLotRow(lot); return <li key={row.id} className="tasks-lot">
                <span className="tasks-lot-product">{row.product}</span>
                <dl>
                  <div><dt>Lote</dt><dd className={row.lotKind === 'none' ? 'tasks-muted' : 'tasks-code'}>{row.lot}</dd></div>
                  <div><dt>Vence</dt><dd>{row.expires}</dd></div>
                  <div><dt>Saldo</dt><dd className="tasks-number">{row.balance}</dd></div>
                </dl>
                <span className="tasks-lot-tags"><Tag {...DATE_TAGS[row.dateStatus]}>{row.dateLabel}</Tag>{row.stateLabel && <Tag color="gray" icon={row.stateLabel === 'Agotado' ? PackageX : Ban}>{row.stateLabel}</Tag>}</span>
                {writeOffAllowed && lot.state === 'ACTIVE' && positive(lot.balance) && <div className="tasks-actions"><Button variant="danger" id={writeOffId(task.id, row.id)} disabled={locked} aria-label={`Dar de baja el lote ${row.lot} de ${lot.productName}`} onClick={() => { setNotice(''); writeOffFocus.current = writeOffId(task.id, row.id); setWriting({ id: lot.lotId, code: row.lot, productName: lot.productName, balance: lot.balance, unit: lotUnit(lot.unit), expires: row.expires, expired: row.dateStatus === 'EXPIRED' }); }}><PackageMinus size={16} aria-hidden="true" />Dar de baja</Button></div>}
              </li>; })}</ul>
            </details>}

            {task.status === 'DONE' ? <p className="tasks-done"><CircleCheck size={16} aria-hidden="true" />{doneText(task)}</p>
              : confirming === task.id ? <div className="tasks-confirm" role="group" aria-label={`Confirmar que «${task.title}» está hecha`}>
                <p>¿La marcás como hecha? Queda registrado que la hiciste vos y no se puede volver atrás.</p>
                <div className="tasks-actions"><Button variant="primary" autoFocus onClick={() => void markDone(task.id, task.title)}><Check size={16} aria-hidden="true" />Sí, está hecha</Button><Button onClick={() => cancel(task.id)}>Cancelar</Button></div>
              </div>
              : <div className="tasks-actions">
                <Button id={markId(task.id)} disabled={locked} onClick={() => ask(task)}><Check size={16} aria-hidden="true" />{done.busy && isTarget ? 'Guardando…' : 'Marcar como hecha'}</Button>
              </div>}

            {isTarget && done.error && (done.uncertain
              ? <Alert tone="danger" title="No sabemos si se marcó" actions={<Button variant="primary" disabled={done.busy} onClick={() => void markDone(task.id, task.title)}><RefreshCw size={16} aria-hidden="true" />{done.busy ? 'Reintentando…' : 'Reintentar'}</Button>}><p>{done.error}</p></Alert>
              : <p className="tasks-error" role="alert"><CircleX size={16} aria-hidden="true" />{done.error}</p>)}
          </li>;
        })}</ul>}
      {list.data && list.loading && <p className="ui-sr-only" role="status">Actualizando tareas…</p>}
    </section>

    {writing && <WriteOffModal lot={writing} showCost={showCost} csrfToken={session.csrfToken} onExpired={onExpired} defaultReason={writing.expired ? 'EXPIRED' : undefined} initialQuantity={writing.expired ? writing.balance : ''}
      onClose={() => { setWriting(null); requestAnimationFrame(() => document.getElementById(writeOffFocus.current)?.focus()); }}
      onDone={message => { setWriting(null); setNotice(message); list.reload(); }} />}

    {total > TASKS_PAGE_SIZE && <nav className="tasks-pagination" aria-label="Páginas de tareas">
      <Button disabled={locked || list.loading || page <= 1} onClick={() => setPage(value => Math.max(1, value - 1))}>Anterior</Button>
      <span aria-live="polite">Página {Math.min(page, pages)} de {pages} · {total} tareas</span>
      <Button disabled={locked || list.loading || page >= pages} onClick={() => setPage(value => Math.min(pages, value + 1))}>Siguiente</Button>
    </nav>}
  </div>;
}
