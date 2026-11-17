import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, Calculator, CircleCheck, CircleX, RefreshCw } from 'lucide-react';
import { errorMessage } from '../../api';
import { Alert, Button, Modal, TextInput } from '../../ui';
import { useAuditedChange } from '../settings/useAuditedChange';
import { listProductLots } from '../lots/lotsApi';
import { lotRow, quantityWithUnit, type ProductLot, type StockUnit } from '../lots/lots';
import { checkCountQuantity, countChange, differenceText, positive, reasonError, signedQuantity, type CountAdjustment } from './stock';
import './stock.css';

export type CountProduct = { skuId: string; name: string; code: string; unit: StockUnit; total: string; inLots: string; withoutLot: string };
type Props = {
  product: CountProduct; csrfToken: string; onExpired: (error: unknown) => void; onPendingChange?: (pending: boolean) => void;
  onClose: () => void; onDone: () => void;
};

/**
 * F2.6 · Ajuste por conteo de un producto (RF-VTO-15, D-17), solo A y S. Se cuenta el producto entero (el balde sin lote
 * vuelve a 0 y los lotes pasan a sumar lo contado) o un lote concreto. Motivo obligatorio. Lo que había en el sistema, la
 * diferencia y el lote nuevo del sobrante los devuelve la API: la pantalla no los calcula.
 */
