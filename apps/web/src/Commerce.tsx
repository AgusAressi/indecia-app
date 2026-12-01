import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError, errorMessage, request, type Session } from './api';
import './commerce.css';
import { CreditCard, Info, Plus, RefreshCw, ShoppingCart, Trash2, TriangleAlert } from 'lucide-react';
import { Alert, Badge, Button, Card, Checkbox, Modal, ModuleHeader, SidePanel } from './ui';
import { offerTicketEmail, saleConfirmBody, ticketEmailChoice } from './features/sales/ticketEmail';
import { CREDIT_SUSPENDED_TEXT, creditLabel, creditLimitNotice, creditSuspended, creditUsable, type SaleCustomer } from './features/sales/customerCredit';
import { addCartProduct, canSellProduct, saleDiscountSummary, lookupBarcode, previewPaymentsReady, validCart, type Product, type CartLine, type SaleInput, type Quote } from './features/sales/newSale';
import { useSalePreview } from './features/sales/useSalePreview';
import { decimal, noAmount, onAccountMode, paymentComponents, type Component, type Method, type PaymentRow } from './features/sales/paymentRows';
import { useSaleSuggestions } from './features/sales/useSaleSuggestions';
import { businessToday, displayCents, displayTotals, salesDate, shiftPeriod, showRounding } from './features/sales/salesPresentation';
import { manualDiscountUsed, paymentRuleText, saleDateAllowed, saleDateRange, saleDateReasonRequired, validReason } from './features/sales/saleRules';
import './sale-editor.css';
import { SaleTicketScreen, type Ticket } from './features/sales/SaleTicket';
import { sendTracked } from './pendingOperation';
import { PendingRecoveryNotice, usePendingRecovery } from './features/pending/PendingRecovery';
import { quoteLineNotes } from './features/lots/lots';
import { cashShortfall, nextConfirmation, noDifferencesMessage, quoteChanges, withTenderedProbe, type QuoteChanges } from './features/sales/quoteChanges';
import './features/lots/lots.css';

type Props = { session: Session; onExpired: (error: unknown) => void; onPendingChange?: (pending: boolean) => void };
function usePendingOperation(pending: boolean, notify?: (pending: boolean) => void) {
  useEffect(() => { notify?.(pending); return () => notify?.(false); }, [pending, notify]);
  useEffect(() => { if (!pending) return; const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; }; window.addEventListener('beforeunload', warn); return () => window.removeEventListener('beforeunload', warn); }, [pending]);
}
/** F1.6 y F3.1: `emailHint` y `documentHint` llegan enmascarados; el correo y el documento no llegan a la pantalla. */
type Customer = SaleCustomer;
type Account = { id: string; name: string; code: string; kind: string; methods: Method[] };
// F1.2: turno de la caja (compartido). En cierre no se acepta efectivo (RT-29).
type Shift = { id: string; accountId: string; accountName?: string; status: string; openedAt?: string; openedBy?: { name: string }; closingStartedBy?: { name: string } | null };
type SaleResponse = { sale: { id: string; number: string }; ticket?: Ticket | null; payment?: { change?: string } | null };
type PaymentResponse = { payment?: { change?: string } };
type QuotedPayment = { amount: string; tendered: string | null; change: string | null };
type Collectible = { id: string; number: string; customerId: string | null; name: string | null; amount: string; pending: string };
type CollectiblesPage = { collectibles: Collectible[]; hasMore?: boolean; nextCursor?: string | null };
const methods: Record<Method, string> = { CASH: 'Efectivo', TRANSFER: 'Transferencia', DEBIT: 'Débito', CREDIT: 'Crédito', QR: 'QR' };
function money(value: string | null | undefined) {
  if (value == null) return 'Sin dato';
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value);
  if (!match) return value;
  const integer = match[2]!.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `$ ${match[1]}${integer},${(match[3] ?? '').padEnd(2, '0')}`;
}
function cents(value: string): bigint | null {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(decimal(value));
  return match ? BigInt(match[1]!) * 100n + BigInt((match[2] ?? '').padEnd(2, '0')) : null;
}
function fromCents(value: bigint): string { return `${value / 100n}.${String(value % 100n).padStart(2, '0')}`; }
function operationError(error: unknown) {
  return errorMessage(error);
}
function newPayment(accounts: Account[], shift: Shift | null): PaymentRow {
  const closing = shift?.status === 'CLOSING';
  const cash = closing ? undefined : accounts.find(account => account.id === shift?.accountId && account.methods.includes('CASH'));
  return { key: crypto.randomUUID(), method: closing ? 'DEBIT' : 'CASH', accountId: cash?.id ?? '', amount: '', tendered: '', reference: '', installments: '' };
}

function CustomerPicker({ selected, onChange, disabled, onError, allowAnonymous = true, embedded = false }: { selected: Customer | null; onChange: (customer: Customer | null) => void; disabled: boolean; onError: (error: unknown) => void; allowAnonymous?: boolean; embedded?: boolean }) {
  const [search, setSearch] = useState(''); const [customers, setCustomers] = useState<Customer[]>([]); const [busy, setBusy] = useState(false); const [searched, setSearched] = useState(false);
  const suggestions = useSaleSuggestions<Customer>(search, embedded && !selected && !disabled, '/commerce/customers', 'customers', onError);
  const Heading = embedded ? 'h3' : 'h2';
  async function find(event: FormEvent) {
    event.preventDefault(); setBusy(true);
    try { const response = await request<{ customers: Customer[] }>(`/commerce/customers?q=${encodeURIComponent(search.trim())}`); setCustomers(response.customers); setSearched(true); }
    catch (error) { onError(error); } finally { setBusy(false); }
  }
  return <section className={embedded ? "commerce-customer sale-customer-embedded" : "form-panel commerce-customer"}><Heading>Cliente</Heading>{selected ? <div className="commerce-selected"><p><strong>{selected.name}</strong>{selected.documentHint && <small>DNI {selected.documentHint}</small>}<small>{creditSuspended(selected) ? 'Cuenta corriente suspendida' : selected.creditEnabled ? 'Cuenta corriente habilitada' : 'Solo ventas completamente pagadas'} · Lista: {selected.discountPercent}%</small></p><button type="button" className="secondary-button" disabled={disabled} onClick={() => { onChange(null); setCustomers([]); setSearched(false); }}>Cambiar cliente</button></div> : <><p className="form-description">{allowAnonymous ? 'Sin seleccionar cliente, la venta será a consumidor final y debe cobrarse completa.' : 'Buscá el cliente para recuperar sus comprobantes pendientes.'}</p><form className="commerce-search" onSubmit={event => { if (embedded) event.preventDefault(); else void find(event); }}><div><label htmlFor={allowAnonymous ? 'sale-customer-search' : 'collection-customer-search'}>Buscar cliente (nombre o DNI)</label><input id={allowAnonymous ? 'sale-customer-search' : 'collection-customer-search'} value={search} onChange={event => setSearch(event.target.value)} maxLength={100} disabled={disabled || (!embedded && busy)} /></div>{!embedded && <button className="secondary-button" disabled={disabled || busy}>{busy ? 'Buscando…' : 'Buscar cliente'}</button>}</form>{embedded && <div aria-live="polite">{suggestions.loading && <p className="sale-hint">Buscando clientes…</p>}{suggestions.error && <p className="error-message" role="alert">{suggestions.error}</p>}{suggestions.searched && !suggestions.rows.length && <p>No encontramos clientes.</p>}</div>}{embedded && !!suggestions.rows.length && <ul className="commerce-results" aria-label="Clientes encontrados">{suggestions.rows.map(customer => <li key={customer.id}><span>{customer.name}{customer.documentHint && <small>DNI {customer.documentHint}</small>}<small>{creditLabel(customer)}</small></span><button type="button" className="text-button" disabled={disabled} onClick={() => { onChange(customer); setSearch(''); }}>Seleccionar</button></li>)}</ul>}{!embedded && searched && !customers.length && <p role="status">No encontramos clientes.</p>}{!embedded && !!customers.length && <ul className="commerce-results">{customers.map(customer => <li key={customer.id}><span>{customer.name}{customer.documentHint && <small>DNI {customer.documentHint}</small>}<small>{creditSuspended(customer) ? 'Cuenta corriente suspendida' : customer.creditEnabled ? 'Cuenta corriente habilitada' : 'Sin cuenta corriente'}</small></span><button type="button" className="text-button" disabled={disabled} onClick={() => { onChange(customer); setCustomers([]); }}>Seleccionar</button></li>)}</ul>}</>}</section>;
}

