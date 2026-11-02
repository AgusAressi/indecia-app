import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError, errorMessage, request, type Session } from './api';
import './commerce.css';

type Props = { session: Session; onExpired: (error: unknown) => void; onPendingChange?: (pending: boolean) => void };
function usePendingOperation(pending: boolean, notify?: (pending: boolean) => void) {
  useEffect(() => { notify?.(pending); return () => notify?.(false); }, [pending, notify]);
  useEffect(() => { if (!pending) return; const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; }; window.addEventListener('beforeunload', warn); return () => window.removeEventListener('beforeunload', warn); }, [pending]);
}
type Method = 'CASH' | 'TRANSFER' | 'DEBIT' | 'CREDIT' | 'QR';
type Customer = { id: string; personId: string; name: string; creditEnabled: boolean; discountPercent: string };
type Account = { id: string; name: string; code: string; kind: string; methods: Method[] };
type Shift = { id: string; accountId: string; accountName?: string; status: string };
type Product = { id: string; code: string; name: string; unit: 'UNIT' | 'KG' | 'PENDING'; price: string | null; sourceStock: string | null };
type CartLine = { product: Product; quantity: string; discount: string };
type PaymentRow = { key: string; method: Method; accountId: string; amount: string; reference: string; installments: string };
type Component = { method: Method; accountId: string; amount: string; reference?: string; installments?: number };
type SaleInput = { customerId?: string; lines: { skuId: string; quantity: string; manualDiscountPercent?: string }[]; payments: Component[] };
type Quote = { quoteHash: string; subtotal: string; roundingAdjustment: string; total: string; paid: string; pending: string; overpaid: string; cashDiscountEligible: boolean; lines: { skuId: string; name: string; unit: 'UNIT' | 'KG'; quantity: string; unitPrice: string; discountPercent: string; discountAmount: string; netAmount: string; stockAvailable: string; stockAfter: string; negativeStock: boolean; discountSource: string }[] };
type Sale = { id: string; number: string; total: string; paid: string; pending: string; customerName?: string | null };
type Collectible = { id: string; number: string; customerId: string | null; name: string | null; amount: string; pending: string };
type CollectiblesPage = { collectibles: Collectible[]; hasMore?: boolean; nextCursor?: string | null };
const methods: Record<Method, string> = { CASH: 'Efectivo', TRANSFER: 'Transferencia', DEBIT: 'Débito', CREDIT: 'Crédito', QR: 'QR' };
const decimal = (value: string) => value.trim().replace(',', '.');
function money(value: string | null | undefined) {
  if (value == null) return 'Sin dato';
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value);
  if (!match) return value;
  const integer = match[2]!.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `ARS ${match[1]}${integer},${(match[3] ?? '').padEnd(2, '0')}`;
}
function cents(value: string): bigint | null {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(decimal(value));
  return match ? BigInt(match[1]!) * 100n + BigInt((match[2] ?? '').padEnd(2, '0')) : null;
}
function fromCents(value: bigint): string { return `${value / 100n}.${String(value % 100n).padStart(2, '0')}`; }
function operationError(error: unknown) {
  return errorMessage(error);
}
function paymentComponents(rows: PaymentRow[]): Component[] {
  return rows.map(row => ({ method: row.method, accountId: row.accountId, amount: decimal(row.amount), ...(row.reference.trim() ? { reference: row.reference.trim() } : {}), ...(row.method === 'CREDIT' && row.installments ? { installments: parseInt(row.installments, 10) } : {}) }));
}
function newPayment(accounts: Account[], shift: Shift | null): PaymentRow {
  const cash = accounts.find(account => account.id === shift?.accountId && account.methods.includes('CASH'));
  return { key: crypto.randomUUID(), method: 'CASH', accountId: cash?.id ?? '', amount: '', reference: '', installments: '' };
}

function CustomerPicker({ selected, onChange, disabled, onError, allowAnonymous = true }: { selected: Customer | null; onChange: (customer: Customer | null) => void; disabled: boolean; onError: (error: unknown) => void; allowAnonymous?: boolean }) {
  const [search, setSearch] = useState(''); const [customers, setCustomers] = useState<Customer[]>([]); const [busy, setBusy] = useState(false); const [searched, setSearched] = useState(false);
  async function find(event: FormEvent) {
    event.preventDefault(); setBusy(true);
    try { const response = await request<{ customers: Customer[] }>(`/commerce/customers?q=${encodeURIComponent(search.trim())}`); setCustomers(response.customers); setSearched(true); }
    catch (error) { onError(error); } finally { setBusy(false); }
  }
  return <section className="form-panel commerce-customer"><h2>Cliente</h2>{selected ? <div className="commerce-selected"><p><strong>{selected.name}</strong><small>{selected.creditEnabled ? 'Cuenta corriente habilitada' : 'Solo ventas completamente pagadas'} · Lista: {selected.discountPercent}%</small></p><button type="button" className="secondary-button" disabled={disabled} onClick={() => { onChange(null); setCustomers([]); setSearched(false); }}>Cambiar cliente</button></div> : <><p className="form-description">{allowAnonymous ? 'Sin seleccionar cliente, la venta será a consumidor final y debe cobrarse completa.' : 'Buscá el cliente para recuperar sus comprobantes pendientes.'}</p><form className="commerce-search" onSubmit={event => void find(event)}><div><label htmlFor={allowAnonymous ? 'sale-customer-search' : 'collection-customer-search'}>Buscar cliente</label><input id={allowAnonymous ? 'sale-customer-search' : 'collection-customer-search'} value={search} onChange={event => setSearch(event.target.value)} maxLength={100} disabled={disabled || busy} /></div><button className="secondary-button" disabled={disabled || busy}>{busy ? 'Buscando…' : 'Buscar cliente'}</button></form>{searched && !customers.length && <p role="status">No encontramos clientes.</p>}{!!customers.length && <ul className="commerce-results">{customers.map(customer => <li key={customer.id}><span>{customer.name}<small>{customer.creditEnabled ? 'Cuenta corriente habilitada' : 'Sin cuenta corriente'}</small></span><button type="button" className="text-button" disabled={disabled} onClick={() => { onChange(customer); setCustomers([]); }}>Seleccionar</button></li>)}</ul>}</>}</section>;
}

