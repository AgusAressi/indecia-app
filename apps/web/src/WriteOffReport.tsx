import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, Ban, CircleDollarSign, CircleX, PackageMinus, RefreshCw, Undo2 } from 'lucide-react';
import { errorMessage, type Session } from './api';
import { Alert, Badge, Button, KpiCard, Modal, ModuleHeader, TextInput } from './ui';
import { useAuditedChange } from './features/settings/useAuditedChange';
import { businessToday, salesMoney } from './features/sales/salesPresentation';
import { cancelWriteOffChange, checkUnitCost, isMonth, writeOffCostChange, type WriteOff, monthLabel, monthOf, pendingCostText, reasonError, splitReport, type ReportRowView, type WriteOffReport as Report } from './features/stock/stock';
import { readWriteOffReport } from './features/stock/stockApi';
import './features/stock/stock.css';

type Props = { session: Session; onExpired: (error: unknown) => void; onPendingChange?: (pending: boolean) => void };

function useReport(month: string, onExpired: Props['onExpired']) {
  const [data, setData] = useState<Report | null>(null), [loading, setLoading] = useState(true), [error, setError] = useState(''), [refresh, setRefresh] = useState(0);
  const expired = useRef(onExpired); expired.current = onExpired;
  useEffect(() => {
    if (!isMonth(month)) return;
    const controller = new AbortController();
    setLoading(true); setError('');
    void readWriteOffReport(month, controller.signal).then(result => { if (!controller.signal.aborted) setData(result); })
      .catch(failure => { if (!controller.signal.aborted) { expired.current(failure); setError(errorMessage(failure)); setData(null); } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [month, refresh]);
  return { data, loading, error, reload: useCallback(() => setRefresh(value => value + 1), []) };
}

/**
 * F2.6 · Pérdida por mermas (CA-VTO-10), solo A y S: tiene costos (`stock.adjust`; la vendedora recibe 403). Los totales
 * por motivo los calcula la API; las bajas con costo pendiente se listan aparte y no suman; las anuladas se ven tachadas.
 * "Anular" pide motivo y genera un movimiento compensatorio (RNF-05): nada se borra.
 */
export function WriteOffReport({ session, onExpired, onPendingChange }: Props) {
  const thisMonth = monthOf(businessToday());
  const [month, setMonth] = useState(thisMonth);
  const report = useReport(month, onExpired);
  const [cancelling, setCancelling] = useState<ReportRowView | null>(null), [notice, setNotice] = useState('');
  // D-126: completar el costo de una baja con costo pendiente (A y S, con motivo).
  const [costing, setCosting] = useState<ReportRowView | null>(null);
  const [pending, setPending] = useState(false);
  const noticeRef = useRef<HTMLParagraphElement>(null), lastCancel = useRef('');
  useEffect(() => { if (notice) noticeRef.current?.focus(); }, [notice]);
  useEffect(() => { onPendingChange?.(pending); }, [pending, onPendingChange]);
  useEffect(() => () => onPendingChange?.(false), [onPendingChange]);
  const groups = report.data ? splitReport(report.data.writeOffs) : null;

  function closeCost() {
    setCosting(null);
    requestAnimationFrame(() => { if (lastCancel.current) document.getElementById(`cost-${lastCancel.current}`)?.focus(); });
  }
  function closeCancel() {
    setCancelling(null);
    requestAnimationFrame(() => { if (lastCancel.current) document.getElementById(`cancel-${lastCancel.current}`)?.focus(); });
  }

  const table = (rows: ReportRowView[], caption: string) => <div className="table-scroll stock-scroll" tabIndex={0} aria-label={`${caption}, se desplaza horizontalmente`}><table className="stock-table"><caption className="sr-only">{caption}</caption>
    <thead><tr><th scope="col">Fecha</th><th scope="col">Producto</th><th scope="col">Lote</th><th scope="col" className="stock-number">Cantidad</th><th scope="col">Motivo</th><th scope="col" className="stock-number">Costo</th><th scope="col">Autor</th><th scope="col">Acción</th></tr></thead>
    <tbody>{rows.map(row => <tr key={row.id} className={row.cancelled ? 'stock-row-cancelled' : undefined}>
      <td className="stock-number">{row.date}</td>
      <td>{row.product}{row.note && <small>{row.note}</small>}</td>
      <td>{row.lot}</td>
      <td className="stock-number">{row.quantity}</td>
      <td>{row.reason}</td>
      <td className="stock-number">{row.costPending ? <Badge color="orange"><span className="stock-tag"><CircleDollarSign size={12} aria-hidden="true" />Pendiente</span></Badge> : row.cost}</td>
      <td>{row.author}</td>
      <td>{row.cancelled
        ? <span className="stock-cancelled"><Badge color="gray"><span className="stock-tag"><Ban size={12} aria-hidden="true" />Anulada</span></Badge>{row.cancelReason && <small>Motivo: {row.cancelReason}</small>}</span>
        : <span className="stock-actions">{row.costPending && !row.canSetCost && <small>Se completa con el costo de la recepción.</small>}{row.canSetCost && <Button id={`cost-${row.id}`} disabled={pending} aria-label={`Cargar el costo de la baja de ${row.product}, lote ${row.lot}, del ${row.date}`} onClick={() => { lastCancel.current = row.id; setNotice(''); setCosting(row); }}><CircleDollarSign size={16} aria-hidden="true" />Cargar costo</Button>}<Button id={`cancel-${row.id}`} disabled={pending} aria-label={`Anular la baja de ${row.product}, lote ${row.lot}, del ${row.date}`} onClick={() => { lastCancel.current = row.id; setNotice(''); setCancelling(row); }}><Undo2 size={16} aria-hidden="true" />Anular</Button></span>}</td>
    </tr>)}</tbody></table></div>;

  return <div className="stock-page">
    <ModuleHeader title="Pérdida por mermas" description="Las bajas por vencido o roto del mes, con su costo. Lo vendido bajo costo por promociones no es una baja y no está acá."
      actions={<Button disabled={report.loading || pending} onClick={report.reload}><RefreshCw size={16} aria-hidden="true" />Actualizar</Button>} />

    <form className="stock-month" onSubmit={(event: FormEvent) => event.preventDefault()}>
      <TextInput label="Mes" type="month" max={thisMonth} pattern="\d{4}-\d{2}" placeholder="AAAA-MM" value={month} disabled={pending} onChange={event => { setNotice(''); setMonth(event.target.value); }}
        description={isMonth(month) ? undefined : 'Elegí un mes (AAAA-MM).'} />
    </form>

    {notice && <p className="message stock-notice" role="status" tabIndex={-1} ref={noticeRef}>{notice}</p>}

    <section className="stock-card" aria-labelledby="loss-title" aria-busy={report.loading}>
      <h2 id="loss-title">Pérdida de {monthLabel(report.data?.month ?? month)}</h2>
      {!isMonth(month) ? <p className="stock-help">Elegí un mes para ver el informe.</p>
        : report.loading && !report.data ? <p role="status" className="stock-help">Cargando el informe…</p>
        : report.error ? <Alert tone="danger" title="No se pudo cargar el informe" actions={<Button onClick={report.reload}><RefreshCw size={16} aria-hidden="true" />Reintentar</Button>}><p>{report.error}</p></Alert>
        : report.data && groups && <>
          <div className="stock-totals" role="group" aria-label="Totales del mes">
            <KpiCard label="Vencido" value={salesMoney(report.data.totals.EXPIRED)} />
            <KpiCard label="Roto" value={salesMoney(report.data.totals.BROKEN)} />
            <KpiCard label="Total del mes" value={salesMoney(report.data.totals.all)} variant="hero" />
          </div>
          {report.data.pendingCostCount > 0 && <Alert tone="warning" title="Hay bajas sin costo"><p>{pendingCostText(report.data.pendingCostCount)}</p></Alert>}
          {report.data.writeOffs.length === 0 ? <div className="stock-empty"><PackageMinus size={28} aria-hidden="true" /><div><strong>No hay bajas en {monthLabel(report.data.month)}</strong><p>Las bajas se registran desde los lotes de Productos o desde la tarea de vencimientos.</p></div></div> : <>
            <h3 className="stock-form-title">Bajas con costo</h3>
            {groups.withCost.length ? table(groups.withCost, 'Bajas con costo') : <p className="stock-help">No hay bajas con costo este mes.</p>}
            {groups.pending.length > 0 && <>
              <h3 className="stock-form-title">Con costo pendiente (no suman al total)</h3>
              {table(groups.pending, 'Bajas con costo pendiente')}
            </>}
            <p className="stock-help">Las anuladas se ven tachadas y no suman.</p>
          </>}
          {report.data.truncated && <p className="stock-help">El mes tiene más de 2000 bajas: se muestran las primeras 2000.</p>}
        </>}
      {report.data && report.loading && <p className="ui-sr-only" role="status">Actualizando el informe…</p>}
    </section>

    {costing && <CostModal row={costing} csrfToken={session.csrfToken} onExpired={onExpired} onPendingChange={setPending} onClose={closeCost}
      onDone={writeOff => { setCosting(null); setNotice(`Costo cargado: ${costing.quantity} de ${costing.product} (lote ${costing.lot})${typeof writeOff?.totalCost === 'string' ? `, pérdida ${salesMoney(writeOff.totalCost)}` : ''}. Ahora suma al total del mes.`); report.reload(); }} />}
    {cancelling && <CancelModal row={cancelling} csrfToken={session.csrfToken} onExpired={onExpired} onPendingChange={setPending} onClose={closeCancel}
      onDone={() => { setCancelling(null); setNotice(`Baja anulada: ${cancelling.quantity} de ${cancelling.product} (lote ${cancelling.lot}). Quedó registrada con tu nombre y el motivo.`); report.reload(); }} />}
  </div>;
}

/** Anular una baja: motivo obligatorio, confirmación y reintento con la misma clave si la respuesta no llegó. */
function CancelModal({ row, csrfToken, onExpired, onPendingChange, onClose, onDone }: { row: ReportRowView; csrfToken: string; onExpired: Props['onExpired']; onPendingChange: (pending: boolean) => void; onClose: () => void; onDone: () => void }) {
  const change = useAuditedChange(csrfToken, onExpired, onPendingChange);
  const [reason, setReason] = useState(''), [formError, setFormError] = useState('');
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!change.uncertain) {
      const problem = reasonError(reason);
      if (problem) { setFormError(problem); return; }
    }
    setFormError('');
    if (await change.apply(() => cancelWriteOffChange(row.id, reason, crypto.randomUUID()))) onDone();
  }
  return <Modal open width={560} title="Anular baja" preventClose={change.pending} onClose={onClose}>
    <form className="stock-form" onSubmit={event => void submit(event)} noValidate aria-busy={change.busy}>
      <dl className="stock-summary">
        <div><dt>Fecha</dt><dd>{row.date}</dd></div>
        <div><dt>Producto</dt><dd>{row.product}</dd></div>
        <div><dt>Lote</dt><dd>{row.lot}</dd></div>
        <div><dt>Cantidad</dt><dd className="stock-number">{row.quantity}</dd></div>
        <div><dt>Motivo de la baja</dt><dd>{row.reason}</dd></div>
        <div><dt>Registró</dt><dd>{row.author}</dd></div>
      </dl>
      <p className="stock-help">La baja no se borra: queda anulada, con tu nombre y el motivo, y las unidades vuelven al lote (que se reactiva si recupera saldo). Si la recepción del lote está anulada, vuelven sin lote.</p>
      <TextInput label="Motivo de la anulación" required minLength={3} maxLength={255} autoFocus placeholder="Ej.: se cargó en el lote equivocado" description="No anotes datos de clientes." disabled={change.pending} value={reason} onChange={event => { setReason(event.target.value); setFormError(''); }} />
      {formError && <p className="stock-error" role="alert"><CircleX size={16} aria-hidden="true" />{formError}</p>}
      {change.error && (change.uncertain
        ? <Alert tone="danger" title="No sabemos si se anuló"><p>{change.error} Si cerrás sin reintentar, actualizá el informe y fijate si la baja figura anulada antes de volver a anularla.</p></Alert>
        : <p className="stock-error" role="alert"><CircleX size={16} aria-hidden="true" />{change.error}</p>)}
      <div className="stock-actions">
        <Button type="submit" variant="danger" disabled={change.busy}>{change.uncertain ? <RefreshCw size={16} aria-hidden="true" /> : <Undo2 size={16} aria-hidden="true" />}{change.busy ? 'Anulando…' : change.uncertain ? 'Reintentar la misma anulación' : 'Anular baja'}</Button>
        <Button disabled={change.busy} onClick={onClose}>{change.uncertain ? 'Cerrar sin reintentar' : 'Cancelar'}</Button>
      </div>
    </form>
  </Modal>;
}

/**
 * D-126: "Cargar costo" de una baja con costo pendiente. Costo unitario y motivo obligatorio, confirmación y reintento con
 * la misma clave si la respuesta no llegó. El total de la baja lo calcula el servidor.
 */
function CostModal({ row, csrfToken, onExpired, onPendingChange, onClose, onDone }: { row: ReportRowView; csrfToken: string; onExpired: Props['onExpired']; onPendingChange: (pending: boolean) => void; onClose: () => void; onDone: (writeOff: WriteOff | null) => void }) {
  const change = useAuditedChange(csrfToken, onExpired, onPendingChange);
  const [cost, setCost] = useState(''), [reason, setReason] = useState(''), [formError, setFormError] = useState('');
  const [checked, setChecked] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (checked !== null) headingRef.current?.focus(); }, [checked]);
  function review(event: FormEvent) {
    event.preventDefault();
    const check = checkUnitCost(cost);
    if (check.error !== null) { setFormError(check.error); return; }
    const problem = reasonError(reason);
    if (problem) { setFormError(problem); return; }
    setFormError(''); setChecked(check.value);
  }
  async function confirm() {
    if (checked === null) return;
    const done: { value: WriteOff | null } = { value: null };
    if (await change.apply(() => writeOffCostChange(row.id, checked, reason, crypto.randomUUID()), result => { done.value = (result as { writeOff?: WriteOff }).writeOff ?? null; })) onDone(done.value);
  }
  return <Modal open width={560} title="Cargar costo de la baja" preventClose={change.pending} onClose={onClose}>
    <dl className="stock-summary">
      <div><dt>Fecha</dt><dd>{row.date}</dd></div>
      <div><dt>Producto</dt><dd>{row.product}</dd></div>
      <div><dt>Lote</dt><dd>{row.lot}</dd></div>
      <div><dt>Cantidad</dt><dd className="stock-number">{row.quantity}</dd></div>
      <div><dt>Motivo de la baja</dt><dd>{row.reason}</dd></div>
    </dl>
    {checked === null ? <form className="stock-form" onSubmit={review} noValidate>
      <p className="stock-help">La baja quedó sin costo porque el sistema no tenía uno para ese lote. Cargá el costo por unidad (o por kg); el total lo calcula el sistema. Si el lote es de una recepción, el costo que cargues acá queda aunque después se cargue el de la factura.</p>
      <TextInput label="Costo unitario ($)" inputMode="decimal" autoComplete="off" autoFocus maxLength={20} placeholder="Ej.: 1000,50" description="De 0 en adelante, hasta seis decimales, sin separador de miles." value={cost} onChange={event => { setCost(event.target.value); setFormError(''); }} />
      <TextInput label="Motivo" required minLength={3} maxLength={255} placeholder="Ej.: costo de la factura del proveedor" description="No anotes datos de clientes." value={reason} onChange={event => { setReason(event.target.value); setFormError(''); }} />
      {formError && <p className="stock-error" role="alert"><CircleX size={16} aria-hidden="true" />{formError}</p>}
      <div className="stock-actions">
        <Button type="submit" variant="primary">Continuar</Button>
        <Button onClick={onClose}>Cancelar</Button>
      </div>
    </form> : <div className="stock-form" aria-busy={change.busy}>
      <h3 className="stock-form-title" tabIndex={-1} ref={headingRef}>¿Confirmás el costo?</h3>
      <dl className="stock-summary stock-summary-strong">
        <div><dt>Costo unitario</dt><dd className="stock-number">{salesMoney(checked)}</dd></div>
        <div><dt>Motivo</dt><dd>{reason.trim()}</dd></div>
      </dl>
      <p className="stock-help">Queda registrado con tu nombre y el motivo, y la baja pasa a sumar al total del mes.</p>
      {change.error && (change.uncertain
        ? <Alert tone="danger" title="No sabemos si se cargó el costo"><p>{change.error} Si cerrás sin reintentar, actualizá el informe y fijate si la baja ya tiene costo antes de volver a cargarlo.</p></Alert>
        : <p className="stock-error" role="alert"><CircleX size={16} aria-hidden="true" />{change.error}</p>)}
      <div className="stock-actions">
        <Button variant="primary" disabled={change.busy} onClick={() => void confirm()}>{change.uncertain ? <RefreshCw size={16} aria-hidden="true" /> : <CircleDollarSign size={16} aria-hidden="true" />}{change.busy ? 'Guardando…' : change.uncertain ? 'Reintentar el mismo costo' : 'Confirmar costo'}</Button>
        {change.uncertain
          ? <Button disabled={change.busy} onClick={onClose}>Cerrar sin reintentar</Button>
          : <Button disabled={change.busy} onClick={() => { change.clear(); setChecked(null); }}><ArrowLeft size={16} aria-hidden="true" />Volver a editar</Button>}
      </div>
    </div>}
  </Modal>;
}
