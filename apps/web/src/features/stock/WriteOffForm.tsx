import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, CircleX, PackageMinus, RefreshCw } from 'lucide-react';
import { Alert, Button, Modal, TextInput } from '../../ui';
import { useAuditedChange } from '../settings/useAuditedChange';
import { quantityWithUnit, type StockUnit } from '../lots/lots';
import { checkWriteOffQuantity, noteError, WRITE_OFF_REASON_LABELS, WRITE_OFF_REASONS, writeOffChange, writeOffDoneText, type WriteOff, type WriteOffReason } from './stock';
import './stock.css';

/** El lote a dar de baja, tal como lo muestra la pantalla que lo abre (lotes de Productos o tarea de vencimientos). */
export type WriteOffLot = { id: string; code: string; productName: string; balance: string; unit: StockUnit; expires?: string };
type Props = {
  lot: WriteOffLot; showCost: boolean; csrfToken: string; onExpired: (error: unknown) => void;
  /** Motivo ya elegido (por ejemplo, "Vencido" desde la tarea de vencimientos); si no, se elige. */
  defaultReason?: WriteOffReason; initialQuantity?: string;
  onCancel: () => void; onDone: (message: string) => void; onBusyChange?: (busy: boolean) => void;
};

/**
 * F2.6 · "Dar de baja" un lote (RF-VTO-10). Dos pasos: cargar (cantidad, motivo, observación) y confirmar. La clave de
 * idempotencia es nueva por intento y el reintento de una respuesta que no llegó reenvía el mismo cuerpo con la misma
 * clave (`useAuditedChange`). El costo lo pone el servidor; la vendedora no lo ve ni lo manda (CP-SEG-01).
 */