function PaymentEditor({ rows, accounts, shift, onChange, disabled, fillAmount, quoted, creditEnabled = false }: { rows: PaymentRow[]; accounts: Account[]; shift: Shift | null; onChange: (rows: PaymentRow[]) => void; disabled: boolean; fillAmount?: string; quoted?: QuotedPayment[]; creditEnabled?: boolean }) {
  // F1.3: si todo es efectivo, la vendedora carga solo "Entregó" y lo aplicado se completa con lo que falta (sin sobrepago).
  const onlyCash = rows.length > 0 && rows.every(row => row.method === 'CASH');
  // D-44: con cliente con cuenta corriente, el único efectivo puede aplicar menos que el total; el resto queda a cuenta.
  const onAccount = onAccountMode(rows, creditEnabled), autoFill = onlyCash && rows.length === 1 && !onAccount;
  function cashChange(row: PaymentRow, index: number): { text: string; short: boolean } | null {
    const tendered = cents(row.tendered); if (row.method !== 'CASH' || !row.tendered.trim() || tendered === null) return null;
    const server = quoted?.[index]; if (server && server.change !== null && cents(server.amount) !== null) return { text: `Vuelto: ${money(server.change)}`, short: false };
    if (row.amount.trim() && !autoFill) { const manual = cents(row.amount); if (manual === null) return null; return tendered < manual ? { text: 'Lo entregado no alcanza para el importe.', short: true } : { text: `Vuelto: ${money(fromCents(tendered - manual))}`, short: false }; }
    const due = autoFill && fillAmount ? cents(fillAmount) : null; if (due === null) return null;
    // Decisión de Agus: con solo "Entregó", tiene que cubrir lo que falta; la deuda no sale de un efectivo corto.
    return tendered >= due ? { text: `Vuelto: ${money(fromCents(tendered - due))}`, short: false } : { text: `Lo entregado no alcanza: faltan ${money(fromCents(due - tendered))}.`, short: true };
  }
  function update(key: string, change: Partial<PaymentRow>) { onChange(rows.map(row => row.key === key ? { ...row, ...change } : row)); }
  function methodChanged(row: PaymentRow, method: Method) {
    const available = accounts.filter(account => account.methods.includes(method) && (method !== 'CASH' || (account.id === shift?.accountId && shift?.status !== 'CLOSING')));
    update(row.key, { method, accountId: available.length === 1 ? available[0]!.id : '', installments: '', reference: '', onAccount: false });
  }
  return <>{shift?.status === 'CLOSING' && <p className="message" role="status">La caja está cerrando: no se aceptan cobros en efectivo hasta que se confirme o se cancele el cierre. Tarjeta, QR y transferencia sí.</p>}<p className="form-description">Podés combinar medios. Tarjeta y QR se registran como fondos pendientes de Payway, sin acreditar otra vez una venta. No se procesan cargos en la tarjeta desde esta pantalla.</p>{rows.map((row, index) => <fieldset key={row.key} disabled={disabled} className="commerce-payment-row"><legend>Medio de pago {index + 1}</legend><div className="commerce-fields"><div><label htmlFor={`method-${row.key}`}>Medio</label><select id={`method-${row.key}`} value={row.method} onChange={event => methodChanged(row, event.target.value as Method)}>{Object.entries(methods).map(([method, label]) => <option key={method} value={method} disabled={method === 'CASH' && shift?.status === 'CLOSING'}>{method === 'CASH' && shift?.status === 'CLOSING' ? `${label} (caja en cierre)` : label}</option>)}</select></div><div><label htmlFor={`account-${row.key}`}>Cuenta destino</label><select id={`account-${row.key}`} required value={row.accountId} onChange={event => update(row.key, { accountId: event.target.value })}><option value="">Seleccionar cuenta</option>{accounts.filter(account => account.methods.includes(row.method) && (row.method !== 'CASH' || (account.id === shift?.accountId && shift?.status !== 'CLOSING'))).map(account => <option key={account.id} value={account.id}>{account.name}</option>)}</select></div>{row.method === 'CASH' && !(onAccount && noAmount(row.amount)) && <div><label htmlFor={`tendered-${row.key}`}>Entregó{onAccount || (row.amount.trim() && !autoFill) ? ' (opcional)' : ''}</label><input id={`tendered-${row.key}`} inputMode="decimal" value={row.tendered} onChange={event => update(row.key, { tendered: event.target.value })} required={autoFill || (!onAccount && !row.amount.trim())} pattern="[0-9]+([.,][0-9]{1,2})?" maxLength={18} />{(() => { const change = cashChange(row, index); return change ? <small className={change.short ? 'error-message' : 'commerce-note'} role="status">{change.text}</small> : null; })()}</div>}{row.method === 'CASH' && autoFill ? <div><span className="commerce-note">Se aplica lo que falta del total{fillAmount ? `: ${money(fillAmount)}` : ''}. El resto es vuelto.</span></div> : <div><label htmlFor={`amount-${row.key}`}>{onAccount ? 'Importe a aplicar (0 o vacío: todo a cuenta corriente)' : row.method === 'CASH' ? 'Importe a aplicar (opcional: vacío = lo que falta)' : 'Importe'}</label><input id={`amount-${row.key}`} inputMode="decimal" value={row.amount} onChange={event => update(row.key, { amount: event.target.value, ...(onAccount && noAmount(event.target.value) ? { tendered: '' } : {}) })} required={row.method !== 'CASH'} pattern="[0-9]+([.,][0-9]{1,2})?" maxLength={18} /></div>}<div><label htmlFor={`reference-${row.key}`}>Referencia de operación (opcional)</label><input id={`reference-${row.key}`} value={row.reference} onChange={event => update(row.key, { reference: event.target.value })} maxLength={191} /><small className="commerce-note">No ingreses números completos de tarjeta ni códigos de seguridad.</small></div>{row.method === 'CREDIT' && <div><label htmlFor={`installments-${row.key}`}>Cuotas (opcional)</label><input id={`installments-${row.key}`} inputMode="numeric" pattern="[1-9][0-9]*" maxLength={3} value={row.installments} onChange={event => update(row.key, { installments: event.target.value })} /></div>}</div>{row.method === 'CASH' && shift?.status === 'CLOSING' && <p className="error-message" role="alert">La caja está cerrando: cambiá este medio, el efectivo no se acepta.</p>}<div className="commerce-row-actions">{creditEnabled && rows.length === 1 && row.method === 'CASH' && !onAccount && <button type="button" className="text-button" onClick={() => update(row.key, { onAccount: true, amount: '', tendered: '' })}>Dejar a cuenta corriente</button>}{onAccount && <button type="button" className="text-button" onClick={() => update(row.key, { onAccount: false, amount: '' })}>Cobrar todo</button>}{fillAmount && rows.length === 1 && row.method !== 'CASH' && <button type="button" className="text-button" onClick={() => update(row.key, { amount: fillAmount })}>Usar total calculado: {money(fillAmount)}</button>}<button type="button" className="text-button" onClick={() => onChange(rows.filter(payment => payment.key !== row.key))}>Quitar medio</button></div></fieldset>)}<button type="button" className="secondary-button" disabled={disabled || rows.length >= 10} onClick={() => onChange([...rows, newPayment(accounts, shift)])}>Agregar medio de pago</button></>;
}

function useCommerceContext(onExpired: Props['onExpired']) {
  const [accounts, setAccounts] = useState<Account[]>([]); const [shift, setShift] = useState<Shift | null>(null); const [loading, setLoading] = useState(true); const [error, setError] = useState(''); const [refresh, setRefresh] = useState(0);
  const [ticketEmailEnabled, setTicketEmailEnabled] = useState(false);
  const expired = useRef(onExpired); expired.current = onExpired;
  useEffect(() => {
    let active = true; const controller = new AbortController(); setLoading(true); setError('');
    void Promise.all([request<{ accounts: Account[]; ticketEmailEnabled?: boolean }>('/commerce/options', { signal: controller.signal }), request<{ shift: Shift | null }>('/cash/shifts/current', { signal: controller.signal })]).then(([options, current]) => { if (active) { setAccounts(options.accounts); setTicketEmailEnabled(options.ticketEmailEnabled === true); setShift(current.shift); } }).catch(failure => { if (active) { expired.current(failure); setError(operationError(failure)); } }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; controller.abort(); };
  }, [refresh]);
  return { accounts, shift, ticketEmailEnabled, loading, error, reload: () => setRefresh(value => value + 1) };
}
function ContextStatus({ context, disabled }: { context: ReturnType<typeof useCommerceContext>; disabled: boolean }) {
  return <div className="commerce-context"><p>{context.loading ? 'Comprobando turno y cuentas…' : context.shift ? `${context.shift.status === 'CLOSING' ? 'Caja en cierre: solo cobros sin efectivo' : 'Turno abierto'}${context.shift.accountName ? ` · ${context.shift.accountName}` : ''}${context.shift.openedBy ? ` · abrió ${context.shift.openedBy.name}` : ''}` : 'No hay un turno abierto en la caja. Abrilo desde Caja y turnos antes de confirmar operaciones.'}</p><Button className="commerce-context-reload" disabled={disabled || context.loading} onClick={context.reload}><RefreshCw size={16} aria-hidden="true" />Actualizar turno y cuentas</Button>{context.error && <p className="error-message" role="alert">{context.error}</p>}{!context.loading && !context.accounts.length && <p className="message">Administración debe configurar e inicializar las cuentas antes de registrar cobros.</p>}</div>;
}