function PaymentEditor({ rows, accounts, shift, onChange, disabled, fillAmount }: { rows: PaymentRow[]; accounts: Account[]; shift: Shift | null; onChange: (rows: PaymentRow[]) => void; disabled: boolean; fillAmount?: string }) {
  function update(key: string, change: Partial<PaymentRow>) { onChange(rows.map(row => row.key === key ? { ...row, ...change } : row)); }
  function methodChanged(row: PaymentRow, method: Method) {
    const available = accounts.filter(account => account.methods.includes(method) && (method !== 'CASH' || account.id === shift?.accountId));
    update(row.key, { method, accountId: available.length === 1 ? available[0]!.id : '', installments: '', reference: '' });
  }
  return <><p className="form-description">Podés combinar medios. Tarjeta y QR se registran como fondos pendientes de Payway, sin acreditar otra vez una venta. No se procesan cargos en la tarjeta desde esta pantalla.</p>{rows.map((row, index) => <fieldset key={row.key} disabled={disabled} className="commerce-payment-row"><legend>Medio de pago {index + 1}</legend><div className="commerce-fields"><div><label htmlFor={`method-${row.key}`}>Medio</label><select id={`method-${row.key}`} value={row.method} onChange={event => methodChanged(row, event.target.value as Method)}>{Object.entries(methods).map(([method, label]) => <option key={method} value={method}>{label}</option>)}</select></div><div><label htmlFor={`account-${row.key}`}>Cuenta destino</label><select id={`account-${row.key}`} required value={row.accountId} onChange={event => update(row.key, { accountId: event.target.value })}><option value="">Seleccionar cuenta</option>{accounts.filter(account => account.methods.includes(row.method) && (row.method !== 'CASH' || account.id === shift?.accountId)).map(account => <option key={account.id} value={account.id}>{account.name}</option>)}</select></div><div><label htmlFor={`amount-${row.key}`}>Importe</label><input id={`amount-${row.key}`} inputMode="decimal" value={row.amount} onChange={event => update(row.key, { amount: event.target.value })} required pattern="[0-9]+([.,][0-9]{1,2})?" maxLength={18} /></div><div><label htmlFor={`reference-${row.key}`}>Referencia de operación (opcional)</label><input id={`reference-${row.key}`} value={row.reference} onChange={event => update(row.key, { reference: event.target.value })} maxLength={191} /><small className="commerce-note">No ingreses números completos de tarjeta ni códigos de seguridad.</small></div>{row.method === 'CREDIT' && <div><label htmlFor={`installments-${row.key}`}>Cuotas (opcional)</label><input id={`installments-${row.key}`} inputMode="numeric" pattern="[1-9][0-9]*" maxLength={3} value={row.installments} onChange={event => update(row.key, { installments: event.target.value })} /></div>}</div><div className="commerce-row-actions">{fillAmount && rows.length === 1 && <button type="button" className="text-button" onClick={() => update(row.key, { amount: fillAmount })}>Usar total calculado: {money(fillAmount)}</button>}<button type="button" className="text-button" onClick={() => onChange(rows.filter(payment => payment.key !== row.key))}>Quitar medio</button></div></fieldset>)}<button type="button" className="secondary-button" disabled={disabled || rows.length >= 10} onClick={() => onChange([...rows, newPayment(accounts, shift)])}>Agregar medio de pago</button></>;
}

