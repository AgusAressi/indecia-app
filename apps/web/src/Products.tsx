import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError, errorMessage, request, type Session } from './api';
import './products.css';
import './expiry.css';
import { Ban, Barcode, CalendarClock, Ellipsis, Info, Layers, Pencil, Plus, RefreshCw, RotateCcw, Trash2, TriangleAlert } from 'lucide-react';
import { Button, Dropdown, Modal, ModuleHeader, TextInput, type DropdownItem } from './ui';
import { daysApply, daysText, EXPIRY_TYPE_LABELS, expiryFields, formFrom, productDaysView, productExpiryChange, productTypeView, type ExpiryChoice, type ExpiryForm, type ProductExpiry } from './features/expiry/expiry';
import { ExpiryValue } from './features/expiry/ExpiryValue';
import { useAuditedChange } from './features/settings/useAuditedChange';
import { canViewLots } from './features/lots/lots';
import { ProductLotsModal } from './features/lots/ProductLots';
import { canSeeWriteOffCost, canWriteOff } from './features/stock/stock';
import { stockUnit } from './features/products/stockUnit';

export type ProductSummary = {
  id: string;
  active?: boolean;
  code: string;
  name: string;
  barcodes: string[];
  brandName: string | null;
  category: string | null;
  unit: 'PENDING' | 'UNIT' | 'KG';
  sourceStock: string | null;
  stockAvailable?: string | null;
  price: string | null;
  cost?: string | null;
  /** F2.1: el vencimiento que vale y la excepción propia; lo reciben todos los roles. */
  expiry?: ProductExpiry;
};
type ProductsResult = { products: ProductSummary[]; total: number; page: number; pageSize: number };
type Props = { session: Session; onExpired: (error: unknown) => void; onPendingChange?: (pending: boolean) => void };
const unitNames: Record<ProductSummary['unit'], string> = { PENDING: 'Pendiente', UNIT: 'Unidad', KG: 'Granel (kg)' };
const priceBases: Record<ProductSummary['unit'], string> = { PENDING: '', UNIT: 'por unidad', KG: 'por kg' };

// Display the decimal text supplied by the API without floating-point rounding.
function decimalText(value: string | null | undefined, money = false): string {
  if (value == null) return 'Sin dato';
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value);
  if (!match) return value;
  const sign = match[1] ?? '';
  const integer = (match[2] ?? '0').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  let fraction = (match[3] ?? '').replace(/0+$/, '');
  if (money) fraction = fraction.padEnd(2, '0');
  return `${money ? '$ ' : ''}${sign}${integer}${fraction ? `,${fraction}` : ''}`;
}