/** F1.4 (RF-PRE-04, D-40): el motivo acompaña cualquier descuento manual. El tope de la vendedora lo valida el servidor. */
function DiscountReasonField({ id, value, onChange, disabled, seller }: { id: string; value: string; onChange: (value: string) => void; disabled: boolean; seller: boolean }) {
  return <div className="sale-reason"><label htmlFor={id}>Motivo del descuento</label><input id={id} value={value} required minLength={3} maxLength={255} disabled={disabled} aria-invalid={!validReason(value) || undefined} aria-describedby={`${id}-help`} onChange={event => onChange(event.target.value)} /><small id={`${id}-help`} className="sale-rule-note">{seller && <><Info size={14} aria-hidden="true" />Tu descuento manual tiene un tope; si lo superás, el sistema te avisa. </>}Queda registrado con la venta. No escribas datos del cliente ni de salud.</small></div>;
}
/** Avisos del carrito: ícono y texto, nunca solo color (DESIGN.md §1). */
function SaleNote({ kind = 'info', children }: { kind?: 'info' | 'blocking'; children: string }) {
  return <p className={kind === 'blocking' ? 'sale-rule-note sale-rule-blocking' : 'sale-rule-note'} role={kind === 'blocking' ? 'alert' : 'status'}>{kind === 'blocking' ? <TriangleAlert size={14} aria-hidden="true" /> : <Info size={14} aria-hidden="true" />}{children}</p>;
}
/**
 * F3.1 (RF-CLI-09, CA-CLI-09): el cliente supera su límite de cuenta corriente. Advierte sin bloquear la confirmación.
 * La vendedora ve solo el texto (la API no le manda importes, RF-CLI-07); A y S, los importes que calculó el servidor.
 */
function CreditLimitNote({ quote }: { quote: Quote | null | undefined }) {
  const notice = creditLimitNotice(quote);
  if (!notice) return null;
  return <Alert tone="warning" blocking={false} title={notice.text} className="sale-credit-alert">
    {notice.amounts && <dl className="sale-credit-amounts"><div><dt>Deuda actual</dt><dd>{money(notice.amounts.currentDebt)}</dd></div><div><dt>Límite</dt><dd>{money(notice.amounts.limit)}</dd></div><div><dt>Después de esta venta</dt><dd>{money(notice.amounts.after)}</dd></div></dl>}
    <p>Se puede confirmar igual.</p>
  </Alert>;
}
/**
 * F2.3 (RF-VTO-09, RN-VTO-03, RF-VEN-05): avisos de stock de un renglón (lote vencido, que vence pronto, faltante sin lote y
 * stock negativo). Advertencias que no bloquean: ícono y texto, sin `role` para no interrumpir el lector en cada cálculo.
 */
function StockNotes({ line, negativeText }: { line: Quote['lines'][number] | undefined; negativeText: (stockAfter: string) => string }) {
  if (!line) return null;
  return <>{quoteLineNotes(line, negativeText).map(text => <small key={text} className="commerce-warning lot-note"><TriangleAlert size={13} aria-hidden="true" />{text}</small>)}</>;
}

