import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError, errorMessage, request, type Session } from './api';
import './products.css';

export type ProductSummary = {
  id: string;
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
};
type ProductsResult = { products: ProductSummary[]; total: number; page: number; pageSize: number };
type Props = { session: Session; onExpired: (error: unknown) => void };
const unitNames: Record<ProductSummary['unit'], string> = { PENDING: 'Pendiente', UNIT: 'Unidad', KG: 'Granel (kg)' };
const priceBases: Record<ProductSummary['unit'], string> = { PENDING: '', UNIT: 'por unidad', KG: 'por kg' };
const stockUnits: Record<ProductSummary['unit'], string> = { PENDING: '', UNIT: 'unidades', KG: 'kg' };

// Display the decimal text supplied by the API without floating-point rounding.
function decimalText(value: string | null | undefined, money = false): string {
  if (value == null) return 'Sin dato';
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value);
  if (!match) return value;
  const sign = match[1] ?? '';
  const integer = (match[2] ?? '0').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  let fraction = (match[3] ?? '').replace(/0+$/, '');
  if (money) fraction = fraction.padEnd(2, '0');
  return `${money ? 'ARS ' : ''}${sign}${integer}${fraction ? `,${fraction}` : ''}`;
}

export function Products({ session, onExpired }: Props) {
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
  const [saving, setSaving] = useState(false);
  const barcodeInput = useRef<HTMLInputElement>(null);
  const expired = useRef(onExpired);
  expired.current = onExpired;
  const canReadCost = session.permissions.includes('finance.read');
  const canEditBarcode = session.permissions.includes('inventory.manage');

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
  const pages = result ? Math.max(1, Math.ceil(result.total / result.pageSize)) : 1;

  return <>
    <div className="page-heading"><p className="eyebrow">CATÁLOGO DEL LOCAL</p><h1>Productos</h1><p>Productos por unidad o a granel, con sus datos de origen.</p></div>
    <section className="form-panel products-panel" aria-labelledby="products-list-title">
      <div className="section-heading"><h2 id="products-list-title">Catálogo de productos</h2><button className="secondary-button" disabled={loading || saving} onClick={() => setRefresh(value => value + 1)}>Actualizar</button></div>
      <form className="products-search" onSubmit={submitSearch} role="search">
        <div><label htmlFor="products-search">Buscar producto</label><input id="products-search" type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Nombre, código, barras, marca o categoría" maxLength={100} disabled={saving} /></div>
        <button className="primary-button" type="submit" disabled={saving}>Buscar</button>
      </form>
      <p className="products-help">El stock conserva las cantidades de origen, sin conversiones ni redondeos.</p>
      {result?.products.some(product => product.unit === 'PENDING') && <p className="products-help">Los productos con modalidad pendiente todavía no tienen una base por unidad o por peso definida.</p>}
      {error && <p className="error-message" role="alert">{error}</p>}
      {notice && <p className="message" role="status">{notice}</p>}
      <div aria-live="polite" aria-busy={loading}>
        {loading ? <p className="products-state" role="status">Cargando productos…</p> : result && result.products.length === 0 ? <p className="products-state">{query ? 'No encontramos productos con esa búsqueda.' : 'Todavía no hay productos cargados.'}</p> : result && <>
          <p className="products-count">{result.total} {result.total === 1 ? 'producto encontrado' : 'productos encontrados'}</p>
          <div className="table-scroll"><table className="products-table"><caption className="sr-only">Productos y datos de catálogo</caption><thead><tr><th scope="col">Código</th><th scope="col">Producto</th><th scope="col">Marca</th><th scope="col">Categoría</th><th scope="col">Barras</th><th scope="col">Modalidad</th><th scope="col">Stock origen</th><th scope="col">Stock actual</th><th scope="col">Precio</th>{canReadCost && <th scope="col">Costo origen</th>}{canEditBarcode && <th scope="col">Acciones</th>}</tr></thead><tbody>{result.products.map(product => <tr key={product.id}><td className="products-code">{product.code}</td><td className="products-name">{product.name}</td><td>{product.brandName || 'Sin dato'}</td><td>{product.category || 'Sin categoría'}</td><td className="products-barcodes">{product.barcodes.length ? product.barcodes.map(code => <span key={code}>{code}</span>) : <span className="products-missing">Sin código</span>}</td><td><span className={`products-unit ${product.unit === 'PENDING' ? 'pending' : ''}`}>{unitNames[product.unit]}</span></td><td className="products-number">{decimalText(product.sourceStock)}{product.sourceStock != null && stockUnits[product.unit] && <small className="products-basis">{stockUnits[product.unit]}</small>}</td><td className="products-number">{decimalText(product.stockAvailable)}{product.stockAvailable != null && stockUnits[product.unit] && <small className="products-basis">{stockUnits[product.unit]}</small>}</td><td className="products-number">{decimalText(product.price, true)}{product.price != null && priceBases[product.unit] && <small className="products-basis">{priceBases[product.unit]}</small>}</td>{canReadCost && <td className="products-number">{decimalText(product.cost, true)}</td>}{canEditBarcode && <td><button type="button" className="text-button" disabled={saving} aria-label={`Editar código de barras de ${product.name}`} onClick={() => edit(product)}>Editar barras</button></td>}</tr>)}</tbody></table></div>
          <nav className="products-pagination" aria-label="Páginas de productos"><button type="button" className="secondary-button" disabled={page <= 1 || saving} onClick={() => { setPage(value => value - 1); setEditing(null); }}>Anterior</button><span>Página {page} de {pages}</span><button type="button" className="secondary-button" disabled={page >= pages || saving} onClick={() => { setPage(value => value + 1); setEditing(null); }}>Siguiente</button></nav>
        </>}
      </div>
    </section>
    {editing && canEditBarcode && <section className="form-panel narrow-panel products-edit" aria-labelledby="product-barcode-title"><h2 id="product-barcode-title">Código de barras de {editing.name}</h2><p className="form-description">Ingresá el código que corresponde a este producto. Los códigos compartidos del catálogo original se dejaron vacíos para revisarlos manualmente.</p>{editing.barcodes.length > 1 && <p className="message">Al guardar se reemplazarán los códigos actuales por el único código ingresado.</p>}<form onSubmit={event => void saveBarcode(event)} aria-busy={saving}><fieldset disabled={saving}><label htmlFor="product-barcode">Código de barras</label><input ref={barcodeInput} id="product-barcode" type="text" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={100} value={barcode} onChange={event => setBarcode(event.target.value)} aria-describedby="product-barcode-help" /><small id="product-barcode-help" className="products-edit-help">Se conservan los ceros iniciales. Dejalo vacío para quitar el código. No se puede usar un código asignado a otro producto.</small><div className="form-actions"><button type="submit" className="primary-button">{saving ? 'Guardando…' : 'Guardar código'}</button><button type="button" className="secondary-button" onClick={() => { setEditing(null); setBarcode(''); }}>Cancelar</button></div></fieldset></form></section>}
  </>;
}

export default Products;
