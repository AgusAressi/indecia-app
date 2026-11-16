import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { CalendarDays, CircleAlert, Info, PackageCheck, RefreshCw, ScanBarcode, Trash2, Truck } from 'lucide-react';
import { errorMessage, type Session } from './api';
import { Alert, Badge, Button, Checkbox, ModuleHeader, TextInput } from './ui';
import { useAuditedChange } from './features/settings/useAuditedChange';
import { businessToday } from './features/sales/salesPresentation';
import { EXPIRY_TYPE_LABELS } from './features/expiry/expiry';
import { canLoadCost, canReceiveProduct, confirmationText, DEFAULT_REASON, dayText, errorRow, expiryRequired, formProblems, hasProblems, lotText, MAX_LINES, rowFields, missingText, newRow, receiptChange, referenceText, unitText, type ReceiptView, type ReceivingForm, type ReceivingProduct, type ReceivingRow, type RowErrors } from './features/receiving/receiving';
import { findByBarcode, listMyReceipts, listSupplierOptions, searchProducts } from './features/receiving/receivingApi';
import './receiving.css';

type Props = { session: Session; onExpired: (error: unknown) => void; onPendingChange?: (pending: boolean) => void; onOpenPurchases?: () => void };
type Supplier = { id: string; name: string };

/** Lectura cancelable con recarga; el 401 lo resuelve `onExpired` (vuelve al ingreso). */
function useRead<T>(read: (signal: AbortSignal) => Promise<T>, onExpired: Props['onExpired']) {
  const [data, setData] = useState<T | null>(null), [error, setError] = useState(''), [loading, setLoading] = useState(true), [refresh, setRefresh] = useState(0);
  const expired = useRef(onExpired); expired.current = onExpired;
  const reader = useRef(read); reader.current = read;
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError('');
    void reader.current(controller.signal).then(value => { if (!controller.signal.aborted) setData(value); }).catch(failure => {
      if (controller.signal.aborted) return;
      expired.current(failure); setError(errorMessage(failure));
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [refresh]);
  return { data, error, loading, reload: useCallback(() => setRefresh(value => value + 1), []) };
}

const emptyForm = (): ReceivingForm => ({ supplierId: '', reference: '', noReference: false, receivedOn: businessToday(), reason: DEFAULT_REASON, rows: [] });

/**
 * F2.2 · "Recibir mercadería" (CU-04, M-06). La usan la vendedora, administración y superadmin. La vendedora no ve
 * ningún campo ni texto de costo (RN-COM-04): el campo existe solo con el permiso `receipts.cost`, y el servidor igual
 * rechaza un costo que venga de ella. Una sola confirmación, con motivo y clave de idempotencia; si la respuesta no
 * llega, se reintenta exactamente lo mismo con la misma clave.
 */
export function Receiving({ session, onExpired, onPendingChange, onOpenPurchases }: Props) {
  const withCost = canLoadCost(session.permissions);
  const change = useAuditedChange(session.csrfToken, onExpired, onPendingChange);
  const locked = change.pending;
  const suppliers = useRead(signal => listSupplierOptions(signal), onExpired);
  const mine = useRead(signal => listMyReceipts(signal), onExpired);
  const [form, setForm] = useState<ReceivingForm>(emptyForm);
  const [confirmation, setConfirmation] = useState<{ title: string; details: string[] } | null>(null);
  // Claves de los renglones tal como se enviaron, para marcar el renglón que rechace el servidor (EXPIRY_REQUIRED / EXPIRY_PAST).
  const sentKeys = useRef<string[]>([]);
  const [search, setSearch] = useState(''), [results, setResults] = useState<ReceivingProduct[] | null>(null), [searching, setSearching] = useState(false), [searchError, setSearchError] = useState('');
  const focusSearch = () => requestAnimationFrame(() => document.getElementById('receiving-search')?.focus());
  const today = businessToday();
  const problems = formProblems(form, today, withCost);
  const blocked = hasProblems(problems);
  const missing = missingText(problems, form.rows);

  useEffect(() => {
    if (!locked) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn); return () => window.removeEventListener('beforeunload', warn);
  }, [locked]);

  function edit(patch: Partial<ReceivingForm>) { if (locked) return; change.clear(); setConfirmation(null); setForm(current => ({ ...current, ...patch })); }
  function editRow(key: string, patch: Partial<ReceivingRow>) {
    if (locked) return;
    change.clear(); setConfirmation(null);
    setForm(current => ({ ...current, rows: current.rows.map(row => row.key === key ? { ...row, ...patch } : row) }));
  }
  function removeRow(key: string) { if (locked) return; change.clear(); setForm(current => ({ ...current, rows: current.rows.filter(row => row.key !== key) })); focusSearch(); }
  function add(product: ReceivingProduct) {
    if (locked) return;
    if (form.rows.length >= MAX_LINES) { setSearchError(`Una recepción admite hasta ${MAX_LINES} renglones. Confirmá esta y seguí en otra.`); return; }
    try {
      // El mismo producto puede ir en dos renglones: por ejemplo, dos lotes con fechas distintas.
      const row = newRow(product, crypto.randomUUID());
      change.clear(); setConfirmation(null); setSearchError(''); setResults(null); setSearch('');
      setForm(current => ({ ...current, rows: [...current.rows, row] }));
      requestAnimationFrame(() => document.getElementById(`receiving-qty-${row.key}`)?.focus());
    } catch (failure) { setSearchError(failure instanceof Error ? failure.message : 'Ese producto no se puede recibir.'); }
  }
  async function find(event: FormEvent) {
    event.preventDefault();
    const text = search.trim();
    if (locked || searching || !text) return;
    setSearching(true); setSearchError(''); setResults(null);
    try {
      // El lector de códigos escribe el código y Enter: si es un código de un solo producto, se agrega directo.
      const scanned = await findByBarcode(text);
      if (scanned) { add(scanned); return; }
      const found = await searchProducts(text);
      setResults(found.products);
      if (!found.products.length) setSearchError(`No encontramos productos con "${text}". Probá con otra parte del nombre o con el código.`);
    } catch (failure) { onExpired(failure); setSearchError(errorMessage(failure)); }
    finally { setSearching(false); }
  }

  async function confirm(event?: FormEvent) {
    event?.preventDefault();
    if (change.busy) return;
    // Mientras la respuesta es incierta se reenvía lo mismo (el hook guarda el cuerpo y la clave); no se vuelve a armar.
    if (!change.uncertain && blocked) return;
    if (!change.uncertain) sentKeys.current = form.rows.map(row => row.key);
    setConfirmation(null);
    const ok = await change.apply(() => receiptChange(form, { today, withCost }, crypto.randomUUID())!, result => {
      // El resumen sale de la respuesta del servidor (renglones, lotes internos, costos pendientes), no de lo enviado.
      const receipt = (result as { receipt?: ReceiptView } | undefined)?.receipt;
      setConfirmation(receipt ? confirmationText(receipt, withCost) : { title: 'Recepción confirmada.', details: [] });
    });
    if (ok) {
      setForm(emptyForm()); setResults(null); setSearch(''); mine.reload();
      requestAnimationFrame(() => document.getElementById('receiving-confirmation')?.focus());
    }
  }
  // Cuando el servidor rechaza un renglón, el mensaje traducido dice cuál ("Renglón N: …"); se marca también ahí.
  const failedRow = change.error ? errorRow(change.error) : null;
  const failedKey = failedRow !== null ? sentKeys.current[failedRow - 1] ?? null : null;

  const supplierList: Supplier[] = suppliers.data?.suppliers ?? [];
  const showReferenceError = !form.noReference && form.reference.trim().length > 191;

  return <div className="receiving">
    <ModuleHeader title="Recibir mercadería" description="Registrá lo que llegó del proveedor: cantidad, lote y vencimiento de cada producto. Al confirmar, ingresa al stock una sola vez."
      actions={onOpenPurchases && <Button disabled={locked} onClick={onOpenPurchases}><Truck size={16} aria-hidden="true" />Ver recepciones en Compras</Button>} />

    {confirmation && <div id="receiving-confirmation" tabIndex={-1} className="receiving-focus-target"><Alert tone="success" title={confirmation.title}>{confirmation.details.map(text => <p key={text}>{text}</p>)}</Alert></div>}
    {change.error && <Alert tone="danger" blocking title={change.uncertain ? 'No recibimos la confirmación' : 'No se pudo confirmar la recepción'}
      actions={change.uncertain ? <Button variant="primary" disabled={change.busy} onClick={() => void confirm()}><RefreshCw size={16} aria-hidden="true" />{change.busy ? 'Reintentando…' : 'Reintentar la misma recepción'}</Button> : undefined}>
      <p>{change.error}</p>{change.uncertain && <p>Los datos quedan fijos hasta saber si se registró. Reintentar no la duplica.</p>}
    </Alert>}

    <section className="receiving-card" aria-labelledby="receiving-origin-title">
      <h2 id="receiving-origin-title">De quién y cuándo</h2>
      {suppliers.error && <Alert tone="danger" title="No se pudieron consultar los proveedores" actions={<Button disabled={suppliers.loading} onClick={suppliers.reload}><RefreshCw size={16} aria-hidden="true" />Volver a intentar</Button>}><p>{suppliers.error}</p></Alert>}
      {!suppliers.loading && !suppliers.error && !supplierList.length && <Alert tone="warning" title="No hay proveedores activos para elegir"><p>{withCost ? 'Cargá el proveedor desde Personas y volvé a esta pantalla.' : 'Pedile a la administración que cargue el proveedor.'}</p></Alert>}
      <fieldset className="receiving-origin" disabled={locked}>
        <div className="ui-field">
          <label className="ui-label" htmlFor="receiving-supplier">Proveedor</label>
          <select id="receiving-supplier" required value={form.supplierId} disabled={suppliers.loading || !supplierList.length} onChange={event => edit({ supplierId: event.target.value })}>
            <option value="">{suppliers.loading ? 'Consultando proveedores…' : 'Elegí el proveedor'}</option>
            {supplierList.map(supplier => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
          </select>
        </div>
        <div className="receiving-reference">
          <TextInput id="receiving-reference" label="Número de remito" required={!form.noReference} disabled={form.noReference} maxLength={191} autoComplete="off" value={form.noReference ? '' : form.reference}
            aria-invalid={showReferenceError || undefined} onChange={event => edit({ reference: event.target.value })} />
          <Checkbox id="receiving-no-reference" className="receiving-check" label="Vino sin remito" checked={form.noReference} onChange={event => edit({ noReference: event.target.checked, reference: '' })} />
          {showReferenceError && <FieldError id="receiving-reference-error" text={problems.reference!} />}
        </div>
        <div>
          <TextInput id="receiving-date" label="Fecha de recepción" type="date" required max={today} value={form.receivedOn} icon={<CalendarDays size={16} />}
            aria-invalid={Boolean(problems.receivedOn) || undefined} aria-describedby={problems.receivedOn ? 'receiving-date-error' : undefined} onChange={event => edit({ receivedOn: event.target.value })} />
          {problems.receivedOn && <FieldError id="receiving-date-error" text={problems.receivedOn} />}
        </div>
      </fieldset>
    </section>

    <section className="receiving-card" aria-labelledby="receiving-products-title">
      <h2 id="receiving-products-title">Productos que llegaron</h2>
      <form className="receiving-search" role="search" onSubmit={event => void find(event)}>
        <TextInput id="receiving-search" label="Buscar por nombre, código o lector" description="Con el lector, escaneá el código: si es de un solo producto, se agrega directo." autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={100}
          icon={<ScanBarcode size={16} />} value={search} disabled={locked} onChange={event => setSearch(event.target.value)} />
        <Button type="submit" variant="secondary" disabled={locked || searching || !search.trim()}>{searching ? 'Buscando…' : 'Buscar'}</Button>
      </form>
      {searchError && <p className="receiving-search-error" role="alert"><CircleAlert size={14} aria-hidden="true" />{searchError}</p>}
      {results && results.length > 0 && <ul className="receiving-results" aria-label="Productos encontrados">
        {results.map(product => {
          const allowed = canReceiveProduct(product);
          return <li key={product.id}>
            <span className="receiving-result-name"><strong>{product.name}</strong><small>{product.code} · {product.unit === 'KG' ? 'a granel (kg)' : product.unit === 'UNIT' ? 'por unidad' : 'sin definir unidad o granel'}{product.expiry ? ` · ${product.expiry.type === 'NONE' ? 'no vence' : `vence (${EXPIRY_TYPE_LABELS[product.expiry.type].toLocaleLowerCase('es-AR')})`}` : ''}</small>
              {!allowed && <small className="receiving-result-blocked"><Info size={12} aria-hidden="true" />{product.active === false ? 'Deshabilitado: no se puede recibir.' : 'Falta definir si es por unidad o a granel: avisale a la administración.'}</small>}</span>
            <Button disabled={locked || !allowed} aria-label={`Agregar ${product.name}`} onClick={() => add(product)}>Agregar</Button>
          </li>;
        })}
      </ul>}

      <form id="receiving-form" onSubmit={event => void confirm(event)} aria-busy={change.busy}>
        {!form.rows.length ? <div className="receiving-empty"><PackageCheck size={28} aria-hidden="true" /><p><strong>Todavía no agregaste productos.</strong> Buscalos o escanealos arriba: cada uno aparece acá con su cantidad, lote y vencimiento.</p></div>
          : <fieldset disabled={locked} className="receiving-rows-fieldset"><legend className="ui-sr-only">Renglones de la recepción</legend><ol className="receiving-rows">
            {form.rows.map((row, index) => <RowCard key={row.key} row={row} index={index} today={today} withCost={withCost} errors={problems.rows[row.key] ?? {}} serverError={failedKey === row.key ? change.error : ''} onChange={patch => editRow(row.key, patch)} onRemove={() => removeRow(row.key)} />)}
          </ol></fieldset>}
        <fieldset disabled={locked} className="receiving-reason">
          <TextInput id="receiving-reason" label="Motivo" description="Queda en el registro de la recepción. Podés dejarlo así o aclarar algo, por ejemplo: faltó un bulto." required minLength={3} maxLength={255} value={form.reason}
            aria-invalid={Boolean(problems.reason) || undefined} aria-describedby={problems.reason ? 'receiving-reason-error' : undefined} onChange={event => edit({ reason: event.target.value })} />
          {problems.reason && <FieldError id="receiving-reason-error" text={problems.reason} />}
        </fieldset>
        <div className="receiving-actions">
          <Button type="submit" variant="primary" disabled={change.busy || (!change.uncertain && blocked)} aria-describedby={missing && !change.uncertain ? 'receiving-missing' : undefined}>
            {change.busy ? 'Confirmando…' : change.uncertain ? 'Reintentar la misma recepción' : 'Confirmar recepción'}
          </Button>
          {missing && !change.uncertain && <p id="receiving-missing" className="receiving-missing"><Info size={14} aria-hidden="true" />{missing}</p>}
        </div>
      </form>
    </section>

    <MyReceipts data={mine.data?.receipts ?? null} loading={mine.loading} error={mine.error} reload={mine.reload} withCost={withCost} />
  </div>;
}

function FieldError({ id, text }: { id: string; text: string }) {
  return <p id={id} className="receiving-field-error"><CircleAlert size={14} aria-hidden="true" />{text}</p>;
}

function RowCard({ row, index, today, withCost, errors, serverError, onChange, onRemove }: { row: ReceivingRow; index: number; today: string; withCost: boolean; errors: RowErrors; serverError: string; onChange: (patch: Partial<ReceivingRow>) => void; onRemove: () => void }) {
  const position = index + 1, id = (field: string) => `receiving-${field}-${row.key}`;
  const required = expiryRequired(row), unit = row.unit === 'KG' ? 'kg' : 'unidades';
  const described = (field: keyof RowErrors) => errors[field] ? `${id(field)}-error` : undefined;
  return <li className="receiving-row" aria-labelledby={id('title')}>
    <div className="receiving-row-head">
      <h3 id={id('title')}><span className="receiving-row-number">{position}.</span> {row.name}</h3>
      <span className="receiving-row-code">{row.code} · {row.unit === 'KG' ? 'a granel (kg)' : 'por unidad'}</span>
      <Button variant="tertiary" className="receiving-remove" aria-label={`Quitar ${row.name} (renglón ${position})`} onClick={onRemove}><Trash2 size={16} aria-hidden="true" />Quitar</Button>
    </div>
    <div className="receiving-row-grid">
      <div>
        <TextInput id={id('qty')} label={`Cantidad (${unit})`} required inputMode={row.unit === 'KG' ? 'decimal' : 'numeric'} autoComplete="off" maxLength={16} value={row.quantity}
          aria-invalid={Boolean(errors.quantity) || undefined} aria-describedby={described('quantity')} onChange={event => onChange({ quantity: event.target.value })} />
        {errors.quantity && <FieldError id={`${id('quantity')}-error`} text={errors.quantity} />}
      </div>
      <div>
        <TextInput id={id('lot')} label="Código de lote (opcional)" description="Si el envase no trae lote, se genera uno interno." autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={191} value={row.lotCode}
          aria-invalid={Boolean(errors.lotCode) || undefined} aria-describedby={described('lotCode')} onChange={event => onChange({ lotCode: event.target.value })} />
        {errors.lotCode && <FieldError id={`${id('lotCode')}-error`} text={errors.lotCode} />}
      </div>
      <div>
        <TextInput id={id('expiry')} label={required ? 'Vence (obligatoria)' : 'Vence (opcional)'} type="date" required={required} min={today} value={row.expiresOn}
          aria-invalid={Boolean(errors.expiresOn || serverError) || undefined} aria-describedby={[described('expiresOn'), serverError ? `${id('server')}-error` : undefined].filter(Boolean).join(' ') || undefined} onChange={event => onChange({ expiresOn: event.target.value })} />
        {errors.expiresOn && <FieldError id={`${id('expiresOn')}-error`} text={errors.expiresOn} />}
        {row.expiryType === 'NONE' && <p className="receiving-row-note"><Info size={14} aria-hidden="true" />Producto "no vence": la fecha es opcional.</p>}
      </div>
      {rowFields(withCost).includes('unitCost') && <div>
        <TextInput id={id('cost')} label={`Costo por ${row.unit === 'KG' ? 'kg' : 'unidad'} ($, opcional)`} description="Si no lo tenés, queda pendiente." inputMode="decimal" autoComplete="off" maxLength={20} value={row.unitCost}
          aria-invalid={Boolean(errors.unitCost) || undefined} aria-describedby={described('unitCost')} onChange={event => onChange({ unitCost: event.target.value })} />
        {errors.unitCost && <FieldError id={`${id('unitCost')}-error`} text={errors.unitCost} />}
      </div>}
    </div>
    {serverError && <FieldError id={`${id('server')}-error`} text={serverError} />}
  </li>;
}

function MyReceipts({ data, loading, error, reload, withCost }: { data: ReceiptView[] | null; loading: boolean; error: string; reload: () => void; withCost: boolean }) {
  return <section className="receiving-card" aria-labelledby="receiving-mine-title" aria-busy={loading}>
    <div className="receiving-card-head"><h2 id="receiving-mine-title">Lo que registraste hoy</h2><Button disabled={loading} onClick={reload}><RefreshCw size={16} aria-hidden="true" />Actualizar</Button></div>
    {error ? <Alert tone="danger" title="No se pudo consultar lo registrado hoy" actions={<Button disabled={loading} onClick={reload}>Volver a intentar</Button>}><p>{error}</p></Alert>
      : loading && !data ? <p role="status">Consultando…</p>
      : !data?.length ? <div className="receiving-empty"><PackageCheck size={28} aria-hidden="true" /><p><strong>Todavía no registraste recepciones hoy.</strong> Cuando confirmes una, aparece acá para que puedas controlarla.</p></div>
      : <ul className="receiving-mine">{data.map(receipt => <li key={receipt.id} className="receiving-mine-item">
        <div className="receiving-mine-head">
          <strong>{receipt.supplierName}</strong>
          <span>{receipt.reference ? `Remito ${receipt.reference}` : referenceText(null)} · recibida el {dayText(receipt.receivedOn)}</span>
          {receipt.cancelledAt && <Badge color="red">Anulada</Badge>}
        </div>
        <ul className="receiving-mine-lines">{receipt.lines.map(line => <li key={line.id}>
          <span className="receiving-mine-product">{line.name}</span>
          <span className="receiving-mine-detail">{line.quantity} {unitText(line.unit)} · Lote {lotText(line)} · {line.expiresOn ? `Vence ${dayText(line.expiresOn)}` : 'Sin fecha de vencimiento'}</span>
          {withCost && line.pendingCost && <Badge color="orange">Costo pendiente</Badge>}
        </li>)}</ul>
      </li>)}</ul>}
  </section>;
}