function CashDiscountPolicy({ session, disabled, onError, onBusyChange, onPolicyChange }: { session: Session; disabled: boolean; onError: (error: unknown) => void; onBusyChange: (busy: boolean) => void; onPolicyChange: () => void }) {
  const [value, setValue] = useState(''); const [current, setCurrent] = useState<string | null>(null); const [reason, setReason] = useState(''); const [loading, setLoading] = useState(true); const [saving, setSaving] = useState(false); const [error, setError] = useState(''); const [notice, setNotice] = useState(''); const [refresh, setRefresh] = useState(0);
  const reportError = useRef(onError); reportError.current = onError;
  useEffect(() => {
    let active = true; const controller = new AbortController(); setLoading(true); setError('');
    void request<{ cashDiscountPercent: string }>('/commerce/policy', { signal: controller.signal }).then(data => { if (active) { setCurrent(data.cashDiscountPercent); setValue(data.cashDiscountPercent); } }).catch(failure => { if (active) { reportError.current(failure); setError(errorMessage(failure)); } }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; controller.abort(); };
  }, [refresh]);
  async function save(event: FormEvent) {
    event.preventDefault(); setError(''); setNotice(''); const percent = decimal(value); const note = reason.trim();
    const match = /^(\d{1,3})(?:\.(\d{1,6}))?$/.exec(percent);
    if (!match || BigInt(match[1]!) > 100n || (BigInt(match[1]!) === 100n && BigInt(match[2] ?? '0') !== 0n)) { setError('Ingresá un porcentaje entre 0 y 100, con hasta seis decimales.'); return; }
    if (note.length < 3) { setError('Ingresá un motivo de al menos tres caracteres.'); return; }
    setSaving(true); onBusyChange(true); onPolicyChange();
    try {
      const result = await request<{ cashDiscountPercent: string }>('/commerce/policy', { method: 'PATCH', csrfToken: session.csrfToken, body: { cashDiscountPercent: percent, reason: note } });
      setCurrent(result.cashDiscountPercent); setValue(result.cashDiscountPercent); setReason(''); setNotice('Regla guardada. Volvé a calcular cualquier venta que estuvieras preparando.');
    } catch (failure) { reportError.current(failure); setError(errorMessage(failure)); }
    finally { setSaving(false); onBusyChange(false); }
  }
  return <details className="form-panel commerce-policy"><summary>Descuento por pago completo en efectivo/transferencia</summary><p className="form-description">Regla vigente: {current === null ? 'pendiente de consulta' : `${current}%`}. Cero significa sin descuento por medio de pago. Se compara con los demás descuentos elegibles; no se acumula. Solo participa cuando el pago completo usa efectivo y/o transferencia.</p>{error && <p className="error-message" role="alert">{error}</p>}{notice && <p className="message" role="status">{notice}</p>}<form onSubmit={event => void save(event)} aria-busy={saving}><fieldset disabled={disabled || loading || saving}><div className="commerce-fields"><div><label htmlFor="cash-discount-policy">Porcentaje por pago completo</label><input id="cash-discount-policy" inputMode="decimal" pattern="[0-9]+([.,][0-9]{1,6})?" maxLength={10} value={value} onChange={event => setValue(event.target.value)} required /></div><div><label htmlFor="cash-discount-reason">Motivo del cambio de descuento</label><input id="cash-discount-reason" minLength={3} maxLength={255} value={reason} onChange={event => setReason(event.target.value)} required /></div></div><button className="secondary-button" type="submit">{saving ? 'Guardando regla…' : 'Guardar regla de descuento'}</button><button className="text-button" type="button" onClick={() => setRefresh(previous => previous + 1)}>Actualizar regla</button></fieldset></form></details>;
}

function useCommerceContext(onExpired: Props['onExpired']) {
  const [accounts, setAccounts] = useState<Account[]>([]); const [shift, setShift] = useState<Shift | null>(null); const [loading, setLoading] = useState(true); const [error, setError] = useState(''); const [refresh, setRefresh] = useState(0);
  const expired = useRef(onExpired); expired.current = onExpired;
  useEffect(() => {
    let active = true; const controller = new AbortController(); setLoading(true); setError('');
    void Promise.all([request<{ accounts: Account[] }>('/commerce/options', { signal: controller.signal }), request<{ shift: Shift | null }>('/cash/shifts/current', { signal: controller.signal })]).then(([options, current]) => { if (active) { setAccounts(options.accounts); setShift(current.shift); } }).catch(failure => { if (active) { expired.current(failure); setError(operationError(failure)); } }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; controller.abort(); };
  }, [refresh]);
  return { accounts, shift, loading, error, reload: () => setRefresh(value => value + 1) };
}
function ContextStatus({ context, disabled }: { context: ReturnType<typeof useCommerceContext>; disabled: boolean }) {
  return <div className="commerce-context"><p>{context.loading ? 'Comprobando turno y cuentas…' : context.shift ? `Turno abierto${context.shift.accountName ? ` · ${context.shift.accountName}` : ''}` : 'Necesitás abrir tu turno desde Caja y turnos antes de confirmar operaciones.'}</p><button type="button" className="text-button" disabled={disabled || context.loading} onClick={context.reload}>Actualizar turno y cuentas</button>{context.error && <p className="error-message" role="alert">{context.error}</p>}{!context.loading && !context.accounts.length && <p className="message">Administración debe configurar e inicializar las cuentas antes de registrar cobros.</p>}</div>;
}