export function Sales({ session, onExpired, onPendingChange }: Props) {
  const context = useCommerceContext(onExpired);
  const [customer, setCustomer] = useState<Customer | null>(null); const [productSearch, setProductSearch] = useState('');
  const [saleDate, setSaleDate] = useState(businessToday); const [saleDiscount, setSaleDiscount] = useState('0'); const [discountOpen, setDiscountOpen] = useState(false);
  // F1.4: motivos que entran en la cotización (y en su quoteHash): cambiarlos invalida la revisión.
  const [discountReason, setDiscountReason] = useState(''); const [dateReason, setDateReason] = useState('');
  const role = session.user.role, seller = role === 'SELLER', today = businessToday();
  const dateRange = saleDateRange(role, today);
  const [lines, setLines] = useState<CartLine[]>([]); const [payments, setPayments] = useState<PaymentRow[]>([]); const [error, setError] = useState(''); const [notice, setNotice] = useState(''); const [busy, setBusy] = useState(false); const [uncertain, setUncertain] = useState(false);
  const manualDiscount = manualDiscountUsed(lines.map(line => line.discount), saleDiscount);
  const dateReasonNeeded = saleDateReasonRequired(saleDate, today), dateAllowed = saleDateAllowed(saleDate, role, today);
  const reasonsReady = (!manualDiscount || validReason(discountReason)) && (!dateReasonNeeded || validReason(dateReason));
  /** Una sola forma de armar la venta para la vista previa, la cotización y la confirmación (el hash tiene que coincidir). */
  function saleInput(components: Component[]): SaleInput {
    return { businessDate: saleDate, ...(dateReasonNeeded ? { businessDateReason: dateReason.trim() } : {}), saleDiscountPercent: decimal(saleDiscount || '0'), ...(manualDiscount ? { discountReason: discountReason.trim() } : {}), ...(customer ? { customerId: customer.id } : {}), lines: lines.map(line => ({ skuId: line.product.id, quantity: decimal(line.quantity), manualDiscountPercent: decimal(line.discount || '0') })), payments: components };
  }
  const [review, setReview] = useState<{ input: SaleInput; quote: Quote } | null>(null);
  // RN-VEN-04: la vista previa nueva después de un 409 QUOTE_CHANGED, con lo que cambió respecto de la revisada.
  const [priceChange, setPriceChange] = useState<{ changes: QuoteChanges; next: { input: SaleInput; quote: Quote } | null; credit: boolean } | null>(null); const [lastTicket, setLastTicket] = useState<Ticket | null>(null); const [calculatedTotal, setCalculatedTotal] = useState<string | null>(null); const operationKey = useRef('');
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [scanBusy, setScanBusy] = useState(false);
  const [weightProduct, setWeightProduct] = useState<Product | null>(null); const [weight, setWeight] = useState(''); const [weightError, setWeightError] = useState('');
  const scanner = useRef<HTMLInputElement>(null); const scanRequest = useRef<AbortController | null>(null);
  useEffect(() => () => scanRequest.current?.abort(), []);
  const locked = busy || uncertain || scanBusy;
  usePendingOperation(locked, onPendingChange);
  function fail(failure: unknown) { onExpired(failure); setError(operationError(failure)); }
  function change(clearAmount = false) { setReview(null); operationKey.current = ''; setError(''); setNotice(''); if (clearAmount) setCalculatedTotal(null); }
  // F1.6: la casilla del ticket por email arranca sin marcar y se desmarca al cambiar de cliente.
  const [sendTicketEmail, setSendTicketEmail] = useState(false);
  const offerEmail = offerTicketEmail(customer, context.ticketEmailEnabled);
  // F3.1 (D-18): con consentimiento de mensajes el servidor encola el ticket sin la casilla; la pantalla lo avisa.
  const emailChoice = ticketEmailChoice(customer, context.ticketEmailEnabled, sendTicketEmail);
  function customerChanged(value: Customer | null) { change(true); setCustomer(value); setSendTicketEmail(false); }
  function paymentsChanged(value: PaymentRow[]) { change(); setPayments(value); }
  const suggestions = useSaleSuggestions<Product>(productSearch, !locked, '/products', 'products', onExpired);
  const products = suggestions.rows;
  function append(product: Product, quantity: string): boolean {
    try { const next = addCartProduct(lines, product, quantity); change(true); setLines(next); return true; }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Revis\u00e1 la cantidad del producto.'); return false; }
  }
  function add(product: Product) {
    if (locked || !canSellProduct(product)) return;
    if (product.unit === 'KG') { setWeightProduct(product); setWeight(''); setWeightError(''); }
    else if (append(product, '1')) setProductSearch('');
  }
  async function scanProduct(event: FormEvent) {
    event.preventDefault();
    if (locked || scanRequest.current || !productSearch.trim()) return;
    const controller = new AbortController(); scanRequest.current = controller;
    setScanBusy(true); setError('');
    try {
      const product = await lookupBarcode(productSearch, controller.signal);
      if (controller.signal.aborted) return;
      if (!product) { setError('No encontramos un producto con ese c\u00f3digo de barras.'); return; }
      if (!canSellProduct(product)) { setError('El producto debe estar activo, con modalidad definida y precio mayor a cero.'); return; }
      setProductSearch('');
      if (product.unit === 'KG') { setWeightProduct(product); setWeight(''); setWeightError(''); }
      else append(product, '1');
    } catch (failure) { if (!controller.signal.aborted) fail(failure); }
    finally { if (!controller.signal.aborted) { scanRequest.current = null; setScanBusy(false); requestAnimationFrame(() => scanner.current?.focus()); } }
  }
  function addWeight(event: FormEvent) {
    event.preventDefault(); if (!weightProduct || locked) return;
    try { const next = addCartProduct(lines, weightProduct, weight); change(true); setLines(next); setWeightProduct(null); setWeight(''); requestAnimationFrame(() => scanner.current?.focus()); }
    catch (failure) { setWeightError(failure instanceof Error ? failure.message : 'Revis\u00e1 el peso ingresado.'); }
  }
  function updateLine(id: string, values: Partial<CartLine>) { change(true); setLines(previous => previous.map(line => line.product.id === id ? { ...line, ...values } : line)); }
  async function quote(event?: FormEvent) {
    event?.preventDefault(); setBusy(true); setError(''); setNotice(''); setReview(null); operationKey.current = '';
    const input = saleInput(paymentComponents(payments, creditUsable(customer)));
    try {
      const result = await request<Quote>('/sales/quote', { method: 'POST', csrfToken: session.csrfToken, body: input });
      setCalculatedTotal(result.total);
      setReview({ input, quote: result }); operationKey.current = crypto.randomUUID();
    }
    catch (failure) { fail(failure); } finally { setBusy(false); }
  }
  async function confirm(target = review) {
    if (!target || !context.shift) return;
    setBusy(true); setError(''); setNotice('');
    try {
      // Ante 0/5xx/401 la confirmación queda guardada (sin texto libre) para reintentarla aunque se desmonte la pantalla.
      const response = await sendTracked<SaleResponse>('sale', { method: 'POST', path: '/sales', csrfToken: session.csrfToken, userId: session.user.id, body: saleConfirmBody(target.input, { quoteHash: target.quote.quoteHash, shiftId: context.shift.id, idempotencyKey: operationKey.current, offerEmail, sendTicketEmail }) });
      setPaymentOpen(false); setLastTicket(response.ticket ?? null); setCalculatedTotal(null); setLines([]); setPayments([]); setReview(null); setCustomer(null); setSendTicketEmail(false); setProductSearch(''); setSaleDate(businessToday()); setSaleDiscount('0'); setDiscountOpen(false); setDiscountReason(''); setDateReason(''); operationKey.current = ''; setUncertain(false); setNotice(`Venta ${response.sale.number} confirmada.${response.payment?.change && response.payment.change !== '0.00' ? ` Vuelto: ${money(response.payment.change)}.` : ''}`);
    } catch (failure) {
      if (failure instanceof ApiError && (failure.status === 0 || failure.status >= 500)) { setUncertain(true); setError('No recibimos la confirmación. No armes otra venta ni recargues la página: reintentá la misma confirmación para recuperar su resultado sin duplicarla.'); }
      // Al confirmar, el servidor recalcula y controla lo entregado antes que el quoteHash: si la revisión pasó con ese
      // "Entregó" y ahora no alcanza, también cambió algo (por ejemplo, un precio) y se muestra el mismo modal.
      else if (failure instanceof ApiError && (failure.code === 'QUOTE_CHANGED' || failure.code === 'TENDERED_INSUFFICIENT')) { setUncertain(false); operationKey.current = ''; await showPriceChange(target, failure); }
      else { setUncertain(false); fail(failure); if (!(failure instanceof ApiError && failure.status === 401)) { setReview(null); operationKey.current = ''; } }
    } finally { setBusy(false); }
  }
  /**
   * RN-VEN-04 (modal "Cambió un precio"): el 409 llega sin el total nuevo (D-4), así que se pide otra vez la vista previa
   * con lo mismo y se comparan las dos. El servidor sigue siendo el único que calcula.
   */
  async function showPriceChange(target: { input: SaleInput; quote: Quote }, original: ApiError) {
    const credit = creditUsable(customer);
    let changes: QuoteChanges; let next: { input: SaleInput; quote: Quote } | null; let total: string;
    try {
      const result = await request<Quote>('/sales/quote', { method: 'POST', csrfToken: session.csrfToken, body: target.input });
      changes = quoteChanges(target.quote, result, { creditEnabled: credit }); next = { input: target.input, quote: result }; total = result.total;
    } catch (failure) {
      if (!(failure instanceof ApiError && failure.code === 'TENDERED_INSUFFICIENT')) { fail(failure); if (!(failure instanceof ApiError && failure.status === 401)) setReview(null); return; }
      // Lo entregado no alcanza: se sondea el total con un "Entregó" de relleno (la vista previa no escribe nada). El
      // sondeo nunca se confirma: no queda una vista previa "siguiente" y el modal solo ofrece revisar el cobro.
      try {
        const probe = await request<Quote>('/sales/quote', { method: 'POST', csrfToken: session.csrfToken, body: withTenderedProbe(target.input) });
        changes = quoteChanges(target.quote, probe, { creditEnabled: credit, cashShortBy: cashShortfall(target.input, probe) ?? '0.00' }); next = null; total = probe.total;
      } catch (again) { fail(again); if (!(again instanceof ApiError && again.status === 401)) setReview(null); return; }
    }
    // El modal se abre solo si cambió algo (Agus, 26/11/2026). Si no (por ejemplo, la vendedora cargó menos efectivo del
    // necesario), va solo el mensaje del error original, como antes.
    if (!changes.hasDifferences) { const neutral = noDifferencesMessage(original.code); if (neutral) setError(neutral); else fail(original); setReview(null); return; }
    setCalculatedTotal(total);
    setPriceChange({ changes, next, credit });
  }
  /** "Revisar la venta" vuelve a la revisión con el total nuevo; "Revisar el cobro", al formulario del cobro. */
  function reviewAfterPriceChange() {
    if (!priceChange || busy) return;
    const attempt = nextConfirmation(priceChange, crypto.randomUUID());
    if (attempt) { setReview(attempt.target); operationKey.current = attempt.idempotencyKey; }
    else { setReview(null); operationKey.current = ''; setPaymentOpen(true); }
    setPriceChange(null);
  }
  /** Confirma con la vista previa nueva y una clave nueva: la anterior quedó atada al pedido que dio 409. */
  function confirmAfterPriceChange() {
    const attempt = priceChange && !busy ? nextConfirmation(priceChange, crypto.randomUUID()) : null;
    if (!attempt) return;
    setPriceChange(null); setReview(attempt.target); operationKey.current = attempt.idempotencyKey; void confirm(attempt.target);
  }
  const overpaid = review ? cents(review.quote.overpaid) ?? 0n : 0n;
  const owing = review ? cents(review.quote.pending) ?? 0n : 0n;
  const mayConfirm = !!review && !!context.shift && overpaid === 0n && (owing === 0n || creditUsable(customer));
  const discountValid = /^(?:[0-9]{1,2}(?:[.,][0-9]{1,6})?|100(?:[.,]0{1,6})?)$/.test(saleDiscount || '0');
  const cartValid = validCart(lines) && discountValid && dateAllowed;
  // La vista previa manda los medios ya elegidos (el descuento por medio depende de ellos) y los motivos; sin motivo no cotiza.
  const previewInput: SaleInput | null = cartValid && reasonsReady ? saleInput(previewPaymentsReady(paymentComponents(payments, creditUsable(customer))) ? paymentComponents(payments, creditUsable(customer)) : []) : null;
  const missing = [
    ...(!dateAllowed && saleDate ? [seller ? 'Solo podés cargar ventas de hoy o de ayer. Para otra fecha, pedíselo a administración.' : 'La fecha del comprobante no puede ser futura.'] : []),
    ...(dateReasonNeeded && dateAllowed && !validReason(dateReason) ? ['Escribí el motivo de la fecha del comprobante (en Fecha del comprobante) para continuar.'] : []),
    ...(manualDiscount && !validReason(discountReason) ? ['Escribí el motivo del descuento para calcular el total.'] : []),
  ];
  const preview = useSalePreview(previewInput, locked || review !== null, session.csrfToken, onExpired);
  // Confirmación que quedó sin respuesta en un montaje anterior (por ejemplo, antes de volver a ingresar).
  const recovery = usePendingRecovery<SaleResponse>('sale', session, onExpired, response => {
    const change = response.payment?.change && response.payment.change !== '0.00' ? ` Vuelto: ${money(response.payment.change)}.` : '';
    if (response.ticket) setLastTicket(response.ticket);
    setNotice(`La venta pendiente quedó registrada con el número ${response.sale.number}.${change}`);
  });
  const displayedQuote = review?.quote ?? preview.data;
  const discountSummary = saleDiscountSummary(displayedQuote);
  // F1.1: importes a 2 decimales que cierran (renglones mostrados + redondeo = total); lo guardado no cambia.
  const liveTotals = displayedQuote ? displayTotals(displayedQuote.lines, displayedQuote.total) : null;
  const reviewTotals = review ? displayTotals(review.quote.lines, review.quote.total) : null;
  if (recovery.blocking) return <div className="sale-editor"><ModuleHeader title="Nueva venta" description="Antes de cargar otra venta, resolvé la confirmación que quedó sin respuesta." /><PendingRecoveryNotice recovery={recovery} /></div>;
  if (lastTicket) return <SaleTicketScreen saleId={lastTicket.saleId} initialTicket={lastTicket} csrfToken={session.csrfToken} onExpired={onExpired} onNewSale={() => { setLastTicket(null); setNotice(''); }} />;
  // P4: los roles de la tabla del carrito son explícitos porque en el celular se muestra como tarjetas (display:block),
  // y algunos lectores (VoiceOver) dejan de anunciarla como tabla.
  // P2/P4: abre el panel de cobro. La usan el primario de la tarjeta Total y la barra fija del celular (el mismo cuerpo de antes).
  function openPayment() { if (preview.data) setCalculatedTotal(preview.data.total); if (!payments.length) setPayments([(row => ({ ...row, amount: row.method === 'CASH' ? '' : preview.data?.total ?? '' }))(newPayment(context.accounts, context.shift))]); setPaymentOpen(true); }
  const chargeDisabled = locked || !cartValid || (dateReasonNeeded && !validReason(dateReason));
  const chargeLabel = preview.data ? `Cobrar ${money(preview.data.total)}` : 'Cobrar y revisar';
  // P2: el turno va como metadato del encabezado, como en el prototipo. Sin turno, sin cuentas o con error, el aviso de siempre queda arriba.
  // Decisión de Agus (21/11/2026): "Caja · turno mañana". En el celular, si no entra, solo el turno (CSS de sale-editor.css).
  const period = context.shift?.openedAt ? shiftPeriod(context.shift.openedAt) : null;
  const shiftTurn = period ? `turno ${period}` : 'turno abierto';
  const shiftClosing = context.shift?.status === 'CLOSING' ? ' · en cierre, solo sin efectivo' : '';
  const shiftMeta = context.shift ? <Badge color={context.shift.status === 'CLOSING' ? 'orange' : 'green'}><span className="sale-shift-full">{context.shift.accountName ? `${context.shift.accountName} · ${shiftTurn}` : shiftTurn.charAt(0).toUpperCase() + shiftTurn.slice(1)}{shiftClosing}</span><span className="sale-shift-short">{shiftTurn.charAt(0).toUpperCase() + shiftTurn.slice(1)}{shiftClosing}</span></Badge> : undefined;
  return <div className="sale-editor">
    <ModuleHeader title="Nueva venta" description="Cargá los productos, elegí el cliente y revisá el cobro antes de confirmar." meta={shiftMeta} />
    <PendingRecoveryNotice recovery={recovery} />
    {(!context.shift || context.error || !context.accounts.length) && <ContextStatus context={context} disabled={locked} />}
    {error && <p className="error-message" role="alert">{error}</p>}{notice && <p className="message" role="status">{notice}</p>}

    {/* Disposición de Loguisoft (Agus, 21/11/2026): a la izquierda, datos generales arriba y carga de productos abajo; a la
       derecha, el detalle con el total abajo. En escritorio todo entra en la pantalla y el detalle tiene scroll propio. */}
    <div className="sale-editor-grid">
      <div className="sale-editor-side">
        <Card title="Datos generales" as="section" className="sale-customer-card sale-general-card">
          <div className="sale-general-grid">
            <CustomerPicker selected={customer} onChange={customerChanged} disabled={locked} onError={fail} embedded />
            <div className="sale-condition"><span>Condición de venta</span><strong>{creditUsable(customer) ? 'Contado o cuenta corriente' : 'Contado'}</strong><small>{creditUsable(customer) ? 'El saldo pendiente se determina al revisar el cobro.' : 'La venta debe quedar completamente pagada.'}</small>{creditSuspended(customer) && <Alert tone="warning" blocking={false} className="sale-credit-alert">{CREDIT_SUSPENDED_TEXT}</Alert>}</div>
            <div className="sale-date-fields"><div><label htmlFor="sale-date">Fecha del comprobante</label><input id="sale-date" type="date" min={dateRange.min} max={dateRange.max} value={saleDate} disabled={locked} required aria-describedby="sale-date-help" onChange={event => { change(true); setSaleDate(event.target.value); }} /><small id="sale-date-help" className="commerce-note">{seller ? 'Hoy, o ayer con motivo.' : 'Hasta hoy; una fecha anterior pide motivo.'} La venta queda en el turno actual.</small></div>{dateReasonNeeded && <div className="sale-reason"><label htmlFor="sale-date-reason">Motivo de la fecha</label><input id="sale-date-reason" value={dateReason} required minLength={3} maxLength={255} disabled={locked} aria-invalid={!validReason(dateReason) || undefined} aria-describedby="sale-date-reason-help" onChange={event => { change(true); setDateReason(event.target.value); }} /><small id="sale-date-reason-help" className="sale-rule-note">Queda registrado con la venta. No escribas datos del cliente ni de salud.</small></div>}</div>
          </div>
        </Card>
        <Card title="Carga de productos" as="section" className="sale-load-card">
          <form className="sale-search" onSubmit={event => void scanProduct(event)}><div><label htmlFor="sale-product-search">Producto</label><input ref={scanner} id="sale-product-search" value={productSearch} onChange={event => setProductSearch(event.target.value)} maxLength={100} autoComplete="off" autoCapitalize="none" spellCheck={false} disabled={locked} placeholder="Escaneá con el lector o escribí el nombre o el código" aria-describedby="sale-product-search-help" required /></div><Button type="submit" disabled={locked || !productSearch.trim()} aria-label="Agregar código de barras exacto"><Plus size={16} aria-hidden="true" />Agregar</Button></form>
          <p id="sale-product-search-help" className="sale-hint">Con 3 letras aparecen las coincidencias. Un código de barras exacto se agrega con Enter. Para granel se pide el peso.</p>
          <div aria-live="polite">{suggestions.loading && <p className="sale-hint">Buscando productos…</p>}{suggestions.error && <p className="error-message" role="alert">{suggestions.error}</p>}{suggestions.searched && !products.length && <p className="sale-hint">No encontramos productos.</p>}</div>
          {!!products.length && <ul className="sale-product-results" aria-label="Productos encontrados">{products.map(product => <li key={product.id}><div><strong>{product.name}</strong><small>Código {product.code} · {product.unit === 'KG' ? 'Granel (kg)' : product.unit === 'UNIT' ? 'Unidad' : 'Modalidad pendiente'}</small><small>{money(product.price)}{product.unit === 'KG' ? ' por kg' : ' por unidad'}{product.active === false ? ' · Inactivo' : ''}</small></div><Button size="sm" disabled={locked || !canSellProduct(product)} onClick={() => add(product)} aria-label={`Agregar ${product.name}`}><Plus size={14} aria-hidden="true" />Agregar</Button></li>)}</ul>}
          <p className="sale-hint">El lote se descuenta solo (FEFO) y las advertencias no bloquean la venta. Se usa el mayor descuento elegible, sin acumular. Por unidad, cantidades enteras; granel admite hasta tres decimales.</p>
        </Card>
      </div>
      <section className="sale-editor-main sale-detail" aria-labelledby="sale-detail-title">
          <header className="sale-detail-heading"><h2 id="sale-detail-title">Detalle de la venta</h2><span className="sale-line-count">{lines.length} {lines.length === 1 ? 'producto' : 'productos'}</span></header>
          <form onSubmit={event => void quote(event)} className="sale-detail-form">
            <div className="sale-cart-scroll table-scroll"><table className="sale-cart" role="table"><caption className="sr-only">Productos de la venta</caption><thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">Producto</th><th scope="col" role="columnheader">Cantidad</th><th scope="col" role="columnheader">Precio unitario</th><th scope="col" role="columnheader">Descuento %</th><th scope="col" role="columnheader">Importe</th><th scope="col" role="columnheader"><span className="sr-only">Quitar</span></th></tr></thead><tbody role="rowgroup">
              {!lines.length ? <tr role="row"><td colSpan={6} role="cell"><div className="sale-cart-empty"><ShoppingCart size={30} strokeWidth={1.3} aria-hidden="true" /><strong>Tu venta empieza acá</strong><p>Buscá un producto o escaneá su código de barras.</p></div></td></tr> : lines.map(line => {
                const priced = displayedQuote?.lines.find(item => item.skuId === line.product.id);
                return <tr key={line.product.id} role="row"><td className="sale-line-product" role="cell"><strong>{line.product.name}</strong><small>{line.product.code} · {line.product.unit === 'KG' ? 'Granel (kg)' : 'Unidad'}</small><StockNotes line={priced} negativeText={after => `Stock posterior: ${after}. Permitido en esta etapa.`} /></td><td data-label="Cantidad" role="cell"><label className="sr-only" htmlFor={`quantity-${line.product.id}`}>Cantidad de {line.product.name}</label><input id={`quantity-${line.product.id}`} inputMode="decimal" required pattern={line.product.unit === 'KG' ? '[0-9]+([.,][0-9]{1,3})?' : '[0-9]+'} value={line.quantity} disabled={locked} onChange={event => updateLine(line.product.id, { quantity: event.target.value })} maxLength={18} /></td><td className="sale-money" data-label="Precio unitario" role="cell">{money(priced?.unitPrice ?? line.product.price)}</td><td data-label="Descuento %" role="cell"><label className="sr-only" htmlFor={`discount-${line.product.id}`}>Descuento % de {line.product.name}</label><input id={`discount-${line.product.id}`} inputMode="decimal" pattern="[0-9]+([.,][0-9]{1,6})?" value={line.discount} disabled={locked} onChange={event => updateLine(line.product.id, { discount: event.target.value })} maxLength={10} /></td><td className="sale-money sale-line-amount" data-label="Importe" role="cell">{priced ? money(displayCents(priced.netAmount)) : '—'}</td><td className="sale-line-remove" role="cell"><Button size="sm" variant="tertiary" disabled={locked} onClick={() => { change(true); setLines(previous => previous.filter(item => item.product.id !== line.product.id)); }} aria-label={`Quitar ${line.product.name}`}><Trash2 size={15} aria-hidden="true" /></Button></td></tr>;
              })}
            </tbody></table></div>
            {manualDiscount && <DiscountReasonField id="sale-discount-reason" value={discountReason} onChange={value => { change(true); setDiscountReason(value); }} disabled={locked} seller={seller} />}
          </form>
        <div className="sale-total-card">
          <h3 className="sr-only">Total</h3>
          {lines.length > 0 && missing.map(text => <SaleNote key={text} kind="blocking">{text}</SaleNote>)}
          {preview.loading && <p className="sale-hint" role="status">Calculando importes…</p>}
          {preview.error && <p className="error-message" role="alert">{preview.error}</p>}
          {lines.length > 0 && !cartValid && <p className="sale-hint">Completá las cantidades y revisá los porcentajes para calcular el total.</p>}
          <dl className="sale-live-totals"><div><dt>Subtotal con descuentos</dt><dd>{displayedQuote ? money(liveTotals?.subtotal ?? displayedQuote.subtotal) : lines.length ? '—' : money('0')}</dd></div>{(!liveTotals || showRounding(liveTotals.rounding)) && <div><dt>Ajuste de redondeo</dt><dd>{displayedQuote ? money(liveTotals?.rounding ?? displayedQuote.roundingAdjustment) : '—'}</dd></div>}<div className="sale-live-total"><dt>Total de la venta</dt><dd>{displayedQuote ? money(displayedQuote.total) : lines.length ? '—' : money('0')}</dd></div></dl>
          {preview.data && <SaleNote>{paymentRuleText(preview.data, { live: true, today: saleDate === today, onAccount: onAccountMode(payments, creditUsable(customer)) })}</SaleNote>}
          {/* Mejora 1 del `revisor`: en el carrito, solo si la venta va a cuenta corriente (con `payments: []` todo queda pendiente). */}
          {onAccountMode(payments, creditUsable(customer)) && <CreditLimitNote quote={displayedQuote} />}<Button variant="primary" size="lg" className="sale-charge" disabled={chargeDisabled} onClick={openPayment}><CreditCard size={16} aria-hidden="true" />{chargeLabel}</Button>
          <p className="sale-hint sale-charge-hint">Importes calculados por el sistema. Revisá el cobro antes de confirmar.</p>
        </div>
      </section>
    </div>
    <div className="sale-mobile-bar" role="region" aria-label="Total y cobro"><div className="sale-mobile-total"><span>Total</span><strong>{displayedQuote ? money(displayedQuote.total) : lines.length ? '—' : money('0')}</strong></div><Button variant="primary" size="lg" disabled={chargeDisabled} onClick={openPayment}><CreditCard size={16} aria-hidden="true" />{chargeLabel}</Button></div>
    <Modal open={priceChange !== null} title="Cambió un precio mientras armabas la venta" width={520} preventClose={busy} onClose={reviewAfterPriceChange} footer={<><Button disabled={busy} onClick={reviewAfterPriceChange}>{priceChange?.changes.canConfirm && priceChange.next ? 'Revisar la venta' : 'Revisar el cobro'}</Button>{priceChange?.changes.canConfirm && priceChange.next && <Button variant="primary" disabled={busy} onClick={confirmAfterPriceChange}>Confirmar con el total nuevo</Button>}</>}>
      {priceChange && <PriceChangeDetails changes={priceChange.changes} credit={priceChange.credit} />}
    </Modal>
    <Modal open={weightProduct !== null} title="Ingresar peso" width={440} preventClose={locked} onClose={() => { if (!locked) setWeightProduct(null); }}>
      <p className="form-description">{weightProduct?.name}. Ingresá el peso real en kilogramos; no se agrega 1 kg automáticamente.</p>
      <form onSubmit={addWeight}><label htmlFor="sale-weight">Peso en kg</label><input id="sale-weight" value={weight} onChange={event => setWeight(event.target.value)} required inputMode="decimal" pattern="[0-9]+([.,][0-9]{1,3})?" maxLength={18} disabled={locked} placeholder="Ej.: 0,250" />{weightError && <p className="error-message" role="alert">{weightError}</p>}<div className="form-actions"><Button disabled={locked} onClick={() => setWeightProduct(null)}>Cancelar</Button><Button variant="primary" type="submit" disabled={locked}>Agregar al detalle</Button></div></form>
    </Modal>
    <SidePanel className="sale-payment-panel" open={paymentOpen || review !== null} title={review ? 'Revisar y confirmar venta' : 'Cobro de la venta'} width={680} preventClose={locked} onClose={() => { if (!locked) { setPaymentOpen(false); setReview(null); operationKey.current = ''; } }}>
      {error && <p className="error-message" role="alert">{error}</p>}{notice && <p className="message" role="status">{notice}</p>}
      {review ? <section className="sale-confirmation"><p className="sale-hint">Fecha del comprobante: {salesDate(review.input.businessDate ?? businessToday())}{review.input.businessDateReason ? ` (motivo: ${review.input.businessDateReason})` : ''}. Stock y cobro se registran en el turno actual.</p>{review.input.discountReason && <p className="sale-hint">Motivo del descuento: {review.input.discountReason}</p>}<h3>Revisar antes de confirmar</h3><section className="sale-reviewed-payments" aria-label="Medios de pago de la venta"><h4>Medios de pago</h4>{review.input.payments.length ? <ul>{review.input.payments.map((payment, index) => <li key={index}><span>{methods[payment.method]}{payment.installments ? ' · ' + payment.installments + ' cuotas' : ''}<small>{context.accounts.find(account => account.id === payment.accountId)?.name ?? 'Cuenta seleccionada'}</small></span><strong>{money(review.quote.payments?.[index]?.amount ?? payment.amount)}</strong>{review.quote.payments?.[index]?.change && review.quote.payments[index]!.change !== '0.00' && <small>Entregó {money(review.quote.payments[index]!.tendered)} · vuelto {money(review.quote.payments[index]!.change)}</small>}</li>)}</ul> : <p>Sin cobro registrado en esta venta.</p>}{review.quote.change && review.quote.change !== '0.00' && <p className="sale-change" role="status">Vuelto a entregar: <strong>{money(review.quote.change)}</strong></p>}{(review.quote.payments ?? []).filter(payment => payment.warning).map((payment, index) => <p key={index} className="commerce-warning" role="status">Entregó {money(payment.tendered)}, vuelto {money(payment.change)}, ¿es correcto?</p>)}{owing > 0n && <p>Saldo a cuenta corriente: <strong>{money(review.quote.pending)}</strong></p>}<CreditLimitNote quote={review.quote} /></section><div className="table-scroll"><table><caption className="sr-only">Cálculo de la venta</caption><thead><tr><th scope="col">Producto</th><th scope="col">Cantidad</th><th scope="col">Precio</th><th scope="col">Descuento</th><th scope="col">Importe</th></tr></thead><tbody>{review.quote.lines.map(line => <tr key={line.skuId}><td>{line.name}<StockNotes line={line} negativeText={after => `Quedará stock negativo: ${after}. Permitido en esta etapa.`} /></td><td>{line.quantity} {line.unit === 'KG' ? 'kg' : 'un.'}</td><td>{money(line.unitPrice)}</td><td>{line.discountPercent}%</td><td>{money(displayCents(line.netAmount))}</td></tr>)}</tbody></table></div><dl className="commerce-totals">{reviewTotals && reviewTotals.discounts !== '0.00' && <><div><dt>Total sin descuentos</dt><dd>{money(reviewTotals.gross)}</dd></div><div><dt>Descuentos</dt><dd>{money(reviewTotals.discounts)}</dd></div></>}<div><dt>Subtotal después de descuentos</dt><dd>{money(reviewTotals?.subtotal ?? review.quote.subtotal)}</dd></div>{(!reviewTotals || showRounding(reviewTotals.rounding)) && <div><dt>Ajuste de redondeo final</dt><dd>{money(reviewTotals?.rounding ?? review.quote.roundingAdjustment)}</dd></div>}<div className="commerce-total"><dt>Total</dt><dd>{money(review.quote.total)}</dd></div><div><dt>Cobro</dt><dd>{money(review.quote.paid)}</dd></div><div><dt>Saldo pendiente</dt><dd>{money(review.quote.pending)}</dd></div></dl>{overpaid > 0n && <p className="error-message">El cobro supera el total en {money(review.quote.overpaid)}. Ajustá los importes; no se permiten sobrantes.</p>}{owing > 0n && !creditUsable(customer) && <p className="error-message">Elegí un cliente con cuenta corriente habilitada o completá el pago antes de confirmar.</p>}<SaleNote>{paymentRuleText(review.quote, { today: review.input.businessDate === today, onAccount: onAccountMode(payments, creditUsable(customer)) })}</SaleNote>{emailChoice && <div className="sale-ticket-email-choice"><Checkbox label="Enviar el ticket por email" checked={emailChoice.checked} disabled={locked || emailChoice.disabled} aria-describedby="sale-ticket-email-hint" onChange={event => setSendTicketEmail(event.target.checked)} /><small id="sale-ticket-email-hint" className="sale-hint">Correo del cliente: <strong>{customer?.emailHint}</strong>. Confirmá con el cliente que es el suyo.{emailChoice.consentNote && <> {emailChoice.consentNote}</>}</small></div>}<div className="form-actions"><Button disabled={locked} onClick={() => { change(); setPaymentOpen(true); }}>Modificar cobro</Button><Button variant="primary" disabled={busy || !mayConfirm} onClick={() => void confirm()}>{busy ? 'Confirmando…' : uncertain ? 'Reintentar la misma confirmación' : 'Confirmar venta'}</Button></div></section> : <form onSubmit={event => void quote(event)} aria-busy={busy}><fieldset disabled={locked}><p className="form-description">Podés combinar medios de pago. Dejar saldo pendiente requiere un cliente con cuenta corriente habilitada.</p>{creditSuspended(customer) && <Alert tone="warning" blocking={false}>{CREDIT_SUSPENDED_TEXT}</Alert>}<div className="sale-payment-total"><span>Total de la venta</span><div className="sale-payment-prices">{discountSummary && <><del aria-label="Total sin descuentos">{money(discountSummary.originalTotal)}</del><span className="sale-discount-applied">{(discountSummary.percent ? 'Descuento aplicado: ' + discountSummary.percent + '%' : 'Descuentos aplicados') + (discountSummary.rounded ? ' y redondeo' : '')} · {money(discountSummary.discountAmount)}</span></>}<strong>{displayedQuote ? money(displayedQuote.total) : calculatedTotal ? money(calculatedTotal) : 'Calculando…'}</strong></div></div>{!discountOpen ? <Button disabled={locked} onClick={() => setDiscountOpen(true)}>Aplicar descuento a esta venta</Button> : <div className="sale-discount"><div className="sale-discount-control"><label htmlFor="sale-discount">Descuento de esta venta (%)</label><input id="sale-discount" inputMode="decimal" value={saleDiscount} disabled={locked} pattern="[0-9]+([.,][0-9]{1,6})?" maxLength={10} onChange={event => { change(true); setSaleDiscount(event.target.value); }} /></div><p className="sale-hint">Solo esta venta. Se aplica el mayor descuento, sin acumular.</p>{!discountValid && <p className="error-message">Ingresá un porcentaje entre 0 y 100.</p>}</div>}{manualDiscount && <DiscountReasonField id="sale-discount-reason-panel" value={discountReason} onChange={value => { change(true); setDiscountReason(value); }} disabled={locked} seller={seller} />}{missing.map(text => <SaleNote key={text} kind="blocking">{text}</SaleNote>)}{preview.error && <p className="error-message" role="alert">{preview.error}</p>}<PaymentEditor rows={payments} accounts={context.accounts} shift={context.shift} onChange={paymentsChanged} disabled={locked} fillAmount={preview.data?.total ?? calculatedTotal ?? undefined} quoted={preview.data?.payments} creditEnabled={creditUsable(customer)} /><CreditLimitNote quote={preview.data} />{preview.data && <SaleNote>{paymentRuleText(preview.data, { live: true, today: saleDate === today, onAccount: onAccountMode(payments, creditUsable(customer)) })}</SaleNote>}<p className="commerce-note">El descuento por efectivo/transferencia exige que todo el pago use esos medios. Si cambia el total al calcular, ajustá el cobro y volvé a calcular.</p><div className="form-actions"><Button disabled={locked} onClick={() => setPaymentOpen(false)}>Volver al detalle</Button><Button variant="primary" type="submit" disabled={locked || !cartValid || !reasonsReady}>{busy ? 'Calculando…' : 'Calcular y revisar venta'}</Button></div></fieldset></form>}
    </SidePanel>
  </div>;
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
    // F1.3: un efectivo sin importe aplica lo que falta; lo entregado de más es vuelto y no entra a la caja.
    const autoCash = components.length === 1 && components[0]!.method === 'CASH' ? components : components.filter(component => component.method === 'CASH' && !component.amount.trim());
    if (autoCash.length > 1) { setError('Solo un pago en efectivo puede completarse con lo que falta; ingresá el importe de los demás.'); return; }
    for (const component of components) {
      if (component === autoCash[0]) { const tendered = cents(component.tendered); if (tendered === null || tendered <= 0n || !component.accountId) { setError('Completá la cuenta y lo entregado en efectivo.'); return; } continue; }
      const value = cents(component.amount); if (value === null || value <= 0n || !component.accountId) { setError('Completá una cuenta y un importe positivo para cada medio de pago.'); return; }
      if (component.method === 'CASH' && component.tendered.trim()) { const tendered = cents(component.tendered); if (tendered === null || tendered < value) { setError('Lo entregado no alcanza para el importe en efectivo.'); return; } }
      received += value;
    }
    if (autoCash[0]) { const rest = assigned - received, tendered = cents(autoCash[0].tendered)!; if (rest <= 0n) { setError('Los otros medios ya cubren lo aplicado: quitá el pago en efectivo.'); return; } if (tendered < rest) { setError(`Lo entregado no alcanza: faltan ${money(fromCents(rest - tendered))}.`); return; } received += rest; }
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
      const done = await sendTracked<PaymentResponse>('payment', { method: 'POST', path: '/payments', csrfToken: session.csrfToken, userId: session.user.id, body: { ...(review.customerId ? { customerId: review.customerId } : {}), shiftId: context.shift.id, idempotencyKey: operationKey.current, components: review.components, allocations: review.allocations } });
      setNotice(`Cobro de ${money(review.total)} registrado y aplicado.${done.payment?.change && done.payment.change !== '0.00' ? ` Vuelto: ${money(done.payment.change)}.` : ''}`); setReview(null); setComponents([]); setCollectibles([]); setAmounts({}); setSearched(false); setNextCursor(null); setUncertain(false); operationKey.current = '';
    } catch (failure) {
      if (failure instanceof ApiError && (failure.status === 0 || failure.status >= 500)) { setUncertain(true); setError('No recibimos la confirmación. No vuelvas a cargar el cobro ni recargues la página: reintentá esta misma confirmación para recuperar el resultado sin duplicarlo.'); }
      else { setUncertain(false); fail(failure); setReview(null); operationKey.current = ''; }
    } finally { setBusy(false); }
  }
  const recovery = usePendingRecovery<PaymentResponse>('payment', session, onExpired, done => {
    setNotice(`El cobro pendiente quedó registrado y aplicado.${done.payment?.change && done.payment.change !== '0.00' ? ` Vuelto: ${money(done.payment.change)}.` : ''}`);
  });
  const selectedTotal = collectibles.reduce((sum, item) => sum + (cents(amounts[item.id] ?? '') ?? 0n), 0n);
  const heading = <div className="page-heading"><p className="eyebrow">Cuentas corrientes</p><h1>Nuevo cobro</h1><p>Aplicá un cobro a una o varias ventas del mismo cliente, sin duplicar ingresos.</p></div>;
  if (recovery.blocking) return <>{heading}<PendingRecoveryNotice recovery={recovery} /></>;
  return <>
    {heading}<PendingRecoveryNotice recovery={recovery} /><ContextStatus context={context} disabled={locked} />{error && <p className="error-message" role="alert">{error}</p>}{notice && <p className="message" role="status">{notice}</p>}
    <FinancialCorrections session={session} onExpired={onExpired} onPendingChange={setCorrectionPending} kind="payment" disabled={busy||uncertain} />
    <CustomerPicker selected={customer} onChange={chooseCustomer} disabled={locked || loading || moreLoading} onError={fail} allowAnonymous={false} />
    <section className="form-panel"><h2>Buscar comprobantes pendientes</h2><form className="commerce-search" onSubmit={event => void find(event)}>{customer ? <p>Consultar pendientes de <strong>{customer.name}</strong>.</p> : <div><label htmlFor="collection-number">Número exacto de comprobante</label><input id="collection-number" required maxLength={60} value={number} onChange={event => { change(); setNumber(event.target.value); setCollectibles([]); setAmounts({}); setComponents([]); setSearched(false); setNextCursor(null); }} disabled={locked || loading || moreLoading} /></div>}<button className="primary-button" disabled={locked || loading || moreLoading || (!customer && !number.trim())}>{loading ? 'Consultando…' : 'Buscar pendientes'}</button></form>{searched && !collectibles.length && <p role="status">No hay comprobantes pendientes para esa consulta.</p>}</section>
    {!!collectibles.length && <div className="commerce-more"><p className="commerce-note">{collectibles.length} comprobantes cargados. Podés aplicar hasta 200 por cobro.{nextCursor ? ' Hay más comprobantes pendientes para esta consulta.' : ''}</p>{nextCursor && <button type="button" className="secondary-button" disabled={locked || loading || moreLoading} onClick={() => void loadMore()}>{moreLoading ? 'Cargando más…' : 'Cargar más pendientes'}</button>}</div>}
    {!!collectibles.length && <form onSubmit={prepare}><section className="form-panel"><h2>Distribuir el cobro</h2><div className="table-scroll"><table className="commerce-allocations"><caption className="sr-only">Comprobantes pendientes y aplicaciones</caption><thead><tr><th scope="col">Comprobante</th><th scope="col">Cliente</th><th scope="col">Saldo</th><th scope="col">Aplicar</th></tr></thead><tbody>{collectibles.map(item => <tr key={item.id}><td>{item.number}</td><td>{item.name ?? 'Consumidor final'}</td><td>{money(item.pending)}</td><td><label className="sr-only" htmlFor={`allocation-${item.id}`}>Importe a aplicar a {item.number}</label><input id={`allocation-${item.id}`} inputMode="decimal" pattern="[0-9]+([.,][0-9]{1,2})?" maxLength={18} value={amounts[item.id] ?? ''} disabled={locked} onChange={event => { change(); setAmounts(previous => ({ ...previous, [item.id]: event.target.value })); }} /><button type="button" className="text-button" disabled={locked} onClick={() => { change(); setAmounts(previous => ({ ...previous, [item.id]: item.pending })); }}>Aplicar saldo completo</button></td></tr>)}</tbody></table></div><p>Total a aplicar: <strong>{money(fromCents(selectedTotal))}</strong></p></section><section className="form-panel"><h2>Medios del cobro</h2><PaymentEditor rows={components} accounts={context.accounts} shift={context.shift} onChange={rows => { change(); setComponents(rows); }} disabled={locked} fillAmount={selectedTotal > 0n ? fromCents(selectedTotal) : undefined} /></section><button type="submit" className="primary-button" disabled={locked || moreLoading || !context.shift}>Revisar cobro</button></form>}
    {review && <section className="form-panel commerce-review"><h2>Confirmar cobro</h2><p>Total recibido y aplicado: <strong>{money(review.total)}</strong>, en {review.allocations.length} comprobante(s).</p><ul>{review.components.map((component, index) => <li key={index}>{methods[component.method]} · {component.amount ? money(component.amount) : 'lo que falta'}{component.tendered ? ` · entregó ${money(component.tendered)}` : ''} · {context.accounts.find(account => account.id === component.accountId)?.name ?? 'Cuenta seleccionada'}</li>)}</ul><p>Los importes y saldos se comprobarán nuevamente en el servidor. No se permiten anticipos ni sobrantes.</p><div className="form-actions"><button className="primary-button" type="button" disabled={busy || !context.shift} onClick={() => void confirm()}>{busy ? 'Registrando…' : uncertain ? 'Reintentar el mismo cobro' : 'Confirmar cobro'}</button><button className="secondary-button" type="button" disabled={locked} onClick={() => { setReview(null); operationKey.current = ''; }}>Volver a editar</button></div></section>}
  </>;
}