export function WriteOffForm({ lot, showCost, csrfToken, onExpired, defaultReason, initialQuantity = '', onCancel, onDone, onBusyChange }: Props) {
  const change = useAuditedChange(csrfToken, onExpired);
  const [quantity, setQuantity] = useState(initialQuantity), [reason, setReason] = useState<WriteOffReason | null>(defaultReason ?? null), [note, setNote] = useState('');
  const [step, setStep] = useState<'form' | 'confirm'>('form'), [formError, setFormError] = useState(''), [checked, setChecked] = useState('');
  const id = useId();
  const confirmRef = useRef<HTMLHeadingElement>(null);
  const busyRef = useRef(onBusyChange); busyRef.current = onBusyChange;
  useEffect(() => { busyRef.current?.(change.pending); }, [change.pending]);
  useEffect(() => () => busyRef.current?.(false), []);
  useEffect(() => { if (step === 'confirm') confirmRef.current?.focus(); }, [step]);

  function review(event: FormEvent) {
    event.preventDefault();
    const check = checkWriteOffQuantity(quantity, lot.unit, lot.balance);
    if (check.error !== null) { setFormError(check.error); return; }
    if (!reason) { setFormError('Elegí el motivo: vencido o roto.'); return; }
    const noteProblem = noteError(note);
    if (noteProblem) { setFormError(noteProblem); return; }
    setFormError(''); setChecked(check.value); setStep('confirm');
  }
  async function confirm() {
    if (!reason || !checked) return;
    const done: { writeOff: WriteOff | null } = { writeOff: null };
    const ok = await change.apply(() => writeOffChange({ lotId: lot.id, quantity: checked, reason, note }, crypto.randomUUID()), result => { done.writeOff = (result as { writeOff: WriteOff }).writeOff; });
    if (ok && done.writeOff) onDone(writeOffDoneText(done.writeOff, { code: lot.code, unit: lot.unit }, showCost));
  }
  function back() {
    if (change.pending) return;
    change.clear(); setStep('form');
  }

  const summary = <dl className="stock-summary">
    <div><dt>Producto</dt><dd>{lot.productName}</dd></div>
    <div><dt>Lote</dt><dd>{lot.code}</dd></div>
    {lot.expires && <div><dt>Vence</dt><dd>{lot.expires}</dd></div>}
    <div><dt>Saldo del lote</dt><dd className="stock-number">{quantityWithUnit(lot.balance, lot.unit)}</dd></div>
  </dl>;

  if (step === 'confirm') return <div className="stock-form" aria-busy={change.busy}>
    <h3 className="stock-form-title" tabIndex={-1} ref={confirmRef}>¿Confirmás la baja?</h3>
    {summary}
    <dl className="stock-summary stock-summary-strong">
      <div><dt>Cantidad</dt><dd className="stock-number">{quantityWithUnit(checked, lot.unit)}</dd></div>
      <div><dt>Motivo</dt><dd>{reason ? WRITE_OFF_REASON_LABELS[reason] : ''}</dd></div>
      {note.trim() && <div><dt>Observación</dt><dd>{note.trim()}</dd></div>}
    </dl>
    <p className="stock-help">Queda registrada con tu nombre y la fecha de hoy, y no se borra. Si fue un error, la administración la puede anular.{showCost ? ' El costo lo calcula el sistema con el de la recepción del lote.' : ''}</p>
    {change.error && (change.uncertain
      ? <Alert tone="danger" title="No sabemos si se registró la baja"><p>{change.error} Si cerrás sin reintentar, revisá el saldo del lote antes de volver a darla de baja.</p></Alert>
      : <p className="stock-error" role="alert"><CircleX size={16} aria-hidden="true" />{change.error}</p>)}
    <div className="stock-actions">
      <Button variant="danger" disabled={change.busy} onClick={() => void confirm()}>{change.uncertain ? <RefreshCw size={16} aria-hidden="true" /> : <PackageMinus size={16} aria-hidden="true" />}{change.busy ? 'Registrando…' : change.uncertain ? 'Reintentar la misma baja' : 'Confirmar baja'}</Button>
      {change.uncertain
        ? <Button disabled={change.busy} onClick={onCancel}>Cerrar sin reintentar</Button>
        : <Button disabled={change.busy} onClick={back}><ArrowLeft size={16} aria-hidden="true" />Volver a editar</Button>}
    </div>
  </div>;

  const reasonName = `${id}-reason`;
  return <form className="stock-form" onSubmit={review} noValidate>
    {summary}
    <TextInput label={`Cantidad a dar de baja${lot.unit === 'KG' ? ' (kg)' : lot.unit === 'UNIT' ? ' (unidades)' : ''}`} inputMode="decimal" autoComplete="off" autoFocus maxLength={20}
      description={`Como máximo ${quantityWithUnit(lot.balance, lot.unit).replace(/\.$/, '')}.${lot.unit === 'KG' ? ' Hasta tres decimales.' : lot.unit === 'UNIT' ? ' Unidades enteras.' : ''}`}
      value={quantity} aria-invalid={!!formError && !checkWriteOffQuantity(quantity, lot.unit, lot.balance).value} onChange={event => { setQuantity(event.target.value); setFormError(''); }} />
    <fieldset className="stock-radios">
      <legend className="ui-label">Motivo</legend>
      {WRITE_OFF_REASONS.map(value => <label key={value} className="stock-radio"><input type="radio" name={reasonName} value={value} checked={reason === value} onChange={() => { setReason(value); setFormError(''); }} />{WRITE_OFF_REASON_LABELS[value]}</label>)}
    </fieldset>
    <TextInput label="Observación (opcional)" maxLength={255} value={note} placeholder="Ej.: se cayó la caja al reponer" description="No anotes datos de clientes." onChange={event => { setNote(event.target.value); setFormError(''); }} />
    {formError && <p className="stock-error" role="alert"><CircleX size={16} aria-hidden="true" />{formError}</p>}
    <div className="stock-actions">
      <Button type="submit" variant="primary">Continuar</Button>
      <Button onClick={onCancel}>Cancelar</Button>
    </div>
  </form>;
}

/** El mismo formulario en su propio diálogo (desde la tarea de vencimientos). */
export function WriteOffModal(props: Omit<Props, 'onBusyChange' | 'onCancel'> & { onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  return <Modal open width={560} title={`Dar de baja · ${props.lot.productName}`} preventClose={busy} onClose={props.onClose}>
    <WriteOffForm {...props} onCancel={props.onClose} onBusyChange={setBusy} />
  </Modal>;
}