export function Sales({ session, onExpired, onPendingChange }: Props) {
  const context = useCommerceContext(onExpired);
  const [customer, setCustomer] = useState<Customer | null>(null); const [productSearch, setProductSearch] = useState(''); const [products, setProducts] = useState<Product[]>([]); const [searchBusy, setSearchBusy] = useState(false); const [searched, setSearched] = useState(false);
  const [lines, setLines] = useState<CartLine[]>([]); const [payments, setPayments] = useState<PaymentRow[]>([]); const [error, setError] = useState(''); const [notice, setNotice] = useState(''); const [busy, setBusy] = useState(false); const [uncertain, setUncertain] = useState(false); const [policyBusy, setPolicyBusy] = useState(false);
  const [review, setReview] = useState<{ input: SaleInput; quote: Quote } | null>(null); const [lastSale, setLastSale] = useState<Sale | null>(null); const [calculatedTotal, setCalculatedTotal] = useState<string | null>(null); const operationKey = useRef('');
  const [correctionPending,setCorrectionPending]=useState(false);
  const locked = busy || uncertain || policyBusy || correctionPending;
  usePendingOperation(locked, onPendingChange);
  function fail(failure: unknown) { onExpired(failure); setError(operationError(failure)); }
  function change(clearAmount = false) { setReview(null); operationKey.current = ''; setError(''); setNotice(''); if (clearAmount) setCalculatedTotal(null); }
  function customerChanged(value: Customer | null) { change(true); setCustomer(value); }
  function paymentsChanged(value: PaymentRow[]) { change(); setPayments(value); }
  async function findProducts(event: FormEvent) {
    event.preventDefault(); setSearchBusy(true); setError('');
    try { const result = await request<{ products: Product[] }>(`/products?q=${encodeURIComponent(productSearch.trim())}&page=1&pageSize=20`); setProducts(result.products); setSearched(true); }
    catch (failure) { fail(failure); } finally { setSearchBusy(false); }
  }
  function add(product: Product) { change(true); setLines(previous => [...previous, { product, quantity: product.unit === 'KG' ? '' : '1', discount: '0' }]); }
  function updateLine(id: string, values: Partial<CartLine>) { change(true); setLines(previous => previous.map(line => line.product.id === id ? { ...line, ...values } : line)); }
  async function quote(event?: FormEvent, withoutPayment = false) {
    event?.preventDefault(); setBusy(true); setError(''); setNotice(''); setReview(null); operationKey.current = '';
    const input: SaleInput = { ...(customer ? { customerId: customer.id } : {}), lines: lines.map(line => ({ skuId: line.product.id, quantity: decimal(line.quantity), manualDiscountPercent: decimal(line.discount || '0') })), payments: withoutPayment ? [] : paymentComponents(payments) };
    try {
      const result = await request<Quote>('/sales/quote', { method: 'POST', csrfToken: session.csrfToken, body: input });
      setCalculatedTotal(result.total);
      if (withoutPayment) { setNotice('Importe calculado sin cobro. Completá los medios de pago y usá Calcular y revisar venta antes de confirmar.'); }
      else { setReview({ input, quote: result }); operationKey.current = crypto.randomUUID(); }
    }
    catch (failure) { fail(failure); } finally { setBusy(false); }
  }
  async function confirm() {
    if (!review || !context.shift) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const response = await request<{ sale: Sale }>('/sales', { method: 'POST', csrfToken: session.csrfToken, body: { ...review.input, quoteHash: review.quote.quoteHash, shiftId: context.shift.id, idempotencyKey: operationKey.current } });
      setLastSale(response.sale); setCalculatedTotal(null); setLines([]); setPayments([]); setReview(null); setCustomer(null); setProducts([]); setSearched(false); operationKey.current = ''; setUncertain(false); setNotice(`Venta ${response.sale.number} confirmada.`);
    } catch (failure) {
      if (failure instanceof ApiError && (failure.status === 0 || failure.status >= 500)) { setUncertain(true); setError('No recibimos la confirmación. No armes otra venta ni recargues la página: reintentá la misma confirmación para recuperar su resultado sin duplicarla.'); }
      else { setUncertain(false); fail(failure); if (!(failure instanceof ApiError && failure.status === 401)) { setReview(null); operationKey.current = ''; } }
    } finally { setBusy(false); }
  }
  const overpaid = review ? cents(review.quote.overpaid) ?? 0n : 0n;
  const owing = review ? cents(review.quote.pending) ?? 0n : 0n;
  const mayConfirm = !!review && !!context.shift && overpaid === 0n && (owing === 0n || !!customer?.creditEnabled);
  return <>
    <div className="page-heading"><p className="eyebrow">MOSTRADOR</p><h1>Nueva venta</h1><p>Prepará los productos, revisá el cálculo y confirmá una sola vez.</p></div>
    <ContextStatus context={context} disabled={locked} />
    {session.permissions.includes('commerce.manage') && <CashDiscountPolicy session={session} disabled={locked} onError={fail} onBusyChange={setPolicyBusy} onPolicyChange={() => change(true)} />}
    {error && <p className="error-message" role="alert">{error}</p>}{notice && <p className="message" role="status">{notice}</p>}
    {lastSale && <section className="form-panel commerce-success"><h2>Última venta confirmada</h2><p><strong>{lastSale.number}</strong> · Total {money(lastSale.total)} · Cobrado {money(lastSale.paid)} · Pendiente {money(lastSale.pending)}</p><p>Este comprobante ya quedó registrado. No vuelvas a cargarlo para corregirlo.</p></section>}
    <FinancialCorrections session={session} onExpired={onExpired} onPendingChange={setCorrectionPending} kind="sale" disabled={busy||uncertain||policyBusy} />
    <CustomerPicker selected={customer} onChange={customerChanged} disabled={locked} onError={fail} />
    <section className="form-panel"><h2>Agregar productos</h2><form className="commerce-search" onSubmit={event => void findProducts(event)}><div><label htmlFor="sale-product-search">Buscar producto o código</label><input id="sale-product-search" value={productSearch} maxLength={100} disabled={locked || searchBusy} onChange={event => setProductSearch(event.target.value)} /></div><button className="secondary-button" disabled={locked || searchBusy}>{searchBusy ? 'Buscando…' : 'Buscar productos'}</button></form>{searched && !products.length && <p role="status">No encontramos productos.</p>}{!!products.length && <ul className="commerce-results">{products.map(product => <li key={product.id}><span><strong>{product.name}</strong><small>Código {product.code} · {product.unit === 'KG' ? 'Granel (kg)' : product.unit === 'UNIT' ? 'Unidad' : 'Modalidad pendiente'} · {money(product.price)}</small></span><button type="button" className="text-button" disabled={locked || product.unit === 'PENDING' || lines.some(line => line.product.id === product.id) || product.price === null} onClick={() => add(product)}>{lines.some(line => line.product.id === product.id) ? 'Agregado' : 'Agregar'}</button></li>)}</ul>}</section>
    <form onSubmit={event => void quote(event)}>
      <section className="form-panel"><h2>Detalle de la venta</h2>{!lines.length ? <p>Agregá al menos un producto.</p> : <div className="table-scroll"><table className="commerce-cart"><caption className="sr-only">Productos de la venta</caption><thead><tr><th scope="col">Producto</th><th scope="col">Cantidad</th><th scope="col">Descuento especial</th><th scope="col">Acción</th></tr></thead><tbody>{lines.map(line => <tr key={line.product.id}><td>{line.product.name}<small>{line.product.unit === 'KG' ? 'Kilogramos; tres decimales' : 'Cantidad entera por unidad'}</small></td><td><label className="sr-only" htmlFor={`quantity-${line.product.id}`}>Cantidad de {line.product.name}</label><input id={`quantity-${line.product.id}`} inputMode="decimal" required pattern={line.product.unit === 'KG' ? '[0-9]+([.,][0-9]{1,3})?' : '[0-9]+'} value={line.quantity} disabled={locked} onChange={event => updateLine(line.product.id, { quantity: event.target.value })} maxLength={18} /></td><td><label className="sr-only" htmlFor={`discount-${line.product.id}`}>Porcentaje de descuento de {line.product.name}</label><input id={`discount-${line.product.id}`} inputMode="decimal" pattern="[0-9]+([.,][0-9]{1,6})?" value={line.discount} disabled={locked} onChange={event => updateLine(line.product.id, { discount: event.target.value })} maxLength={10} /><small>Porcentaje; se usa el mayor elegible, sin acumular.</small></td><td><button type="button" className="text-button" disabled={locked} onClick={() => { change(true); setLines(previous => previous.filter(item => item.product.id !== line.product.id)); }}>Quitar</button></td></tr>)}</tbody></table></div>}</section>
      <section className="form-panel"><h2>Cobro inmediato</h2><p className="form-description">Sin medios de pago, la venta quedará en cuenta corriente únicamente si el cliente está habilitado. Podés calcular primero sin cobro para conocer el importe.</p><button type="button" className="secondary-button" disabled={locked || !lines.length} onClick={() => void quote(undefined, true)}>Calcular importe sin cobro</button>{!review && calculatedTotal && <p className="commerce-note">Último total calculado: {money(calculatedTotal)}. Sirve para completar el cobro; calculá y revisá nuevamente antes de confirmar.</p>}<PaymentEditor rows={payments} accounts={context.accounts} shift={context.shift} onChange={paymentsChanged} disabled={locked} fillAmount={review?.quote.total ?? calculatedTotal ?? undefined} /><p className="commerce-note">El descuento por efectivo/transferencia exige que todo el pago use esos medios. Si cambia el total al calcular, ajustá el cobro y volvé a calcular.</p></section>
      <button className="primary-button" type="submit" disabled={locked || !lines.length}>{busy ? 'Calculando…' : 'Calcular y revisar venta'}</button>
    </form>
    {review && <section className="form-panel commerce-review"><h2>Revisar antes de confirmar</h2><div className="table-scroll"><table><caption className="sr-only">Cálculo de la venta</caption><thead><tr><th scope="col">Producto</th><th scope="col">Cantidad</th><th scope="col">Precio</th><th scope="col">Descuento</th><th scope="col">Importe</th></tr></thead><tbody>{review.quote.lines.map(line => <tr key={line.skuId}><td>{line.name}{line.negativeStock && <small className="commerce-warning">Quedará stock negativo: {line.stockAfter}. Permitido en esta etapa.</small>}</td><td>{line.quantity} {line.unit === 'KG' ? 'kg' : 'un.'}</td><td>{money(line.unitPrice)}</td><td>{line.discountPercent}%</td><td>{money(line.netAmount)}</td></tr>)}</tbody></table></div><dl className="commerce-totals"><div><dt>Subtotal después de descuentos</dt><dd>{money(review.quote.subtotal)}</dd></div><div><dt>Ajuste de redondeo final</dt><dd>{money(review.quote.roundingAdjustment)}</dd></div><div className="commerce-total"><dt>Total</dt><dd>{money(review.quote.total)}</dd></div><div><dt>Cobro</dt><dd>{money(review.quote.paid)}</dd></div><div><dt>Saldo pendiente</dt><dd>{money(review.quote.pending)}</dd></div></dl>{overpaid > 0n && <p className="error-message">El cobro supera el total en {money(review.quote.overpaid)}. Ajustá los importes; no se permiten sobrantes.</p>}{owing > 0n && !customer?.creditEnabled && <p className="error-message">Elegí un cliente con cuenta corriente habilitada o completá el pago antes de confirmar.</p>}<p>{review.quote.cashDiscountEligible ? 'La condición de efectivo/transferencia participa entre los descuentos elegibles.' : 'No se aplicó una condición de descuento por medio de pago.'}</p><button type="button" className="primary-button" disabled={busy || !mayConfirm} onClick={() => void confirm()}>{busy ? 'Confirmando…' : uncertain ? 'Reintentar la misma confirmación' : 'Confirmar venta'}</button></section>}
  </>;
}