// Corrections retain original documents and append compensating movements.
export function FinancialCorrections({ session, onExpired, onPendingChange, kind, disabled=false }: Props & {kind:'sale'|'payment'|'shift';disabled?:boolean}) {
 const [rows,setRows]=useState<{id:string;number?:string;total:string;pending?:string;cancelledAt?:string|null;reversedAt?:string|null;customerId?:string|null;allocations?:{number?:string;amount:string}[]}[]>([]);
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
 return <section className="form-panel"><h2>Correcciones auditadas de {label}</h2><p>{kind==='sale'?'Para corregir una venta, anulala y registrá la venta correcta. Si estaba pagada, la anulación revierte sus cobros en la misma operación, repone el stock y conserva los renglones originales.':kind==='payment'?'La reversión devuelve el importe completo, reabre los saldos aplicados y conserva el cobro original. Un cobro de consumidor final no se revierte acá: se corrige anulando su venta desde Ventas. El efectivo se devuelve desde la caja menor: queda en el turno abierto si hay uno, o en la caja sin turno; con la caja en cierre no se puede. Los cobros ya acreditados requieren conciliación.':'El ajuste se registra en el turno abierto de la caja (o en la caja sin turno si no hay ninguno) y conserva el cierre original. Usá un importe positivo para ingreso o negativo para retiro.'}</p>
 {error&&<p className="error-message" role="alert">{error}</p>}{notice&&<p className="message" role="status">{notice}</p>}
 {kind!=='shift'&&<><button type="button" className="secondary-button" disabled={locked||loading} onClick={()=>void load(1)}>{loading?'Consultando…':`Consultar historial de ${label}`}</button>{loaded&&!rows.length&&<p>No hay comprobantes.</p>}{!!rows.length&&<div className="table-scroll"><table><caption>Historial de {label}; incluye comprobantes corregidos</caption><thead><tr><th>Comprobante</th><th>Total</th><th>Estado</th><th>Acción</th></tr></thead><tbody>{rows.map(row=><tr key={row.id}><td>{row.number??`Cobro ${row.id}`}{row.allocations?.map((a,index)=><small key={index}>{a.number??'Comprobante'} · {money(a.amount)}</small>)}</td><td>{money(row.total)}</td><td>{row.cancelledAt?'Anulada':row.reversedAt?'Revertido':'Vigente'}</td><td>{kind==='payment'&&row.customerId===null&&!row.reversedAt?<small>Consumidor final: anulá la venta desde Ventas</small>:<button type="button" className="text-button" disabled={locked||!!row.cancelledAt||!!row.reversedAt} onClick={()=>{setTarget(row.id);setReason('');setError('');setNotice('');}}>{kind==='sale'?'Anular':'Revertir'}</button>}</td></tr>)}</tbody></table><div className="form-actions"><button type="button" disabled={locked||loading||page<=1} onClick={()=>void load(page-1)}>Anterior</button><span>Página {page}</span><button type="button" disabled={locked||loading||page*25>=total} onClick={()=>void load(page+1)}>Siguiente</button></div></div>}</>}
 {(target||kind==='shift')&&<form onSubmit={event=>void correct(event)}><h3>{kind==='sale'?'Anular venta':kind==='payment'?'Revertir cobro':'Corregir turno cerrado'}{kind!=='shift'?` ${target}`:''}</h3>{kind==='shift'&&<><label htmlFor="correction-shift-target">Identificador del turno cerrado</label><input id="correction-shift-target" required pattern="[1-9][0-9]*" value={target} disabled={locked} onChange={event=>setTarget(event.target.value)}/><label htmlFor="correction-shift-amount">Importe de la corrección</label><input id="correction-shift-amount" required inputMode="decimal" pattern="-?[0-9]+([.,][0-9]{1,2})?" value={amount} disabled={locked} onChange={event=>setAmount(event.target.value)}/></>}
 <label htmlFor={`correction-${kind}-reason`}>Motivo de la corrección</label><input id={`correction-${kind}-reason`} required minLength={3} maxLength={255} value={reason} disabled={locked} onChange={event=>setReason(event.target.value)}/><div className="form-actions"><button className="primary-button" disabled={busy||disabled} type="submit">{busy?'Registrando…':uncertain?'Reintentar la misma corrección':'Confirmar corrección'}</button>{kind!=='shift'&&<button className="secondary-button" type="button" disabled={locked} onClick={()=>setTarget('')}>Cancelar</button>}</div></form>}
 </section>;
}

