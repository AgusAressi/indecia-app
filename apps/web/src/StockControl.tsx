import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Calculator, CircleCheck, CircleX, ClipboardCheck, Plus, RefreshCw, Search, TriangleAlert, X } from 'lucide-react';
import { errorMessage, type Session } from './api';
import { Alert, Button, ModuleHeader, TextInput } from './ui';
import { useAuditedChange } from './features/settings/useAuditedChange';
import { findByBarcode, searchProducts } from './features/receiving/receivingApi';
import type { ReceivingProduct } from './features/receiving/receiving';
import { quantityWithUnit } from './features/lots/lots';
import { checkCountRows, countChange, differenceText, MAX_COUNT_LINES, reasonError, signedQuantity, sourceTexts, withoutLotHint, type ControlProduct, type CountAdjustment, type CountRow, type StockControl as StockControlData } from './features/stock/stock';
import { readStockControl } from './features/stock/stockApi';
import { CountModal, type CountProduct } from './features/stock/CountForm';
import './features/stock/stock.css';

type Props = { session: Session; onExpired: (error: unknown) => void; onPendingChange?: (pending: boolean) => void };

function useStockControl(onExpired: Props['onExpired']) {
  const [data, setData] = useState<StockControlData | null>(null), [loading, setLoading] = useState(true), [error, setError] = useState(''), [refresh, setRefresh] = useState(0);
  const expired = useRef(onExpired); expired.current = onExpired;
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError('');
    void readStockControl(controller.signal).then(result => { if (!controller.signal.aborted) setData(result); })
      .catch(failure => { if (!controller.signal.aborted) { expired.current(failure); setError(errorMessage(failure)); setData(null); } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [refresh]);
  return { data, loading, error, reload: useCallback(() => setRefresh(value => value + 1), []) };
}

const countProduct = (product: ControlProduct): CountProduct => ({ skuId: product.skuId, name: product.productName, code: product.productCode, unit: product.unit, total: product.total, inLots: product.inLots, withoutLot: product.withoutLot });

/**
 * F2.6 · Control de stock (D-113) y ajuste por conteo (RF-VTO-15, D-17), solo A y S (`stock.adjust`; el servidor lo
 * vuelve a controlar). Arriba, los productos con stock sin lote y de dónde viene; cada uno con "Contar". Abajo, el conteo
 * de varios productos para la comparación semanal (D-64): se ajusta a lo contado en el local, nunca al número de otro
 * sistema (D-122).
 */
export function StockControl({ session, onExpired, onPendingChange }: Props) {
  const control = useStockControl(onExpired);
  const [counting, setCounting] = useState<CountProduct | null>(null);
  const [countPending, setCountPending] = useState(false), [multiPending, setMultiPending] = useState(false);
  const lastCount = useRef('');
  useEffect(() => { onPendingChange?.(countPending || multiPending); }, [countPending, multiPending, onPendingChange]);
  useEffect(() => () => onPendingChange?.(false), [onPendingChange]);
  const opened = control.data?.opened ?? true;
  const products = control.data?.products ?? [];

  function closeCount() {
    setCounting(null);
    requestAnimationFrame(() => { if (lastCount.current) document.getElementById(`count-${lastCount.current}`)?.focus(); });
  }

  return <div className="stock-page">
    <ModuleHeader title="Control de stock" description="Lo que quedó sin lote (ventas que no alcanzaron el stock de los lotes, anulaciones de recepciones con unidades ya descontadas y devoluciones a lotes dados de baja) y el ajuste por conteo. El total del producto ya es exacto: el conteo corrige en qué lote está."
      actions={<Button disabled={control.loading || countPending || multiPending} onClick={control.reload}><RefreshCw size={16} aria-hidden="true" />Actualizar</Button>} />

    {control.data && !control.data.opened && <Alert tone="warning" title="Todavía no se cargó la apertura de stock">
      <p>El ajuste por conteo se usa después de la apertura (el conteo inicial). Hasta entonces, el stock sale del dato importado y los lotes no lo explican.</p>
    </Alert>}

    <section className="stock-card" aria-labelledby="stock-control-title" aria-busy={control.loading}>
      <h2 id="stock-control-title">Stock sin lote por producto</h2>
      {control.loading && !control.data ? <p role="status" className="stock-help">Cargando el control de stock…</p>
        : control.error ? <Alert tone="danger" title="No se pudo cargar el control de stock" actions={<Button onClick={control.reload}><RefreshCw size={16} aria-hidden="true" />Reintentar</Button>}><p>{control.error}</p></Alert>
        : products.length === 0 ? <div className="stock-empty"><ClipboardCheck size={28} aria-hidden="true" /><div><strong>No hay stock sin lote</strong><p>Todos los productos tienen su stock explicado por lotes. Para la comparación semanal, usá el conteo de varios productos de abajo.</p></div></div>
        : <div className="table-scroll stock-scroll" tabIndex={0} aria-label="Tabla de stock sin lote, se desplaza horizontalmente"><table className="stock-table"><caption className="sr-only">Productos con stock sin lote</caption>
          <thead><tr><th scope="col">Producto</th><th scope="col" className="stock-number">Sin lote</th><th scope="col" className="stock-number">En lotes</th><th scope="col" className="stock-number">Total</th><th scope="col">De dónde viene</th><th scope="col">Acción</th></tr></thead>
          <tbody>{products.map(product => {
            const sources = sourceTexts(product);
            return <tr key={product.skuId}>
              <td>{product.productName}<small>{product.productCode}</small></td>
              <td className="stock-number">{signedQuantity(product.withoutLot, product.unit)}<span className="stock-hint"><TriangleAlert size={13} aria-hidden="true" />{withoutLotHint(product.withoutLot)}</span></td>
              <td className="stock-number">{quantityWithUnit(product.inLots, product.unit)}</td>
              <td className="stock-number">{quantityWithUnit(product.total, product.unit)}</td>
              <td>{sources.length ? <ul className="stock-sources">{sources.map(text => <li key={text}>{text}</li>)}</ul> : <span className="stock-muted">Sin detalle</span>}</td>
              <td><Button id={`count-${product.skuId}`} disabled={!opened || countPending || multiPending} aria-label={`Contar ${product.productName}`} onClick={() => { lastCount.current = product.skuId; setCounting(countProduct(product)); }}><Calculator size={16} aria-hidden="true" />Contar</Button></td>
            </tr>;
          })}</tbody></table></div>}
      {control.data?.truncated && <p className="stock-help">Se muestran los primeros 500 productos. Contá estos y actualizá para ver el resto.</p>}
      {control.data && control.loading && <p className="ui-sr-only" role="status">Actualizando el control de stock…</p>}
    </section>

    <MultiCount session={session} onExpired={onExpired} opened={opened} disabled={countPending} onPendingChange={setMultiPending} onDone={control.reload} />

    {counting && <CountModal product={counting} csrfToken={session.csrfToken} onExpired={onExpired} onPendingChange={setCountPending} onClose={closeCount} onDone={control.reload} />}
  </div>;
}

type MultiProps = { session: Session; onExpired: Props['onExpired']; opened: boolean; disabled: boolean; onPendingChange: (pending: boolean) => void; onDone: () => void };

/** Conteo de varios productos en una sola operación (hasta 100), con un motivo general obligatorio. */
function MultiCount({ session, onExpired, opened, disabled, onPendingChange, onDone }: MultiProps) {
  const change = useAuditedChange(session.csrfToken, onExpired, onPendingChange);
  const [search, setSearch] = useState(''), [searching, setSearching] = useState(false), [found, setFound] = useState<ReceivingProduct[] | null>(null), [searchError, setSearchError] = useState('');
  const [rows, setRows] = useState<CountRow[]>([]), [reason, setReason] = useState(''), [formError, setFormError] = useState('');
  const [step, setStep] = useState<'form' | 'confirm' | 'result'>('form'), [results, setResults] = useState<CountAdjustment[]>([]);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const locked = change.pending || disabled;
  useEffect(() => { if (step !== 'form') headingRef.current?.focus(); }, [step]);

  function add(product: ReceivingProduct) {
    setFormError('');
    if (rows.some(row => row.skuId === product.id)) { setSearchError(`${product.name} ya está en el conteo.`); return; }
    if (product.unit === 'PENDING') { setSearchError(`${product.name} todavía no tiene definido si es por unidad o a granel. Definilo antes de contarlo.`); return; }
    if (rows.length >= MAX_COUNT_LINES) { setSearchError(`Se pueden contar hasta ${MAX_COUNT_LINES} productos por vez.`); return; }
    setRows(current => [...current, { key: crypto.randomUUID(), skuId: product.id, code: product.code, name: product.name, unit: product.unit, counted: '' }]);
    setSearch(''); setFound(null); setSearchError('');
    // El foco va a la cantidad del renglón nuevo: con el lector de códigos se escanea y se escribe lo contado.
    requestAnimationFrame(() => document.getElementById(`multi-count-${product.id}`)?.focus());
  }
  async function find(event: FormEvent) {
    event.preventDefault();
    const text = search.trim();
    if (!text || locked) return;
    setSearching(true); setSearchError(''); setFound(null);
    try {
      // El lector de códigos funciona como teclado y termina con Enter: si es un código exacto, se agrega directo.
      const scanned = await findByBarcode(text);
      if (scanned) { add(scanned); return; }
      const result = await searchProducts(text);
      setFound(result.products);
      if (!result.products.length) setSearchError('No encontramos productos con ese nombre o código.');
    } catch (failure) { onExpired(failure); setSearchError(errorMessage(failure)); }
    finally { setSearching(false); }
  }
  function review(event: FormEvent) {
    event.preventDefault();
    const check = checkCountRows(rows);
    if (check.error !== null) { setFormError(check.error); return; }
    const problem = reasonError(reason);
    if (problem) { setFormError(problem); return; }
    setFormError(''); setStep('confirm');
  }
  async function confirm() {
    const check = checkCountRows(rows);
    if (check.error !== null) { setFormError(check.error); setStep('form'); return; }
    const done: { value: CountAdjustment[] } = { value: [] };
    const ok = await change.apply(() => countChange(check.lines, reason, crypto.randomUUID()), response => { done.value = (response as { adjustments: CountAdjustment[] }).adjustments; });
    if (ok) { setResults(done.value); setStep('result'); onDone(); }
  }
  function restart() {
    setRows([]); setReason(''); setResults([]); setFormError(''); setStep('form');
    requestAnimationFrame(() => document.getElementById('multi-count-search')?.focus());
  }
  const bySku = new Map(rows.map(row => [row.skuId, row]));

  return <section className="stock-card" aria-labelledby="multi-count-title">
    <h2 id="multi-count-title">Conteo de varios productos</h2>
    <p className="stock-help">Para la comparación semanal: buscá o escaneá cada producto, cargá lo que contaste en el local y confirmá todo junto. Se ajusta a lo contado, no al número de otro sistema.</p>

    {step === 'result' ? <div className="stock-form">
      <h3 className="stock-form-title" tabIndex={-1} ref={headingRef}><CircleCheck size={18} aria-hidden="true" className="stock-ok-icon" /> Conteo registrado: {results.length === 1 ? '1 producto' : `${results.length} productos`}</h3>
      <div className="table-scroll stock-scroll" tabIndex={0} aria-label="Resultado del conteo, se desplaza horizontalmente"><table className="stock-table"><caption className="sr-only">Resultado del conteo</caption>
        <thead><tr><th scope="col">Producto</th><th scope="col" className="stock-number">Sistema</th><th scope="col" className="stock-number">Contado</th><th scope="col" className="stock-number">Diferencia</th></tr></thead>
        <tbody>{results.map(item => { const row = bySku.get(item.skuId); const unit = row?.unit ?? 'PENDING'; return <tr key={item.adjustmentId}>
          <td>{row?.name ?? 'Producto'}{row && <small>{row.code}</small>}{item.countLotId && <small>El sobrante quedó en un lote nuevo de conteo, sin fecha.</small>}</td>
          <td className="stock-number">{quantityWithUnit(item.system, unit)}</td>
          <td className="stock-number">{quantityWithUnit(item.counted, unit)}</td>
          <td className="stock-number">{differenceText(item.net, unit)}</td>
        </tr>; })}</tbody></table></div>
      <p className="stock-help">Cada ajuste quedó con tu nombre, la fecha y el motivo.</p>
      <div className="stock-actions"><Button variant="primary" onClick={restart}><Plus size={16} aria-hidden="true" />Nuevo conteo</Button></div>
    </div> : <>
      <form className="stock-search" onSubmit={event => void find(event)} role="search" aria-label="Buscar producto para el conteo">
        <TextInput id="multi-count-search" label="Buscar producto" placeholder="Nombre, código o código de barras" icon={<Search size={16} />} autoComplete="off" maxLength={100} disabled={locked || step === 'confirm'} value={search} onChange={event => setSearch(event.target.value)} />
        <Button type="submit" disabled={locked || searching || step === 'confirm' || !search.trim()}><Search size={16} aria-hidden="true" />{searching ? 'Buscando…' : 'Buscar'}</Button>
      </form>
      {searchError && <p className="stock-error" role="alert"><CircleX size={16} aria-hidden="true" />{searchError}</p>}
      {found && found.length > 0 && <ul className="stock-results" aria-label="Resultados de la búsqueda">{found.map(product => <li key={product.id}>
        <span>{product.name} <span className="stock-muted">({product.code})</span></span>
        <Button disabled={locked} aria-label={`Agregar ${product.name} al conteo`} onClick={() => add(product)}><Plus size={16} aria-hidden="true" />Agregar</Button>
      </li>)}</ul>}

      <form className="stock-form" onSubmit={review} noValidate>
        {rows.length === 0 ? <p className="stock-help">Todavía no agregaste productos.</p>
          : <div className="table-scroll stock-scroll" tabIndex={0} aria-label="Productos del conteo, se desplaza horizontalmente"><table className="stock-table"><caption className="sr-only">Productos del conteo</caption>
            <thead><tr><th scope="col">Producto</th><th scope="col">Contado</th><th scope="col">Acción</th></tr></thead>
            <tbody>{rows.map(row => <tr key={row.key}>
              <td>{row.name}<small>{row.code} · {row.unit === 'KG' ? 'granel (kg)' : 'por unidad'}</small></td>
              <td><input id={`multi-count-${row.skuId}`} className="ui-input stock-count-input" inputMode="decimal" autoComplete="off" maxLength={20} disabled={locked || step === 'confirm'} aria-label={`Contado de ${row.name}${row.unit === 'KG' ? ' en kg' : ' en unidades'}`} value={row.counted}
                onChange={event => { const value = event.target.value; setFormError(''); setRows(current => current.map(item => item.key === row.key ? { ...item, counted: value } : item)); }} /></td>
              <td><Button disabled={locked || step === 'confirm'} aria-label={`Quitar ${row.name} del conteo`} onClick={() => setRows(current => current.filter(item => item.key !== row.key))}><X size={16} aria-hidden="true" />Quitar</Button></td>
            </tr>)}</tbody></table></div>}
        <TextInput label="Motivo del conteo" required minLength={3} maxLength={255} placeholder="Ej.: comparación semanal" description="Obligatorio. Vale para todos los productos del conteo. No anotes datos de clientes." disabled={locked || step === 'confirm'} value={reason} onChange={event => { setReason(event.target.value); setFormError(''); }} />
        {formError && <p className="stock-error" role="alert"><CircleX size={16} aria-hidden="true" />{formError}</p>}
        {step === 'form' && <div className="stock-actions"><Button type="submit" variant="primary" disabled={locked || !opened || rows.length === 0}>Revisar el conteo</Button></div>}
        {!opened && <p className="stock-help">El conteo se habilita después de la apertura de stock.</p>}
      </form>

      {step === 'confirm' && <div className="stock-form" aria-busy={change.busy}>
        <h3 className="stock-form-title" tabIndex={-1} ref={headingRef}>¿Confirmás el conteo de {rows.length === 1 ? '1 producto' : `${rows.length} productos`}?</h3>
        <p className="stock-help">Cada producto pasa a lo que contaste: el stock sin lote vuelve a 0 y, si sobra, va a un lote nuevo sin fecha. La diferencia la calcula el sistema al confirmar.</p>
        {change.error && (change.uncertain
          ? <Alert tone="danger" title="No sabemos si se registró el conteo"><p>{change.error} Si no reintentás, actualizá el control de stock y revisá los productos antes de volver a contarlos.</p></Alert>
          : <p className="stock-error" role="alert"><CircleX size={16} aria-hidden="true" />{change.error}</p>)}
        <div className="stock-actions">
          <Button variant="primary" disabled={change.busy || disabled} onClick={() => void confirm()}>{change.uncertain ? <RefreshCw size={16} aria-hidden="true" /> : <Calculator size={16} aria-hidden="true" />}{change.busy ? 'Registrando…' : change.uncertain ? 'Reintentar el mismo conteo' : 'Confirmar conteo'}</Button>
          {!change.uncertain && <Button disabled={change.busy} onClick={() => { change.clear(); setStep('form'); }}>Volver a editar</Button>}
        </div>
      </div>}
    </>}
  </section>;
}