export function Products({ session, onExpired, onPendingChange }: Props) {
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [result, setResult] = useState<ProductsResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState<ProductSummary | null>(null);
  const [barcode, setBarcode] = useState('');
  const [form, setForm] = useState<{ id?: string; code: string; name: string; brandName: string; unit: ProductSummary['unit']; price: string; reason: string } | null>(null);
  const [pending, setPending] = useState<{ product: ProductSummary; remove: boolean } | null>(null);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const barcodeInput = useRef<HTMLInputElement>(null);
  const expired = useRef(onExpired);
  expired.current = onExpired;
  const canReadCost = session.permissions.includes('finance.read');
  const canEditBarcode = session.permissions.includes('inventory.manage');
  // F2.3: los lotes los ven los tres roles (`inventory.read`), sin costo; el servidor vuelve a controlar el permiso.
  const canLots = canViewLots(session.permissions);
  const [lotsOf, setLotsOf] = useState<ProductSummary | null>(null);
  // F2.6: "Dar de baja" desde los lotes (`stock.writeoff`, los tres roles). Si se dio de baja algo, al cerrar se relee el stock.
  const writeOff = canWriteOff(session.permissions) ? { csrfToken: session.csrfToken, showCost: canSeeWriteOffCost(session.permissions) } : undefined;
  const lotsChanged = useRef(false);
  // F2.1: la excepción de vencimiento del producto (solo A y S, `inventory.manage`; el servidor lo vuelve a controlar).
  const expiryChange = useAuditedChange(session.csrfToken, onExpired, onPendingChange);
  const [expiryEditing, setExpiryEditing] = useState<(ProductSummary & { expiry: ProductExpiry }) | null>(null), [expiryForm, setExpiryForm] = useState<ExpiryForm>({ type: 'INHERIT', days: '' }), [expiryReason, setExpiryReason] = useState('');
  const expiryLocked = expiryChange.pending;

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError(''); setResult(null);
    const params = new URLSearchParams({ q: query, page: String(page), pageSize: '25' });
    void request<ProductsResult>(`/products?${params}`, { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) {
        setResult(data);
        const lastPage = Math.max(1, Math.ceil(data.total / data.pageSize));
        if (page > lastPage) setPage(lastPage);
      }
    }).catch(failure => {
      if (!controller.signal.aborted) { expired.current(failure); setError(errorMessage(failure)); }
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [query, page, refresh]);

  useEffect(() => {
    if (editing) { barcodeInput.current?.focus(); barcodeInput.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  }, [editing]);

  function submitSearch(event: FormEvent) {
    event.preventDefault(); setPage(1); setQuery(search.trim()); setNotice(''); setEditing(null);
    setRefresh(value => value + 1);
  }
  function edit(product: ProductSummary) {
    setEditing(product); setBarcode(product.barcodes[0] ?? ''); setError(''); setNotice('');
  }
  async function saveBarcode(event: FormEvent) {
    event.preventDefault();
    if (!editing || !canEditBarcode) return;
    setSaving(true); setError(''); setNotice('');
    try {
      await request(`/products/${encodeURIComponent(editing.id)}`, { method: 'PATCH', csrfToken: session.csrfToken, body: { barcode: barcode.trim() || null } });
      setEditing(null); setBarcode(''); setNotice('Código de barras actualizado.'); setRefresh(value => value + 1);
    } catch (failure) {
      expired.current(failure);
      setError(failure instanceof ApiError && failure.status === 409 ? 'Ese código de barras ya está asignado a otro producto.' : errorMessage(failure));
    } finally { setSaving(false); }
  }
  function editDetails(product?: ProductSummary) {
    setEditing(null); setPending(null); setError('');
    setForm({ ...(product ? { id: product.id } : {}), code: product?.code ?? '', name: product?.name ?? '', brandName: product?.brandName ?? '', unit: product?.unit ?? 'UNIT', price: product?.price ?? '0', reason: '' });
  }
  async function saveDetails(event: FormEvent) {
    event.preventDefault(); if (!form) return;
    setSaving(true); setError('');
    try {
      const { id, ...fields } = form;
      await request(id ? `/products/${encodeURIComponent(id)}/details` : '/products', { method: id ? 'PATCH' : 'POST', csrfToken: session.csrfToken, body: { ...fields, brandName: fields.brandName.trim() || null } });
      setForm(null); setNotice('Producto guardado.'); setRefresh(value => value + 1);
    } catch (failure) { expired.current(failure); setError(errorMessage(failure)); }
    finally { setSaving(false); }
  }
  async function changeState(event: FormEvent) {
    event.preventDefault(); if (!pending) return;
    setSaving(true); setError('');
    try {
      await request(`/products/${encodeURIComponent(pending.product.id)}${pending.remove ? '' : '/details'}`, { method: pending.remove ? 'DELETE' : 'PATCH', csrfToken: session.csrfToken, body: { reason, ...(pending.remove ? {} : { active: pending.product.active === false }) } });
      setPending(null); setReason(''); setNotice('Estado del producto actualizado. Se conservaron sus referencias históricas.'); setRefresh(value => value + 1);
    } catch (failure) { expired.current(failure); setError(errorMessage(failure)); }
    finally { setSaving(false); }
  }
  function editExpiry(product: ProductSummary) {
    if (expiryLocked || !product.expiry) return;
    expiryChange.clear(); setNotice(''); setError(''); setExpiryReason('');
    setExpiryForm(formFrom({ expiryType: product.expiry.productType, nearExpiryDays: product.expiry.productNearDays }));
    setExpiryEditing({ ...product, expiry: product.expiry });
  }
  function closeExpiry() { if (!expiryLocked) { setExpiryEditing(null); expiryChange.clear(); } }
  // Sin excepción propia de tipo, "Hereda" vuelve al tipo que vale hoy; con excepción, el heredado no se conoce desde acá.
  const expiryInheritedType = expiryEditing && expiryEditing.expiry.productType === null ? expiryEditing.expiry.type : null;
  const expiryDaysEditable = daysApply(expiryForm, expiryInheritedType);
  async function saveExpiry(event: FormEvent) {
    event.preventDefault();
    if (!expiryEditing || !canEditBarcode) return;
    const own = { expiryType: expiryEditing.expiry.productType, nearExpiryDays: expiryEditing.expiry.productNearDays };
    const fields = expiryFields(expiryForm, own, { typeRequired: false, daysApply: expiryDaysEditable });
    if (!fields.ok) { expiryChange.setError(fields.error); return; }
    const id = expiryEditing.id, name = expiryEditing.name;
    if (await expiryChange.apply(() => productExpiryChange(id, fields.fields, expiryReason, crypto.randomUUID()))) {
      setExpiryEditing(null); setNotice(`Vencimiento de ${name} actualizado. El cambio quedó auditado con su motivo.`); setRefresh(value => value + 1);
    }
  }
  const pages = result ? Math.max(1, Math.ceil(result.total / result.pageSize)) : 1;
  // Productos en escritorio (Agus, 21/11/2026): las acciones de cada fila van en un menú "…", como en Clientes y
  // proveedores. Son las mismas acciones, con las mismas condiciones de permiso y de deshabilitado que tenían los botones.
  function rowActions(product: ProductSummary): DropdownItem[] {
    const busy = saving || expiryLocked;
    const items: DropdownItem[] = [];
    if (canLots) items.push({ id: 'lots', label: 'Lotes', icon: Layers, disabled: busy, onSelect: () => setLotsOf(product) });
    if (canEditBarcode) {
      items.push({ id: 'barcode', label: 'Editar barras', icon: Barcode, disabled: busy, onSelect: () => edit(product) });
      items.push({ id: 'details', label: 'Editar producto', icon: Pencil, disabled: busy, onSelect: () => editDetails(product) });
      if (product.expiry) items.push({ id: 'expiry', label: 'Vencimiento', icon: CalendarClock, disabled: busy, onSelect: () => editExpiry(product) });
      items.push({ id: 'state', label: product.active === false ? 'Reactivar' : 'Deshabilitar', icon: product.active === false ? RotateCcw : Ban, disabled: busy, onSelect: () => { setPending({ product, remove: false }); setReason(''); setForm(null); } });
      items.push({ kind: 'separator', id: 'separator' });
      items.push({ id: 'remove', label: 'Borrar', icon: Trash2, danger: true, disabled: busy, onSelect: () => { setPending({ product, remove: true }); setReason(''); setForm(null); } });
    }
    return items;
  }

  return <>
    <ModuleHeader title="Productos" description="Productos por unidad o a granel, con sus datos de origen." actions={<><Button disabled={loading || saving} onClick={() => setRefresh(value => value + 1)}><RefreshCw size={16} strokeWidth={1.6} aria-hidden="true" />Actualizar</Button>{canEditBarcode && <Button variant="primary" disabled={saving} onClick={() => editDetails()}><Plus size={16} strokeWidth={1.6} aria-hidden="true" />Crear producto</Button>}</>} />
    <section className="ui-data-panel products-panel" aria-labelledby="products-list-title">
      <h2 id="products-list-title" className="ui-sr-only">Catálogo de productos</h2>
      <form className="products-search" onSubmit={submitSearch} role="search">
        <div><label htmlFor="products-search">Buscar producto</label><input id="products-search" type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Nombre, código, barras, marca o categoría" maxLength={100} disabled={saving} /></div>
        <Button variant="primary" type="submit" disabled={saving}>Buscar</Button>
      </form>
      <p className="products-help">El stock conserva las cantidades de origen, sin conversiones ni redondeos.</p>
      {result?.products.some(product => product.unit === 'PENDING') && <p className="products-help">Los productos con modalidad pendiente todavía no tienen una base por unidad o por peso definida.</p>}
      {error && <p className="error-message" role="alert">{error}</p>}
      {notice && <p className="message" role="status">{notice}</p>}
      <div aria-live="polite" aria-busy={loading}>
        {loading ? <p className="products-state" role="status">Cargando productos…</p> : result && result.products.length === 0 ? <p className="products-state">{query ? 'No encontramos productos con esa búsqueda.' : 'Todavía no hay productos cargados.'}</p> : result && <>
          <p className="products-count">{result.total} {result.total === 1 ? 'producto encontrado' : 'productos encontrados'}</p>
          <div className="table-scroll"><table className="products-table" role="table"><caption className="sr-only">Productos y datos de catálogo</caption><thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">Producto</th><th role="columnheader" scope="col">Barras</th><th role="columnheader" scope="col">Modalidad</th><th role="columnheader" scope="col" className="products-number">Stock</th><th role="columnheader" scope="col">Vencimiento</th><th role="columnheader" scope="col" className="products-number">Precio</th>{canReadCost && <th role="columnheader" scope="col" className="products-number">Costo origen</th>}{(canEditBarcode || canLots) && <th role="columnheader" scope="col" className="products-actions"><span className="ui-sr-only">Acciones</span></th>}</tr></thead><tbody role="rowgroup">{result.products.map(product => <tr key={product.id} role="row"><td className="products-name" role="cell"><strong>{product.name}</strong><small className="products-meta"><span className="products-code">{product.code}</span> · {product.brandName || 'Sin marca'} · {product.category || 'Sin categoría'}</small>{product.active === false && <small className="products-disabled">Deshabilitado</small>}</td><td className="products-barcodes" data-label="Barras" role="cell">{product.barcodes.length ? product.barcodes.map(code => <span key={code}>{code}</span>) : <span className="products-missing">Sin código</span>}</td><td data-label="Modalidad" role="cell"><span className={`products-unit ${product.unit === 'PENDING' ? 'pending' : ''}`}>{unitNames[product.unit]}</span></td><td className="products-number" data-label="Stock" role="cell"><span className="products-stock">{decimalText(product.stockAvailable)}{product.stockAvailable != null && stockUnit(product.unit, product.stockAvailable) ? ` ${stockUnit(product.unit, product.stockAvailable)}` : ''}</span><small className="products-basis">Origen: {decimalText(product.sourceStock)}{product.sourceStock != null && stockUnit(product.unit, product.sourceStock) ? ` ${stockUnit(product.unit, product.sourceStock)}` : ''}</small></td><td data-label="Vencimiento" role="cell">{product.expiry ? <span className="products-expiry"><ExpiryValue value={productTypeView(product.expiry)} /><small>{productDaysView(product.expiry).notApplicable ? 'Aviso: no aplica' : <>Aviso: <ExpiryValue value={productDaysView(product.expiry)} suffix="antes" /></>}</small></span> : 'Sin dato'}</td><td className="products-number" data-label="Precio" role="cell">{decimalText(product.price, true)}{product.price != null && priceBases[product.unit] && <small className="products-basis">{priceBases[product.unit]}</small>}</td>{canReadCost && <td className="products-number" data-label="Costo origen" role="cell">{decimalText(product.cost, true)}</td>}{(canEditBarcode || canLots) && <td className="products-actions" role="cell"><Dropdown label={`Acciones de ${product.name}`} items={rowActions(product)} trigger={props => <Button {...props} size="sm" variant="tertiary" aria-label={`Acciones de ${product.name}`}><Ellipsis size={16} strokeWidth={1.6} aria-hidden="true" /></Button>} /></td>}</tr>)}</tbody></table></div>
          <nav className="products-pagination" aria-label="Páginas de productos"><button type="button" className="secondary-button" disabled={page <= 1 || saving} onClick={() => { setPage(value => value - 1); setEditing(null); }}>Anterior</button><span>Página {page} de {pages}</span><button type="button" className="secondary-button" disabled={page >= pages || saving} onClick={() => { setPage(value => value + 1); setEditing(null); }}>Siguiente</button></nav>
        </>}
      </div>
    </section>
    {form && canEditBarcode && <Modal open width={900} title={form.id ? "Editar producto" : "Crear producto"} preventClose={saving} onClose={() => { if (!saving) setForm(null); }}>{error && <p className="error-message" role="alert">{error}</p>}<section className="form-panel narrow-panel"><h2>{form.id ? 'Editar producto' : 'Crear producto'}</h2><form onSubmit={event => void saveDetails(event)}><fieldset disabled={saving}>
      <label htmlFor="product-code">Código</label><input id="product-code" required maxLength={100} value={form.code} onChange={e => setForm({ ...form, code: e.target.value })} />
      <label htmlFor="product-name">Nombre del producto</label><input id="product-name" required maxLength={191} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
      <label htmlFor="product-brand">Marca</label><input id="product-brand" maxLength={191} value={form.brandName} onChange={e => setForm({ ...form, brandName: e.target.value })} />
      <label htmlFor="product-unit">Modalidad</label><select id="product-unit" value={form.unit} onChange={e => setForm({ ...form, unit: e.target.value as ProductSummary['unit'] })}><option value="UNIT">Unidad</option><option value="KG">Granel (kg)</option><option value="PENDING">Pendiente</option></select><small>La modalidad solo puede cambiarse sin stock inicial ni operaciones vinculadas.</small>
      <label htmlFor="product-price">Precio ($)</label><input id="product-price" required inputMode="decimal" pattern="[0-9]+([.][0-9]{1,6})?" value={form.price} onChange={e => setForm({ ...form, price: e.target.value })} />
      <label htmlFor="product-reason">Motivo</label><input id="product-reason" required minLength={3} maxLength={500} value={form.reason} onChange={e => setForm({ ...form, reason: e.target.value })} /><div className="form-actions"><button className="primary-button">Guardar producto</button><button type="button" className="secondary-button" onClick={() => setForm(null)}>Cancelar</button></div>
    </fieldset></form></section></Modal>}
    {pending && <Modal open width={560} title={pending.remove ? "Borrar producto" : "Cambiar estado del producto"} preventClose={saving} onClose={() => { if (!saving) setPending(null); }}>{error && <p className="error-message" role="alert">{error}</p>}<section className="form-panel narrow-panel"><h2>{pending.remove ? 'Borrar' : pending.product.active === false ? 'Reactivar' : 'Deshabilitar'} {pending.product.name}</h2><p>{pending.remove ? 'El producto dejará de aparecer en el catálogo. Las ventas, precios y demás referencias históricas se conservan.' : 'Los productos deshabilitados no pueden venderse y pueden reactivarse desde este catálogo.'}</p><form onSubmit={event => void changeState(event)}><fieldset disabled={saving}><label htmlFor="product-state-reason">Motivo del cambio</label><input id="product-state-reason" required minLength={3} maxLength={500} value={reason} onChange={e => setReason(e.target.value)} /><div className="form-actions"><button className="primary-button">Confirmar cambio</button><button type="button" className="secondary-button" onClick={() => setPending(null)}>Cancelar</button></div></fieldset></form></section></Modal>}
    {expiryEditing && canEditBarcode && <Modal open width={560} className="expiry-modal" title={`Vencimiento de ${expiryEditing.name}`} preventClose={expiryLocked} onClose={closeExpiry}
      footer={<><Button disabled={expiryLocked} onClick={closeExpiry}>Cancelar</Button><Button variant="primary" type="submit" form="product-expiry-form" disabled={expiryChange.busy}>{expiryChange.busy ? 'Guardando…' : expiryChange.uncertain ? 'Reintentar el mismo cambio' : 'Guardar cambio'}</Button></>}>
      <form id="product-expiry-form" className="expiry-form" onSubmit={event => void saveExpiry(event)} aria-busy={expiryChange.busy}>
        <dl className="expiry-current">
          <dt>Tipo hoy</dt><dd><ExpiryValue value={productTypeView(expiryEditing.expiry)} /></dd>
          <dt>Aviso hoy</dt><dd><ExpiryValue value={productDaysView(expiryEditing.expiry)} suffix="de anticipación" /></dd>
        </dl>
        <p className="expiry-level">Por defecto el producto hereda de su subrubro y su rubro{expiryEditing.category ? ` (${expiryEditing.category})` : ''}. Cargá una excepción solo si este producto es distinto.</p>
        {/* Mientras la respuesta es incierta los campos quedan fijos: el reintento manda exactamente lo mismo. */}
        <fieldset disabled={expiryLocked}>
          <div className="ui-field">
            <label className="ui-label" htmlFor="product-expiry-type">Tipo de vencimiento</label>
            <select id="product-expiry-type" value={expiryForm.type} onChange={event => setExpiryForm({ ...expiryForm, type: event.target.value as ExpiryChoice })}>
              <option value="INHERIT">{expiryInheritedType ? `Hereda de su categoría (${EXPIRY_TYPE_LABELS[expiryInheritedType]})` : 'Hereda de su categoría'}</option>
              <option value="SHORT">{EXPIRY_TYPE_LABELS.SHORT}</option><option value="NORMAL">{EXPIRY_TYPE_LABELS.NORMAL}</option><option value="NONE">{EXPIRY_TYPE_LABELS.NONE}</option>
            </select>
          </div>
          {expiryDaysEditable
            ? <TextInput id="product-expiry-days" label='Avisar "vence pronto" con cuántos días de anticipación' description={`Número entero de 1 a 365. Vacío = hereda${expiryEditing.expiry.productNearDays === null && expiryEditing.expiry.nearDays !== null ? ` (hoy, ${daysText(expiryEditing.expiry.nearDays)})` : ''}.`} inputMode="numeric" pattern="[0-9]{1,3}" maxLength={3} placeholder="Hereda" value={expiryForm.days} onChange={event => setExpiryForm({ ...expiryForm, days: event.target.value })} />
            : <div className="ui-field"><span className="ui-label">Avisar "vence pronto" con cuántos días de anticipación</span><p className="expiry-not-applicable"><Info size={14} aria-hidden="true" />No aplica: con "No vence" no se avisa. Si había días cargados, se conservan pero no se usan.</p></div>}
          {(expiryEditing.expiry.productType !== null || expiryEditing.expiry.productNearDays !== null) && <div className="expiry-actions"><Button onClick={() => setExpiryForm({ type: 'INHERIT', days: '' })}>Quitar la excepción y volver a heredar</Button></div>}
          <TextInput id="product-expiry-reason" label="Motivo del cambio" required minLength={3} maxLength={255} value={expiryReason} onChange={event => setExpiryReason(event.target.value)} />
        </fieldset>
      </form>
      {expiryChange.error && <p className="error-message" role="alert"><TriangleAlert size={14} aria-hidden="true" /> {expiryChange.error}</p>}
    </Modal>}
    {lotsOf && canLots && <ProductLotsModal product={{ id: lotsOf.id, name: lotsOf.name, unit: lotsOf.unit }} writeOff={writeOff} onStockChanged={() => { lotsChanged.current = true; }} onClose={() => { setLotsOf(null); if (lotsChanged.current) { lotsChanged.current = false; setRefresh(value => value + 1); } }} onExpired={onExpired} />}
    {editing && canEditBarcode && <Modal open width={640} title="Editar código de barras" preventClose={saving} onClose={() => { if (!saving) setEditing(null); }}>{error && <p className="error-message" role="alert">{error}</p>}<section className="form-panel narrow-panel products-edit" aria-labelledby="product-barcode-title"><h2 id="product-barcode-title">Código de barras de {editing.name}</h2><p className="form-description">Ingresá el código que corresponde a este producto. Los códigos compartidos del catálogo original se dejaron vacíos para revisarlos manualmente.</p>{editing.barcodes.length > 1 && <p className="message">Al guardar se reemplazarán los códigos actuales por el único código ingresado.</p>}<form onSubmit={event => void saveBarcode(event)} aria-busy={saving}><fieldset disabled={saving}><label htmlFor="product-barcode">Código de barras</label><input ref={barcodeInput} id="product-barcode" type="text" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={100} value={barcode} onChange={event => setBarcode(event.target.value)} aria-describedby="product-barcode-help" /><small id="product-barcode-help" className="products-edit-help">Se conservan los ceros iniciales. Dejalo vacío para quitar el código. No se puede usar un código asignado a otro producto.</small><div className="form-actions"><button type="submit" className="primary-button">{saving ? 'Guardando…' : 'Guardar código'}</button><button type="button" className="secondary-button" onClick={() => { setEditing(null); setBarcode(''); }}>Cancelar</button></div></fieldset></form></section></Modal>}
  </>;
}

export default Products;