/** Detalle del modal "Cambió un precio" (RN-VEN-04). Solo precios de venta, nunca costos (RN-COM-04). */
function PriceChangeDetails({ changes, credit }: { changes: QuoteChanges; credit: boolean }) {
  const title = changes.prices.length ? (changes.prices.length === 1 ? 'Cambió el precio de un producto' : `Cambió el precio de ${changes.prices.length} productos`) : changes.discounts.length ? 'Cambió un descuento' : 'Cambiaron las condiciones de la venta';
  const pendingShown = !/^0(?:\.0+)?$/.test(changes.pendingBefore) || !/^0(?:\.0+)?$/.test(changes.pendingAfter);
  const next = changes.canConfirm ? 'Avisale al cliente el total nuevo antes de confirmar. No se cobra otro importe sin que lo revises.'
    : changes.blockedBy === 'account' ? 'Cambia lo que queda a cuenta corriente del cliente. Revisá el cobro y avisale el total nuevo antes de confirmar.'
    : changes.cashShortBy ? 'Lo que entregó el cliente ya no alcanza para el total nuevo. Avisale el total nuevo y revisá el cobro.'
    : 'El cobro cargado ya no cierra con el total nuevo. Revisalo y avisale al cliente el total nuevo antes de confirmar.';
  return <div className="sale-price-change">
    <Alert tone="warning" title={title}>
      {changes.prices.length || changes.discounts.length ? <ul>
        {changes.prices.map(line => <li key={`p-${line.skuId}`}>{line.name}: de {money(line.before)} a {money(line.after)}</li>)}
        {changes.discounts.map(line => <li key={`d-${line.skuId}`}>{line.name}: descuento de {line.before} % a {line.after} %</li>)}
      </ul> : <p>Cambió una regla de descuento, la fecha u otra condición entre la revisión y la confirmación.</p>}
    </Alert>
    <dl className="commerce-totals sale-price-change-totals">
      <div><dt>Total anterior</dt><dd>{money(changes.totalBefore)}</dd></div>
      <div className="commerce-total"><dt>Total nuevo</dt><dd>{money(changes.totalAfter)}</dd></div>
      {changes.cashShortBy && <div><dt>Falta en efectivo</dt><dd>{changes.cashShortBy === '0.00' ? 'Lo entregado no alcanza' : money(changes.cashShortBy)}</dd></div>}
      {!changes.cashShortBy && (changes.changeBefore || changes.changeAfter) && <div><dt>Vuelto</dt><dd>{changes.changeAfter ? money(changes.changeAfter) : 'Sin vuelto'} <small>(antes, {changes.changeBefore ? money(changes.changeBefore) : 'sin vuelto'})</small></dd></div>}
      {pendingShown && <div><dt>{credit ? 'A cuenta corriente' : 'Saldo pendiente'}</dt><dd>{money(changes.pendingAfter)} <small>(antes, {money(changes.pendingBefore)})</small></dd></div>}
    </dl>
    <p className="sale-price-change-next">{next}</p>
  </div>;
}
