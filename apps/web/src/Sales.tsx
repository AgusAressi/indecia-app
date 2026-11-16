import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, CalendarDays, CircleX, Clock, Eye, Hash, Info, Plus, RefreshCw, Search, TriangleAlert, UserRound, XCircle, type LucideIcon } from 'lucide-react';
import type { Session } from './api';
import { Sales as SaleEditor } from './Commerce';
import { Badge, Button, Modal, ModuleHeader, RecordTable, type ColumnDef } from './ui';
import type { CancelSaleResult, SaleRow, SalesFilters, SalesSource } from './features/sales/salesApi';
import { businessToday, currentSalesWeek, exactSaleNumber, exactSalesSearch, ignoredFiltersText, initialSalesFilters, salesDateRequired, salesPointOfSale, salesDate, salesPeriodOptional, salesMoney, displayTotals, showRounding } from './features/sales/salesPresentation';
import { useSaleCancellation, useSales } from './features/sales/useSales';
import { cancellationResultText, cancellationSummary } from './features/sales/saleRules';
import './sales.css';
import { SaleTicketScreen } from './features/sales/SaleTicket';
import { OtherUserPendingNotice, PendingRecoveryNotice, usePendingRecovery } from './features/pending/PendingRecovery';
import { classifyPending, clearPending, readPending, resumesOnMount } from './pendingOperation';
import { LOT_WARNING_LABEL, saleLotLines, type LotWarning, type SaleLineLot } from './features/lots/lots';
import './features/lots/lots.css';

type Props = { session: Session; onExpired: (error: unknown) => void; onPendingChange?: (pending: boolean) => void };

/** Mantiene la entrada de consulta y la carga separadas sin desmontar una operación pendiente. */
export function Sales({ session, onExpired, onPendingChange }: Props) {
  // Si quedó una venta sin respuesta del usuario actual (por ejemplo, antes de volver a ingresar), se abre directo la nueva
  // venta con su aviso. Si era de otro usuario, se queda en el listado con la advertencia y el registro se borra.
  const [initialSale] = useState(() => classifyPending(readPending('sale'), session.user.id));
  const [creating, setCreating] = useState(() => resumesOnMount(initialSale)), [pending, setPending] = useState(false);
  const [otherUserSale, setOtherUserSale] = useState(() => initialSale?.kind === 'otherUser');
  useEffect(() => { if (initialSale?.kind === 'otherUser') clearPending('sale'); }, [initialSale]);
  const [ticketId, setTicketId] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const reportPending = useCallback((value: boolean) => { setPending(value); onPendingChange?.(value); }, [onPendingChange]);
  return <><div hidden={creating || ticketId !== null} inert={creating || ticketId !== null}>{otherUserSale && <OtherUserPendingNotice place="Ventas" onClose={() => setOtherUserSale(false)} />}<SalesList session={session} onExpired={onExpired} onPendingChange={reportPending} refreshKey={refreshKey} onCreate={() => { if (!pending) setCreating(true); }} onViewTicket={setTicketId} /></div>{ticketId && <SaleTicketScreen saleId={ticketId} csrfToken={session.csrfToken} onExpired={onExpired} onBack={() => setTicketId(null)} onNewSale={() => { setTicketId(null); setCreating(true); }} />}{creating && <div className="sales-workspace">
    <Button className="sales-back" disabled={pending} onClick={() => { if (!pending) { setCreating(false); setRefreshKey(value => value + 1); } }}><ArrowLeft size={16} aria-hidden="true" />Volver a ventas</Button>
    <SaleEditor session={session} onExpired={onExpired} onPendingChange={reportPending} />
  </div>}</>;
}