export function Collections({ session, onExpired, onPendingChange }: Props) {
  const context = useCommerceContext(onExpired); const [customer, setCustomer] = useState<Customer | null>(null); const [number, setNumber] = useState(''); const [collectibles, setCollectibles] = useState<Collectible[]>([]); const [amounts, setAmounts] = useState<Record<string, string>>({}); const [components, setComponents] = useState<PaymentRow[]>([]);
  const [loading, setLoading] = useState(false); const [moreLoading, setMoreLoading] = useState(false); const [nextCursor, setNextCursor] = useState<string | null>(null); const [busy, setBusy] = useState(false); const [uncertain, setUncertain] = useState(false); const [error, setError] = useState(''); const [notice, setNotice] = useState(''); const [searched, setSearched] = useState(false);
  const [review, setReview] = useState<{ customerId?: string; components: Component[]; allocations: { collectibleId: string; amount: string }[]; total: string } | null>(null); const operationKey = useRef('');
  const [correctionPending,setCorrectionPending]=useState(false);
  const locked = busy || uncertain || correctionPending;
  usePendingOperation(locked, onPendingChange);
  function fail(failure: unknown) { onExpired(failure); setError(operationError(failure)); }
  function change() { setReview(null); operationKey.current = ''; setError(''); setNotice(''); }
  function chooseCustomer(value: Customer | null) { change(); setCustomer(value); setNumber(''); setCollectibles([]); setAmounts({}); setComponents([]); setSearched(false); setNextCursor(null); }
  async function find(event: FormEvent) {
    event.preventDefault(); setLoading(true); change(); setCollectibles([]); setAmounts({}); setNextCursor(null);
    const params = customer ? new URLSearchParams({ customerId: customer.id }) : new URLSearchParams({ number: number.trim() });
    try { const result = await request<CollectiblesPage>(`/collections?${params}`); setCollectibles(result.collectibles); setNextCursor(result.hasMore ? result.nextCursor ?? null : null); setSearched(true); }
    catch (failure) { fail(failure); } finally { setLoading(false); }
  }
  async function loadMore() {
    if (!nextCursor || loading || moreLoading || locked) return;
    setMoreLoading(true); change();
    const params = customer ? new URLSearchParams({ customerId: customer.id, afterId: nextCursor }) : new URLSearchParams({ number: number.trim(), afterId: nextCursor });
    try {
      const result = await request<CollectiblesPage>(`/collections?${params}`);
      setCollectibles(previous => { const known = new Set(previous.map(item => item.id)); return [...previous, ...result.collectibles.filter(item => !known.has(item.id))]; });
      setNextCursor(result.hasMore ? result.nextCursor ?? null : null);
    } catch (failure) { fail(failure); } finally { setMoreLoading(false); }
  }
  function prepare(event: FormEvent) {
    event.preventDefault(); setError('');
    const allocations = collectibles.filter(item => !!amounts[item.id]?.trim()).map(item => ({ collectibleId: item.id, amount: decimal(amounts[item.id]!) }));
    if (allocations.length > 200) { setError('Podés aplicar hasta 200 comprobantes por cobro. Separá el resto en otra operación.'); return; }
    if (!allocations.length || !components.length) { setError('Seleccioná al menos un comprobante y un medio de pago.'); return; }
    let assigned = 0n, received = 0n;
    for (const allocation of allocations) { const value = cents(allocation.amount); const pending = cents(collectibles.find(item => item.id === allocation.collectibleId)!.pending); if (value === null || value <= 0n || pending === null || value > pending) { setError('Cada aplicación debe ser positiva y no superar el saldo del comprobante.'); return; } assigned += value; }
    for (const component of components) { const value = cents(component.amount); if (value === null || value <= 0n || !component.accountId) { setError('Completá una cuenta y un importe positivo para cada medio de pago.'); return; } received += value; }
    if (assigned !== received) { setError('El total de medios de pago debe coincidir exactamente con lo aplicado a los comprobantes.'); return; }
    const targets = collectibles.filter(item => allocations.some(allocation => allocation.collectibleId === item.id));
    const customerIds = new Set(targets.map(item => item.customerId));
    if (customerIds.size > 1) { setError('Un cobro debe aplicarse a comprobantes del mismo cliente.'); return; }
    const customerId = customer?.id ?? targets[0]?.customerId ?? undefined;
    setReview({ ...(customerId ? { customerId } : {}), components: paymentComponents(components), allocations, total: fromCents(received) }); operationKey.current = crypto.randomUUID();
  }
  async function confirm() {
    if (!review || !context.shift) return;
    setBusy(true); setError('');
    try {
      await request('/payments', { method: 'POST', csrfToken: session.csrfToken, body: { ...(review.customerId ? { customerId: review.customerId } : {}), shiftId: context.shift.id, idempotencyKey: operationKey.current, components: review.components, allocations: review.allocations } });
      setNotice(`Cobro de ${money(review.total)} registrado y aplicado.`); setReview(null); setComponents([]); setCollectibles([]); setAmounts({}); setSearched(false); setNextCursor(null); setUncertain(false); operationKey.current = '';
    } catch (failure) {
      if (failure instanceof ApiError && (failure.status === 0 || failure.status >= 500)) { setUncertain(true); setError('No recibimos la confirmación. No vuelvas a cargar el cobro ni recargues la página: reintentá esta misma confirmación para recuperar el resultado sin duplicarlo.'); }
      else { setUncertain(false); fail(failure); setReview(null); operationKey.current = ''; }
    } finally { setBusy(false); }
  }
  const selectedTotal = collectibles.reduce((sum, item) => sum + (cents(amounts[item.id] ?? '') ?? 0n), 0n);
  return <>
    <div className="page-heading"><p className="eyebrow">CUENTAS CORRIENTES</p><h1>Nuevo cobro</h1><p>Aplicá un cobro a una o varias ventas del mismo cliente, sin duplicar ingresos.</p></div><ContextStatus context={context} disabled={locked} />{error && <p className="error-message" role="alert">{error}</p>}{notice && <p className="message" role="status">{notice}</p>}
    <FinancialCorrections session={session} onExpired={onExpired} onPendingChange={setCorrectionPending} kind="payment" disabled={busy||uncertain} />
    <CustomerPicker selected={customer} onChange={chooseCustomer} disabled={locked || loading || moreLoading} onError={fail} allowAnonymous={false} />
    <section className="form-panel"><h2>Buscar comprobantes pendientes</h2><form className="commerce-search" onSubmit={event => void find(event)}>{customer ? <p>Consultar pendientes de <strong>{customer.name}</strong>.</p> : <div><label htmlFor="collection-number">Número exacto de comprobante</label><input id="collection-number" required maxLength={60} value={number} onChange={event => { change(); setNumber(event.target.value); setCollectibles([]); setAmounts({}); setComponents([]); setSearched(false); setNextCursor(null); }} disabled={locked || loading || moreLoading} /></div>}<button className="primary-button" disabled={locked || loading || moreLoading || (!customer && !number.trim())}>{loading ? 'Consultando…' : 'Buscar pendientes'}</button></form>{searched && !collectibles.length && <p role="status">No hay comprobantes pendientes para esa consulta.</p>}</section>
    {!!collectibles.length && <div className="commerce-more"><p className="commerce-note">{collectibles.length} comprobantes cargados. Podés aplicar hasta 200 por cobro.{nextCursor ? ' Hay más comprobantes pendientes para esta consulta.' : ''}</p>{nextCursor && <button type="button" className="secondary-button" disabled={locked || loading || moreLoading} onClick={() => void loadMore()}>{moreLoading ? 'Cargando más…' : 'Cargar más pendientes'}</button>}</div>}
    {!!collectibles.length && <form onSubmit={prepare}><section className="form-panel"><h2>Distribuir el cobro</h2><div className="table-scroll"><table className="commerce-allocations"><caption className="sr-only">Comprobantes pendientes y aplicaciones</caption><thead><tr><th scope="col">Comprobante</th><th scope="col">Cliente</th><th scope="col">Saldo</th><th scope="col">Aplicar</th></tr></thead><tbody>{collectibles.map(item => <tr key={item.id}><td>{item.number}</td><td>{item.name ?? 'Consumidor final'}</td><td>{money(item.pending)}</td><td><label className="sr-only" htmlFor={`allocation-${item.id}`}>Importe a aplicar a {item.number}</label><input id={`allocation-${item.id}`} inputMode="decimal" pattern="[0-9]+([.,][0-9]{1,2})?" maxLength={18} value={amounts[item.id] ?? ''} disabled={locked} onChange={event => { change(); setAmounts(previous => ({ ...previous, [item.id]: event.target.value })); }} /><button type="button" className="text-button" disabled={locked} onClick={() => { change(); setAmounts(previous => ({ ...previous, [item.id]: item.pending })); }}>Aplicar saldo completo</button></td></tr>)}</tbody></table></div><p>Total a aplicar: <strong>{money(fromCents(selectedTotal))}</strong></p></section><section className="form-panel"><h2>Medios del cobro</h2><PaymentEditor rows={components} accounts={context.accounts} shift={context.shift} onChange={rows => { change(); setComponents(rows); }} disabled={locked} fillAmount={selectedTotal > 0n ? fromCents(selectedTotal) : undefined} /></section><button type="submit" className="primary-button" disabled={locked || moreLoading || !context.shift}>Revisar cobro</button></form>}
    {review && <section className="form-panel commerce-review"><h2>Confirmar cobro</h2><p>Total recibido y aplicado: <strong>{money(review.total)}</strong>, en {review.allocations.length} comprobante(s).</p><ul>{review.components.map((component, index) => <li key={index}>{methods[component.method]} · {money(component.amount)} · {context.accounts.find(account => account.id === component.accountId)?.name ?? 'Cuenta seleccionada'}</li>)}</ul><p>Los importes y saldos se comprobarán nuevamente en el servidor. No se permiten anticipos ni sobrantes.</p><div className="form-actions"><button className="primary-button" type="button" disabled={busy || !context.shift} onClick={() => void confirm()}>{busy ? 'Registrando…' : uncertain ? 'Reintentar el mismo cobro' : 'Confirmar cobro'}</button><button className="secondary-button" type="button" disabled={locked} onClick={() => { setReview(null); operationKey.current = ''; }}>Volver a editar</button></div></section>}
  </>;
}