export function CountModal({ product, csrfToken, onExpired, onPendingChange, onClose, onDone }: Props) {
  const change = useAuditedChange(csrfToken, onExpired, onPendingChange);
  const [lots, setLots] = useState<ProductLot[] | null>(null), [lotsError, setLotsError] = useState(''), [lotsRefresh, setLotsRefresh] = useState(0);
  const [lotId, setLotId] = useState(''), [counted, setCounted] = useState(''), [reason, setReason] = useState('');
  const [step, setStep] = useState<'form' | 'confirm' | 'result'>('form'), [formError, setFormError] = useState(''), [checked, setChecked] = useState('');
  const [result, setResult] = useState<CountAdjustment | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const expired = useRef(onExpired); expired.current = onExpired;
  useEffect(() => { if (step !== 'form') headingRef.current?.focus(); }, [step]);
  // Los lotes activos con saldo, para contar uno solo (opcional). Sin costo (F2.3).
  useEffect(() => {
    const controller = new AbortController();
    setLotsError('');
    void listProductLots(product.skuId, controller.signal).then(data => { if (!controller.signal.aborted) setLots(data.lots.filter(lot => lot.state === 'ACTIVE' && positive(lot.balance))); })
      .catch(failure => { if (!controller.signal.aborted) { expired.current(failure); setLotsError(errorMessage(failure)); } });
    return () => controller.abort();
  }, [product.skuId, lotsRefresh]);

  const lot = lots?.find(item => item.id === lotId) ?? null;
  const lotLabel = (item: ProductLot) => { const row = lotRow(item, product.unit); return `${row.code} · vence ${row.expires} · saldo ${row.balance}`; };

  function review(event: FormEvent) {
    event.preventDefault();
    const check = checkCountQuantity(counted, product.unit);
    if (check.error !== null) { setFormError(check.error); return; }
    const problem = reasonError(reason);
    if (problem) { setFormError(problem); return; }
    setFormError(''); setChecked(check.value); setStep('confirm');
  }
  async function confirm() {
    const done: { value: CountAdjustment | null } = { value: null };
    const ok = await change.apply(() => countChange([{ skuId: product.skuId, lotId: lotId || null, counted: checked }], reason, crypto.randomUUID()),
      response => { done.value = (response as { adjustments: CountAdjustment[] }).adjustments[0] ?? null; });
    if (ok) { setResult(done.value); setStep('result'); onDone(); }
  }

  const system = <dl className="stock-summary">
    <div><dt>Producto</dt><dd>{product.name} ({product.code})</dd></div>
    <div><dt>En lotes</dt><dd className="stock-number">{quantityWithUnit(product.inLots, product.unit)}</dd></div>
    <div><dt>Sin lote</dt><dd className="stock-number">{signedQuantity(product.withoutLot, product.unit)}</dd></div>
    <div><dt>Total en el sistema</dt><dd className="stock-number">{quantityWithUnit(product.total, product.unit)}</dd></div>
  </dl>;

  return <Modal open width={620} title={`Ajuste por conteo · ${product.name}`} preventClose={change.pending} onClose={onClose}>
    {step === 'result' ? <div className="stock-form">
      <h3 className="stock-form-title" tabIndex={-1} ref={headingRef}><CircleCheck size={18} aria-hidden="true" className="stock-ok-icon" /> Ajuste registrado</h3>
      {result ? <dl className="stock-summary stock-summary-strong">
        <div><dt>{result.lotId ? 'Había en el lote' : 'Había en el sistema'}</dt><dd className="stock-number">{quantityWithUnit(result.system, product.unit)}</dd></div>
        <div><dt>Contaste</dt><dd className="stock-number">{quantityWithUnit(result.counted, product.unit)}</dd></div>
        <div><dt>Diferencia</dt><dd className="stock-number">{differenceText(result.net, product.unit)}</dd></div>
      </dl> : <p className="stock-help">El ajuste quedó registrado.</p>}
      {result?.countLotId && <p className="stock-help">Lo que sobró quedó en un lote nuevo de conteo, sin fecha de vencimiento.</p>}
      <p className="stock-help">Quedó con tu nombre, la fecha y el motivo. No se borra: si hubo un error, se corrige con otro conteo.</p>
      <div className="stock-actions"><Button variant="primary" autoFocus onClick={onClose}>Listo</Button></div>
    </div>
    : step === 'confirm' ? <div className="stock-form" aria-busy={change.busy}>
      <h3 className="stock-form-title" tabIndex={-1} ref={headingRef}>¿Confirmás el ajuste?</h3>
      <dl className="stock-summary stock-summary-strong">
        <div><dt>Qué contaste</dt><dd>{lot ? `Lote ${lotRow(lot, product.unit).code}` : 'El producto entero'}</dd></div>
        <div><dt>{lot ? 'Saldo del lote' : 'Total en el sistema'}</dt><dd className="stock-number">{quantityWithUnit(lot ? lot.balance : product.total, product.unit)}</dd></div>
        <div><dt>Contaste</dt><dd className="stock-number">{quantityWithUnit(checked, product.unit)}</dd></div>
        <div><dt>Motivo</dt><dd>{reason.trim()}</dd></div>
      </dl>
      <p className="stock-help">{lot ? 'Solo ese lote pasa a lo que contaste.' : 'El stock sin lote vuelve a 0 y los lotes pasan a sumar lo que contaste: si falta, se descuenta de los que vencen primero; si sobra, va a un lote nuevo sin fecha.'} La diferencia la calcula el sistema al confirmar, con el stock de ese momento.</p>
      {change.error && (change.uncertain
        ? <Alert tone="danger" title="No sabemos si se registró el ajuste"><p>{change.error} Si cerrás sin reintentar, actualizá el control de stock antes de volver a contar.</p></Alert>
        : <p className="stock-error" role="alert"><CircleX size={16} aria-hidden="true" />{change.error}</p>)}
      <div className="stock-actions">
        <Button variant="primary" disabled={change.busy} onClick={() => void confirm()}>{change.uncertain ? <RefreshCw size={16} aria-hidden="true" /> : <Calculator size={16} aria-hidden="true" />}{change.busy ? 'Registrando…' : change.uncertain ? 'Reintentar el mismo ajuste' : 'Confirmar ajuste'}</Button>
        {change.uncertain
          ? <Button disabled={change.busy} onClick={onClose}>Cerrar sin reintentar</Button>
          : <Button disabled={change.busy} onClick={() => { change.clear(); setStep('form'); }}><ArrowLeft size={16} aria-hidden="true" />Volver a editar</Button>}
      </div>
    </div>
    : <form className="stock-form" onSubmit={review} noValidate>
      {system}
      <div className="ui-field">
        <label className="ui-label" htmlFor="count-lot">Qué contaste</label>
        <select id="count-lot" value={lotId} disabled={!lots} aria-describedby="count-lot-help" onChange={event => { setLotId(event.target.value); setFormError(''); }}>
          <option value="">El producto entero (todos los lotes y lo sin lote)</option>
          {lots?.map(item => <option key={item.id} value={item.id}>{`Solo el lote ${lotLabel(item)}`}</option>)}
        </select>
        <small className="ui-help" id="count-lot-help">{lots === null && !lotsError ? 'Cargando lotes…' : 'Lo habitual es contar el producto entero. Elegí un lote solo si contaste ese lote separado.'}</small>
      </div>
      {lotsError && <Alert tone="warning" title="No se pudieron cargar los lotes" actions={<Button onClick={() => setLotsRefresh(value => value + 1)}><RefreshCw size={16} aria-hidden="true" />Reintentar</Button>}><p>{lotsError} Podés contar el producto entero igual.</p></Alert>}
      <TextInput label={`Cantidad contada${product.unit === 'KG' ? ' (kg)' : product.unit === 'UNIT' ? ' (unidades)' : ''}`} inputMode="decimal" autoComplete="off" autoFocus maxLength={20}
        description={product.unit === 'KG' ? 'Hasta tres decimales. 0 si no hay.' : 'Unidades enteras. 0 si no hay.'} value={counted} onChange={event => { setCounted(event.target.value); setFormError(''); }} />
      <TextInput label="Motivo" required minLength={3} maxLength={255} placeholder="Ej.: faltante vendido sin lote" description="No anotes datos de clientes." value={reason} onChange={event => { setReason(event.target.value); setFormError(''); }} />
      {formError && <p className="stock-error" role="alert"><CircleX size={16} aria-hidden="true" />{formError}</p>}
      <div className="stock-actions">
        <Button type="submit" variant="primary">Continuar</Button>
        <Button onClick={onClose}>Cancelar</Button>
      </div>
    </form>}
  </Modal>;
}