function SalesList({ session, onExpired, onPendingChange, onCreate, refreshKey, onViewTicket }: Props & { onCreate: () => void; refreshKey: number; onViewTicket: (id:string) => void }) {
  const seller = session.user.role === 'SELLER';
  const [draft, setDraft] = useState(() => initialSalesFilters(seller));
  const [filters, setFilters] = useState(draft), [page, setPage] = useState(1);
  const [selected, setSelected] = useState<SaleRow | null>(null), [target, setTarget] = useState<SaleRow | null>(null);
  const [reason, setReason] = useState(''), [notice, setNotice] = useState('');
  const sales = useSales({ ...filters, page, pageSize: 25 }, onExpired, refreshKey);
  const cancellation = useSaleCancellation(session.csrfToken, onExpired, onPendingChange, session.user.id);
  // La anulación lleva motivo: nunca se guarda su cuerpo, así que lo recuperado es un aviso para revisar (o de otro usuario).
  const recovery = usePendingRecovery<CancelSaleResult>('cancel', session, onExpired, result => { setNotice(cancellationResultText(result.reversedPayments ?? [], salesMoney)); sales.reload(); });
  const mayCancel = session.permissions.includes('sales.correct');
  const pages = sales.data ? Math.max(1, Math.ceil(sales.data.total / 25)) : null;
  const periodOptional = salesPeriodOptional(draft, seller);
  // D-52: en la búsqueda exacta, cliente, vendedor y estado no se aplican: se ven desactivados y conservan lo cargado.
  const exactSearch = exactSalesSearch(draft, seller);
  const ignoredNotice = ignoredFiltersText(sales.data?.ignoredFilters);

  function search(event: FormEvent) { event.preventDefault(); if (cancellation.pending) return; setFilters({ ...draft }); setPage(1); setSelected(null); setNotice(''); }
  function changeSource(source: SalesSource) {
    if (cancellation.pending || (seller && source === 'archive')) return;
    const next = { ...draft, source }; setDraft(next); setFilters(next); setPage(1); setSelected(null); setNotice('');
  }
  function preset(kind: 'today' | 'week' | 'month') {
    const next = { ...draft, ...(kind === 'today' ? { from: businessToday(), to: businessToday() } : kind === 'week' ? currentSalesWeek() : { from: initialSalesFilters(false).from, to: initialSalesFilters(false).to }) };
    setDraft(next);
  }
  function openCancellation(row: SaleRow) {
    if (!mayCancel || row.readOnly || row.source !== 'system' || row.cancelled || cancellation.pending) return;
    cancellation.clear(); setSelected(null); setReason(''); setNotice(''); setTarget(row);
  }
  async function confirmCancellation(event: FormEvent) {
    event.preventDefault();
    const result = target && mayCancel ? await cancellation.apply(target, reason) : null;
    if (result) {
      // F1.5: lo revertido y el efectivo que devuelve la caja salen de la respuesta del servidor, no de un cálculo local.
      setTarget(null); setReason(''); setNotice(cancellationResultText(result.reversedPayments ?? [], salesMoney)); sales.reload();
    }
  }
  const columns: ColumnDef<SaleRow>[] = [
    { key: 'number', header: 'Comprobante', icon: Hash, cell: row => <span className="sales-number">{row.number}</span> },
    { key: 'date', header: 'Fecha', icon: CalendarDays, cell: row => <span className="sales-nowrap">{salesDate(row.businessDate)}</span> },
    { key: 'customer', header: 'Cliente', icon: UserRound, cell: row => <span className="sales-person" title={row.customerName}>{row.customerName}</span> },
    { key: 'seller', header: 'Vendedor', cell: row => <span className="sales-person" title={row.sellerName}>{row.sellerName}</span> },
    ...(filters.source === 'archive' ? [{ key: 'condition', header: 'Condición', cell: (row: SaleRow) => row.paymentCondition ?? 'Sin dato' }] : []),
    { key: 'state', header: 'Estado', cell: row => <Badge color={row.cancelled ? 'red' : 'green'}>{row.cancelled ? 'Anulada' : 'Finalizada'}</Badge> },
    { key: 'total', header: 'Total', cell: row => <span className="sales-amount">{salesMoney(row.total)}</span> },
    { key: 'pending', header: filters.source === 'archive' ? 'Pendiente informado' : 'Pendiente', cell: row => <span className="sales-amount">{salesMoney(row.pending)}</span> },
  ];
  const summary = sales.data?.summary;
  return <div className="sales-list">
    <ModuleHeader title="Ventas" description={seller ? 'Consultá tus ventas del día y prepará una nueva operación.' : 'Consultá comprobantes, revisá el período y registrá nuevas ventas.'} actions={<>
      <Button disabled={sales.loading || cancellation.pending} onClick={sales.reload}><RefreshCw size={16} aria-hidden="true" />Actualizar</Button>
      <Button variant="primary" disabled={cancellation.pending} onClick={onCreate}><Plus size={16} aria-hidden="true" />Nueva venta</Button>
    </>} />
    <PendingRecoveryNotice recovery={recovery} />
    {!seller && <div className="sales-sources" role="group" aria-label="Origen de ventas">
      <Button aria-pressed={filters.source === 'system'} disabled={cancellation.pending} onClick={() => changeSource('system')}>Ventas del sistema</Button>
      <Button aria-pressed={filters.source === 'archive'} disabled={cancellation.pending} onClick={() => changeSource('archive')}>Histórico Loguisoft</Button>
    </div>}
    <form className="sales-filters" onSubmit={search} aria-label="Filtros de ventas">
      <fieldset disabled={cancellation.pending}>
        <div className="sales-filter-grid">
          <div><label htmlFor="sales-from">Desde</label><input id="sales-from" type="date" required={salesDateRequired(draft, seller, 'from')} min="1000-01-01" max={draft.to || undefined} value={draft.from} disabled={seller} onChange={e => setDraft({ ...draft, from: e.target.value })} /></div>
          <div><label htmlFor="sales-to">Hasta</label><input id="sales-to" type="date" required={salesDateRequired(draft, seller, 'to')} min={draft.from || '1000-01-01'} value={draft.to} disabled={seller} onChange={e => setDraft({ ...draft, to: e.target.value })} /></div>
          <div><label htmlFor="sales-state">Estado</label><select id="sales-state" value={draft.state} disabled={exactSearch} title={exactSearch ? 'No se aplica en la búsqueda por número completo' : undefined} aria-describedby={exactSearch ? 'sales-number-hint' : undefined} onChange={e => setDraft({ ...draft, state: e.target.value as SalesFilters['state'] })}><option value="all">Todos</option><option value="active">Finalizadas</option><option value="cancelled">Anuladas</option></select></div>
          <div><label htmlFor="sales-number">Comprobante</label><input id="sales-number" placeholder="Número o parte del número" aria-describedby={!seller ? 'sales-number-hint' : undefined} maxLength={60} value={draft.number} onChange={e => setDraft({ ...draft, number: e.target.value })} /></div>
          <div className="sales-filter-customer"><label htmlFor="sales-customer">Cliente</label><input id="sales-customer" placeholder="Nombre del cliente" maxLength={191} value={draft.customer} disabled={exactSearch} title={exactSearch ? 'No se aplica en la búsqueda por número completo' : undefined} aria-describedby={exactSearch ? 'sales-number-hint' : undefined} onChange={e => setDraft({ ...draft, customer: e.target.value })} /></div>
          {!seller && <div className="sales-filter-seller"><label htmlFor="sales-seller">Vendedor</label><input id="sales-seller" placeholder="Nombre del vendedor" maxLength={191} value={draft.seller} disabled={exactSearch} title={exactSearch ? 'No se aplica en la búsqueda por número completo' : undefined} aria-describedby={exactSearch ? 'sales-number-hint' : undefined} onChange={e => setDraft({ ...draft, seller: e.target.value })} /></div>}
        </div>
        {periodOptional && !draft.from !== !draft.to && <p className="sales-hint" role="status">Completá {draft.from ? 'Hasta' : 'Desde'}, o dejá las dos fechas vacías para buscar el comprobante en cualquier fecha.</p>}
        {!seller && <p id="sales-number-hint" className="sales-hint">Para buscar un comprobante de cualquier fecha, escribí el número completo (por ejemplo 1234 o {salesPointOfSale(draft.source)}-00001234) y dejá vacíos Desde y Hasta. Parte de un número se busca dentro del período.</p>}
        <div className="sales-filter-actions"><div className="sales-presets">
          {periodOptional && <Button size="sm" variant="tertiary" onClick={() => setDraft({ ...draft, from: '', to: '' })}>Cualquier fecha</Button>}
          {!seller && <><Button size="sm" variant="tertiary" onClick={() => preset('today')}>Hoy</Button><Button size="sm" variant="tertiary" onClick={() => preset('week')}>Esta semana</Button><Button size="sm" variant="tertiary" onClick={() => preset('month')}>Este mes</Button></>}
          <Button size="sm" variant="tertiary" onClick={() => { const next = { ...initialSalesFilters(seller), source: filters.source }; setDraft(next); setFilters(next); setPage(1); setNotice(''); }}>Limpiar filtros</Button>
        </div><Button variant="primary" type="submit"><Search size={16} aria-hidden="true" />Buscar ventas</Button></div>
      </fieldset>
    </form>
    <div className="sales-summary-block">
      <dl className="sales-summary" aria-label="Totales del período"><div><dt>Finalizadas{summary ? ` (${summary.activeCount})` : ''}</dt><dd>{summary ? salesMoney(summary.activeTotal) : '—'}</dd></div><div><dt>Anuladas{summary ? ` (${summary.cancelledCount})` : ''}</dt><dd>{summary ? salesMoney(summary.cancelledTotal) : '—'}</dd></div><div><dt>{filters.source === 'archive' ? 'Pendiente informado' : 'Saldo pendiente'}</dt><dd>{summary ? salesMoney(summary.pendingTotal) : '—'}</dd></div><div className="sales-summary-total"><dt>Total de ventas vigentes</dt><dd>{summary ? salesMoney(summary.activeTotal) : '—'}</dd></div></dl>
      <p className="sales-summary-help">Totales de todos los resultados filtrados, no solo de esta página. Las anuladas se muestran por separado.</p>
    </div>
    <div className="sales-applied"><p>{filters.source === 'archive' ? 'Histórico Loguisoft' : 'Ventas del sistema'} <span>· {filters.from || filters.to ? `${salesDate(filters.from)} al ${salesDate(filters.to)}` : `cualquier fecha, comprobante ${exactSaleNumber(filters.number, salesPointOfSale(filters.source)) ?? filters.number}`}</span></p>{seller && <span>Solo tus ventas de hoy</span>}</div>
    {ignoredNotice && <p className="sales-hint" role="status">{ignoredNotice}</p>}
    {filters.source === 'archive' && <p className="sales-archive-note">Archivo de consulta importado de Loguisoft. No incluye productos vendidos ni genera movimientos de stock, caja o cuenta corriente. Los pendientes son informativos.</p>}
    {sales.error && <p className="error-message" role="alert">{sales.error}</p>}{notice && <p className="message" role="status">{notice}</p>}
    <RecordTable columns={columns} rows={sales.data?.sales ?? []} getRowId={row => `${row.source}-${row.id}`} onRowClick={row => { if (!cancellation.pending) setSelected(row); }} loading={sales.loading} caption="Ventas del período consultado" emptyMessage={sales.error ? 'No se pudo consultar el listado. Volvé a intentar.' : 'No hay ventas que coincidan con estos filtros.'} rowActions={row => [
      { id: 'detail', label: 'Ver detalle', icon: Eye, disabled: cancellation.pending, onSelect: () => setSelected(row) },
      ...(row.hasTicket ? [{ id: 'ticket', label: 'Ver ticket', icon: Eye, disabled: cancellation.pending, onSelect: () => onViewTicket(row.id) }] : []),
      ...(mayCancel && row.source === 'system' && !row.readOnly ? [{ id: 'cancel', label: 'Anular venta', icon: XCircle, danger: true, disabled: cancellation.pending || row.cancelled, onSelect: () => openCancellation(row) }] : []),
    ]} />
    <div className="sales-bottom">
      <nav className="sales-pagination" aria-label="Páginas de ventas"><p>{sales.loading ? 'Consultando…' : sales.data ? `${sales.data.total} ${sales.data.total === 1 ? 'comprobante' : 'comprobantes'}` : 'Sin resultados disponibles'}</p><div><Button disabled={sales.loading || cancellation.pending || page <= 1} onClick={() => setPage(value => value - 1)}>Anterior</Button><span>Página {page}{pages !== null && <> de {pages}</>}</span><Button disabled={sales.loading || cancellation.pending || page >= (pages ?? 1) || !sales.data} onClick={() => setPage(value => value + 1)}>Siguiente</Button></div></nav>

    </div>
    <Modal open={selected !== null} title={selected ? `Venta ${selected.number}` : 'Detalle de venta'} width={960} onClose={() => setSelected(null)} footer={<Button onClick={() => setSelected(null)}>Cerrar</Button>}>
      {selected && <SaleDetail sale={selected} mayCancel={mayCancel} onCancel={() => openCancellation(selected)} />}
    </Modal>
    <Modal open={target !== null} title={target ? `Anular venta ${target.number}` : 'Anular venta'} width={560} preventClose={cancellation.pending} onClose={() => { if (!cancellation.pending) { setTarget(null); cancellation.clear(); } }}>
      <p className="form-description">La anulación conserva el comprobante y sus renglones y repone el stock mediante movimientos compensatorios.</p>
      {target && <p className="sales-cancel-summary" role="status"><Info size={16} aria-hidden="true" />{cancellationSummary(target.paid, salesMoney)}</p>}
      {cancellation.error && <p className="error-message" role="alert">{cancellation.error}</p>}
      <form onSubmit={event => void confirmCancellation(event)} aria-busy={cancellation.busy}><label htmlFor="sales-cancel-reason">Motivo de la anulación</label><input id="sales-cancel-reason" value={reason} onChange={e => setReason(e.target.value)} required minLength={3} maxLength={255} disabled={cancellation.pending} /><div className="form-actions"><Button disabled={cancellation.pending} onClick={() => { setTarget(null); cancellation.clear(); }}>Cancelar</Button><Button variant="danger" type="submit" disabled={cancellation.busy || reason.trim().length < 3}>{cancellation.busy ? 'Anulando…' : cancellation.uncertain ? 'Reintentar la misma anulación' : 'Confirmar anulación'}</Button></div></form>
    </Modal>
  </div>;
}