// Corrections retain original documents and append compensating movements.
export function FinancialCorrections({ session, onExpired, onPendingChange, kind, disabled=false }: Props & {kind:'sale'|'payment'|'shift';disabled?:boolean}) {
 const [rows,setRows]=useState<{id:string;number?:string;total:string;pending?:string;cancelledAt?:string|null;reversedAt?:string|null;allocations?:{number?:string;amount:string}[]}[]>([]);
 const [target,setTarget]=useState(''),[amount,setAmount]=useState(''),[reason,setReason]=useState(''),[notice,setNotice]=useState(''),[error,setError]=useState('');
 const [busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false),[loading,setLoading]=useState(false),[loaded,setLoaded]=useState(false),[page,setPage]=useState(1),[total,setTotal]=useState(0);
 const retry=useRef<{path:string;body:Record<string,string>}|null>(null);
 usePendingOperation(busy||uncertain,onPendingChange);
 const allowed=session.permissions.includes('sales.correct'),locked=disabled||busy||uncertain;
 async function load(next=page){setLoading(true);setError('');try{const result=await request<{sales?:typeof rows;payments?:typeof rows;total:number}>(`/${kind==='sale'?'sales':'payments'}?page=${next}&pageSize=25`);setRows(result.sales??result.payments??[]);setTotal(result.total);setPage(next);setLoaded(true);}catch(failure){onExpired(failure);setError(errorMessage(failure));}finally{setLoading(false);}}
 async function correct(event:FormEvent){
  event.preventDefault();setBusy(true);setError('');setNotice('');
  try{
   if(!retry.current){
    const body:Record<string,string>={reason:reason.trim(),idempotencyKey:crypto.randomUUID()};
    if(kind!=='sale') {const result=await request<{shift:Shift|null}>('/cash/shifts/current');if(result.shift)body.shiftId=result.shift.id;}
    if(kind==='shift')body.amount=decimal(amount);
    const path=kind==='sale'?`/sales/${target}/cancel`:kind==='payment'?`/payments/${target}/reverse`:`/cash/shifts/${target}/corrections`;
    retry.current={path,body};
   }
   await request(retry.current.path,{method:'POST',csrfToken:session.csrfToken,body:retry.current.body});
   retry.current=null;setUncertain(false);setTarget('');setReason('');setAmount('');setNotice('Corrección registrada con motivo y movimientos compensatorios. El comprobante original se conserva.');if(kind!=='shift')await load();
  }catch(failure){
   onExpired(failure);
   if(failure instanceof ApiError&&(failure.status===0||failure.status>=500)){setUncertain(true);setError('No recibimos la confirmación. Reintentá esta misma corrección para recuperar su resultado sin duplicarla.');}
   else{retry.current=null;setUncertain(false);setError(errorMessage(failure));}
  }finally{setBusy(false);}
 }
 if(!allowed)return null;
 const label=kind==='sale'?'ventas':kind==='payment'?'cobros':'turnos cerrados';
 return <section className="form-panel"><h2>Correcciones auditadas de {label}</h2><p>{kind==='sale'?'Para corregir una venta, revertí primero sus cobros, anulala y registrá la venta correcta. La anulación repone el stock y conserva los renglones originales.':kind==='payment'?'La reversión devuelve el importe completo, reabre los saldos aplicados y conserva el cobro original. Para efectivo necesitás tu turno abierto en la misma caja. Los cobros ya acreditados requieren conciliación.':'El ajuste se registra en tu turno abierto de la misma caja y conserva el cierre original. Usá un importe positivo para ingreso o negativo para retiro.'}</p>
 {error&&<p className="error-message" role="alert">{error}</p>}{notice&&<p className="message" role="status">{notice}</p>}
 {kind!=='shift'&&<><button type="button" className="secondary-button" disabled={locked||loading} onClick={()=>void load(1)}>{loading?'Consultando…':`Consultar historial de ${label}`}</button>{loaded&&!rows.length&&<p>No hay comprobantes.</p>}{!!rows.length&&<div className="table-scroll"><table><caption>Historial de {label}; incluye comprobantes corregidos</caption><thead><tr><th>Comprobante</th><th>Total</th><th>Estado</th><th>Acción</th></tr></thead><tbody>{rows.map(row=><tr key={row.id}><td>{row.number??`Cobro ${row.id}`}{row.allocations?.map((a,index)=><small key={index}>{a.number??'Comprobante'} · {money(a.amount)}</small>)}</td><td>{money(row.total)}</td><td>{row.cancelledAt?'Anulada':row.reversedAt?'Revertido':'Vigente'}</td><td><button type="button" className="text-button" disabled={locked||!!row.cancelledAt||!!row.reversedAt} onClick={()=>{setTarget(row.id);setReason('');setError('');setNotice('');}}>{kind==='sale'?'Anular':'Revertir'}</button></td></tr>)}</tbody></table><div className="form-actions"><button type="button" disabled={locked||loading||page<=1} onClick={()=>void load(page-1)}>Anterior</button><span>Página {page}</span><button type="button" disabled={locked||loading||page*25>=total} onClick={()=>void load(page+1)}>Siguiente</button></div></div>}</>}
 {(target||kind==='shift')&&<form onSubmit={event=>void correct(event)}><h3>{kind==='sale'?'Anular venta':kind==='payment'?'Revertir cobro':'Corregir turno cerrado'}{kind!=='shift'?` ${target}`:''}</h3>{kind==='shift'&&<><label htmlFor="correction-shift-target">Identificador del turno cerrado</label><input id="correction-shift-target" required pattern="[1-9][0-9]*" value={target} disabled={locked} onChange={event=>setTarget(event.target.value)}/><label htmlFor="correction-shift-amount">Importe de la corrección</label><input id="correction-shift-amount" required inputMode="decimal" pattern="-?[0-9]+([.,][0-9]{1,2})?" value={amount} disabled={locked} onChange={event=>setAmount(event.target.value)}/></>}
 <label htmlFor={`correction-${kind}-reason`}>Motivo de la corrección</label><input id={`correction-${kind}-reason`} required minLength={3} maxLength={255} value={reason} disabled={locked} onChange={event=>setReason(event.target.value)}/><div className="form-actions"><button className="primary-button" disabled={busy||disabled} type="submit">{busy?'Registrando…':uncertain?'Reintentar la misma corrección':'Confirmar corrección'}</button>{kind!=='shift'&&<button className="secondary-button" type="button" disabled={locked} onClick={()=>setTarget('')}>Cancelar</button>}</div></form>}
 </section>;
}