function SaleDetail({ sale, mayCancel, onCancel }: { sale: SaleRow; mayCancel: boolean; onCancel: () => void }) {
  // F1.1: renglones a 2 decimales y filas de cierre derivadas, como en el ticket; lo guardado no cambia.
  const shown = sale.lines?.length ? displayTotals(sale.lines, sale.total) : null;
  return <div className="sales-detail">
    <dl className="sales-detail-fields"><div><dt>Fecha</dt><dd>{salesDate(sale.businessDate)}</dd></div>{sale.createdAt && <div><dt>Fecha real de registro</dt><dd>{new Intl.DateTimeFormat('es-AR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Argentina/Cordoba' }).format(new Date(sale.createdAt))}</dd></div>}<div><dt>Estado</dt><dd><Badge color={sale.cancelled ? 'red' : 'green'}>{sale.cancelled ? 'Anulada' : 'Finalizada'}</Badge></dd></div><div><dt>Cliente</dt><dd>{sale.customerName}</dd></div><div><dt>Vendedor</dt><dd>{sale.sellerName}</dd></div>{sale.paymentCondition && <div><dt>Condición de origen</dt><dd>{sale.paymentCondition}</dd></div>}<div><dt>Origen</dt><dd>{sale.source === 'archive' ? 'Histórico Loguisoft · Solo consulta' : 'Indecia'}</dd></div></dl>
    {sale.source === 'archive' ? <p className="sales-archive-note">Esta exportación no contiene el detalle de productos. No se reconstruyen cantidades, precios por unidad, medios de pago ni movimientos. Identificador original: {sale.sourceId}.</p> : <div className="table-scroll"><table><caption className="sr-only">Productos del comprobante</caption><thead><tr><th scope="col">Producto</th><th scope="col">Cantidad</th><th scope="col">Precio unitario</th><th scope="col">Importe</th></tr></thead><tbody>{sale.lines?.map((line, i) => <tr key={`${line.skuId}-${i}`}><td>{line.name}<SaleLineLots lots={line.lots} unit={line.unit} /></td><td>{line.quantity} {line.unit === 'KG' ? 'kg' : 'un.'}</td><td>{salesMoney(line.unitPrice)}</td><td>{salesMoney(shown?.lines[i] ?? line.netAmount)}</td></tr>)}</tbody></table></div>}
    <dl className="sales-detail-totals">{shown && shown.discounts !== '0.00' && <><div><dt>Total sin descuentos</dt><dd>{salesMoney(shown.gross)}</dd></div><div><dt>Descuentos</dt><dd>{salesMoney(shown.discounts)}</dd></div></>}{shown && <div><dt>Subtotal con descuentos</dt><dd>{salesMoney(shown.subtotal)}</dd></div>}{shown && showRounding(shown.rounding) && <div><dt>Redondeo</dt><dd>{salesMoney(shown.rounding)}</dd></div>}<div><dt>Total del comprobante</dt><dd>{salesMoney(sale.total)}</dd></div>{sale.paid !== undefined && <div><dt>Cobrado vigente</dt><dd>{salesMoney(sale.paid)}</dd></div>}<div><dt>{sale.source === 'archive' ? 'Pendiente informado' : 'Saldo pendiente'}</dt><dd>{salesMoney(sale.pending)}</dd></div></dl>
    {mayCancel && sale.source === 'system' && !sale.readOnly && !sale.cancelled && <Button variant="danger" onClick={onCancel}><XCircle size={16} aria-hidden="true" />Anular venta</Button>}
  </div>;
}

// F2.3 (RF-VTO-09, D-104): advertencia del lote como etiqueta con ícono y texto, nunca solo color.
const LOT_TAGS: Record<LotWarning, { color: 'red' | 'yellow' | 'gray'; icon: LucideIcon }> = { EXPIRED: { color: 'red', icon: CircleX }, NEAR: { color: 'yellow', icon: Clock }, NO_STOCK: { color: 'gray', icon: TriangleAlert } };
/** Lotes descontados de un renglón. Sin lotes (venta anterior a F2.3 o producto sin seguimiento por lote) no muestra nada. */
function SaleLineLots({ lots, unit }: { lots: SaleLineLot[] | undefined; unit: 'UNIT' | 'KG' }) {
  const views = saleLotLines(lots, unit);
  if (!views.length) return null;
  return <ul className="sale-lots" aria-label="Lotes descontados">{views.map(view => {
    const tag = view.warning ? LOT_TAGS[view.warning] : null, Icon = tag?.icon;
    return <li key={view.key}><span>{view.text}</span>{tag && Icon && view.warning && <Badge color={tag.color}><span className="lots-tag"><Icon size={13} aria-hidden="true" />{LOT_WARNING_LABEL[view.warning]}</span></Badge>}</li>;
  })}</ul>;
}
