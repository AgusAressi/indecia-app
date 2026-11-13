import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { CalendarDays, Info, Pencil, Percent, Plus, Power, PowerOff, RefreshCw, TriangleAlert } from 'lucide-react';
import { errorMessage, type Session } from './api';
import { Badge, Button, Checkbox, Modal, ModuleHeader, RecordTable, TextInput, type ColumnDef, type DropdownItem } from './ui';
import { listDiscountRules, listParameters, NEAR_DAYS_DEFAULT, readCommercePolicy, SELLER_MAX_DISCOUNT, type AuditedChange, type DiscountRule, type Parameter } from './features/settings/discountSettingsApi';
import { changeWarningChange, createRuleChange, decimalInput, nearDaysChange, nearDaysInput, percentInput, ruleFields, sellerCapChange, updateRuleChange } from './features/settings/discountSettings';
import { useAuditedChange } from './features/settings/useAuditedChange';
import { pesosText, percentText, weekdayName, weekdaysLabel } from './features/sales/saleRules';
import './discount-settings.css';

type Props = { session: Session; onExpired: (error: unknown) => void; onPendingChange?: (pending: boolean) => void };
type Editing =
  | { kind: 'rule'; rule: DiscountRule | null }
  | { kind: 'toggle'; rule: DiscountRule }
  | { kind: 'sellerCap'; current: string | null }
  | { kind: 'changeWarning'; current: string | null }
  | { kind: 'nearDays'; current: string | null };

const WEEK = [1, 2, 3, 4, 5, 6, 0];
const capitalized = (text: string) => text.charAt(0).toLocaleUpperCase('es-AR') + text.slice(1);
const updated = (value: string | null) => value ? new Intl.DateTimeFormat('es-AR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Argentina/Cordoba' }).format(new Date(value)) : 'Sin cambios registrados';

/** Lecturas de la pantalla; cada sección informa su propio error sin tapar a las demás. */
function useDiscountSettings(onExpired: Props['onExpired']) {
  const [rules, setRules] = useState<DiscountRule[] | null>(null), [parameters, setParameters] = useState<Parameter[] | null>(null), [policy, setPolicy] = useState<string | null>(null);
  const [errors, setErrors] = useState<{ rules?: string; parameters?: string; policy?: string }>({});
  const [loading, setLoading] = useState(true), [refresh, setRefresh] = useState(0);
  const expired = useRef(onExpired); expired.current = onExpired;
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setErrors({});
    void Promise.allSettled([listDiscountRules(controller.signal), listParameters(controller.signal), readCommercePolicy(controller.signal)]).then(([r, p, c]) => {
      if (controller.signal.aborted) return;
      const failed: typeof errors = {};
      if (r.status === 'fulfilled') setRules(r.value.rules); else { expired.current(r.reason); failed.rules = errorMessage(r.reason); setRules(null); }
      if (p.status === 'fulfilled') setParameters(p.value.parameters); else { expired.current(p.reason); failed.parameters = errorMessage(p.reason); setParameters(null); }
      if (c.status === 'fulfilled') setPolicy(c.value.changeWarningMultiple); else { expired.current(c.reason); failed.policy = errorMessage(c.reason); setPolicy(null); }
      setErrors(failed); setLoading(false);
    });
    return () => controller.abort();
  }, [refresh]);
  return { rules, parameters, policy, errors, loading, reload: useCallback(() => setRefresh(value => value + 1), []) };
}

export function DiscountSettings({ session, onExpired, onPendingChange }: Props) {
  const data = useDiscountSettings(onExpired);
  const change = useAuditedChange(session.csrfToken, onExpired, onPendingChange);
  const [editing, setEditing] = useState<Editing | null>(null), [notice, setNotice] = useState('');
  const [weekdays, setWeekdays] = useState<number[]>([]), [percent, setPercent] = useState(''), [minGross, setMinGross] = useState(''), [value, setValue] = useState(''), [reason, setReason] = useState('');
  const locked = change.pending;
  const sellerCap = data.parameters?.find(parameter => parameter.key === SELLER_MAX_DISCOUNT) ?? null;
  const nearDays = data.parameters?.find(parameter => parameter.key === NEAR_DAYS_DEFAULT) ?? null;

  function open(next: Editing) {
    if (locked) return;
    change.clear(); setNotice(''); setReason(''); setEditing(next);
    if (next.kind === 'rule') { setWeekdays(next.rule?.weekdays ?? []); setPercent(next.rule ? percentText(next.rule.percent) : ''); setMinGross(next.rule && /[1-9]/.test(next.rule.minGross) ? next.rule.minGross.replace('.', ',') : ''); }
    if (next.kind === 'sellerCap' || next.kind === 'changeWarning' || next.kind === 'nearDays') setValue(next.current ? next.current.replace('.', ',') : '');
  }
  function close() { if (!locked) { setEditing(null); change.clear(); } }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!editing) return;
    let build: (() => AuditedChange) | null = null, done = '';
    if (editing.kind === 'rule') {
      const fields = ruleFields({ weekdays, percent, minGross }, editing.rule ?? undefined);
      if (!fields.ok) { change.setError(fields.error); return; }
      const rule = editing.rule;
      build = () => rule ? updateRuleChange(rule.id, fields.fields, reason, crypto.randomUUID()) : createRuleChange(fields.fields, reason, crypto.randomUUID());
      done = rule ? 'Regla actualizada. El cambio quedó auditado con su motivo.' : 'Regla creada y activa. El cambio quedó auditado con su motivo.';
    } else if (editing.kind === 'toggle') {
      const rule = editing.rule;
      build = () => updateRuleChange(rule.id, { active: !rule.active }, reason, crypto.randomUUID());
      done = rule.active ? 'Regla desactivada. Se conserva en la tabla y podés reactivarla.' : 'Regla reactivada.';
    } else if (editing.kind === 'sellerCap') {
      const parsed = percentInput(value, false);
      if (!parsed) { change.setError('Ingresá un porcentaje entre 0 y 100, con hasta seis decimales.'); return; }
      build = () => sellerCapChange(parsed, reason, crypto.randomUUID());
      done = 'Tope de la vendedora actualizado. Rige desde la próxima cotización.';
    } else if (editing.kind === 'nearDays') {
      const parsed = nearDaysInput(value);
      if (!parsed) { change.setError('Ingresá una cantidad de días entera, de 1 a 365.'); return; }
      build = () => nearDaysChange(parsed, reason, crypto.randomUUID());
      done = 'Aviso general de vencimiento actualizado. Vale para los productos y categorías que no tienen uno propio.';
    } else {
      const parsed = decimalInput(value, 5, 2);
      if (!parsed || !/[1-9]/.test(parsed)) { change.setError('Ingresá un número mayor que cero, con hasta dos decimales.'); return; }
      build = () => changeWarningChange(parsed, reason);
      done = 'Umbral de la advertencia de vuelto actualizado.';
    }
    if (await change.apply(build)) { setEditing(null); setNotice(done); data.reload(); }
  }

  const columns: ColumnDef<DiscountRule>[] = [
    { key: 'weekdays', header: 'Días', icon: CalendarDays, cell: rule => <span title={rule.weekdays.map(weekdayName).join(', ')}>{weekdaysLabel(rule.weekdays)}</span> },
    { key: 'percent', header: 'Descuento', icon: Percent, cell: rule => `${percentText(rule.percent)} %` },
    { key: 'minGross', header: 'Mínimo de compra', cell: rule => /[1-9]/.test(rule.minGross) ? `Más de ${pesosText(rule.minGross)}` : 'Sin mínimo' },
    { key: 'state', header: 'Estado', cell: rule => <Badge color={rule.active ? 'green' : 'gray'}>{rule.active ? 'Activa' : 'Inactiva'}</Badge> },
    { key: 'updatedAt', header: 'Última modificación', cell: rule => updated(rule.updatedAt) },
  ];
  const rowActions = (rule: DiscountRule): DropdownItem[] => [
    { id: 'edit', label: 'Editar', icon: Pencil, disabled: locked, onSelect: () => open({ kind: 'rule', rule }) },
    { id: 'toggle', label: rule.active ? 'Desactivar' : 'Reactivar', icon: rule.active ? PowerOff : Power, danger: rule.active, disabled: locked, onSelect: () => open({ kind: 'toggle', rule }) },
  ];
  const title = !editing ? '' : editing.kind === 'rule' ? (editing.rule ? 'Editar regla de descuento' : 'Agregar regla de descuento') : editing.kind === 'toggle' ? `${editing.rule.active ? 'Desactivar' : 'Reactivar'} regla de ${weekdaysLabel(editing.rule.weekdays)}` : editing.kind === 'sellerCap' ? 'Cambiar el tope de la vendedora' : editing.kind === 'nearDays' ? 'Cambiar el aviso general de vencimiento' : 'Cambiar el umbral de vuelto';
  const formId = 'discount-settings-form';

  return <div className="discount-settings">
    <ModuleHeader title="Descuentos y parámetros" description="Descuento por pagar en efectivo o transferencia, tope del descuento manual de la vendedora, advertencia de vuelto y aviso general de vencimiento. Cada cambio pide motivo y queda auditado." actions={<Button disabled={data.loading || locked} onClick={data.reload}><RefreshCw size={16} aria-hidden="true" />Actualizar</Button>} />
    {notice && <p className="message" role="status">{notice}</p>}

    <section className="discount-card" aria-labelledby="discount-rules-title">
      <header className="discount-card-heading"><div><h2 id="discount-rules-title">Descuento por medio de pago</h2><p>Efectivo y transferencia cuentan como un mismo medio. Aplica si toda la venta se paga así; el día que cuenta es la fecha del comprobante y el mínimo se compara con la compra antes de otros descuentos. Entre varios descuentos se aplica el mayor, sin acumular.</p></div><Button variant="primary" disabled={locked || !data.rules} onClick={() => open({ kind: 'rule', rule: null })}><Plus size={16} aria-hidden="true" />Agregar regla</Button></header>
      {data.errors.rules && <p className="error-message" role="alert"><TriangleAlert size={14} aria-hidden="true" /> {data.errors.rules}</p>}
      <RecordTable columns={columns} rows={data.rules ?? []} getRowId={rule => rule.id} rowActions={rowActions} loading={data.loading} caption="Reglas de descuento por medio de pago" emptyMessage={data.errors.rules ? 'No se pudieron consultar las reglas. Volvé a intentar.' : 'Todavía no hay reglas. Agregá una para ofrecer descuento por efectivo o transferencia.'} />
      <p className="discount-note"><Info size={14} aria-hidden="true" />Las reglas no se borran: desactivá la que ya no corresponda y queda en la tabla con su historial.</p>
    </section>

    <div className="discount-grid">
      <section className="discount-card" aria-labelledby="seller-cap-title">
        <header className="discount-card-heading"><div><h2 id="seller-cap-title">Tope del descuento manual de la vendedora</h2><p>Vale para el descuento por renglón y para el descuento a toda la venta. Administración no tiene tope. Siempre se pide motivo.</p></div></header>
        {data.errors.parameters ? <p className="error-message" role="alert"><TriangleAlert size={14} aria-hidden="true" /> {data.errors.parameters}</p> : <dl className="discount-value"><dt>Tope actual</dt><dd>{data.loading && !data.parameters ? 'Consultando…' : sellerCap?.value != null ? `${percentText(sellerCap.value)} %` : 'Sin configurar'}</dd><dt>Última modificación</dt><dd>{updated(sellerCap?.updatedAt ?? null)}</dd></dl>}
        <Button disabled={locked || !sellerCap} onClick={() => open({ kind: 'sellerCap', current: sellerCap?.value ?? null })}><Pencil size={16} aria-hidden="true" />Cambiar tope</Button>
      </section>
      <section className="discount-card" aria-labelledby="change-warning-title">
        <header className="discount-card-heading"><div><h2 id="change-warning-title">Advertencia de vuelto</h2><p>En el cobro en efectivo se advierte, sin bloquear, cuando el vuelto supera esta cantidad de veces lo aplicado. Sirve para detectar un "entregó" mal tipeado.</p></div></header>
        {data.errors.policy ? <p className="error-message" role="alert"><TriangleAlert size={14} aria-hidden="true" /> {data.errors.policy}</p> : <dl className="discount-value"><dt>Umbral actual</dt><dd>{data.loading && data.policy === null ? 'Consultando…' : data.policy !== null ? `${data.policy.replace('.', ',')} veces lo aplicado` : 'Sin dato'}</dd></dl>}
        <Button disabled={locked || data.policy === null} onClick={() => open({ kind: 'changeWarning', current: data.policy })}><Pencil size={16} aria-hidden="true" />Cambiar umbral</Button>
      </section>
      {/* F2.1 (D-86): el aviso general; cada rubro, subrubro o producto puede tener el suyo en "Vencimientos por categoría" o en Productos. */}
      <section className="discount-card" aria-labelledby="near-days-title">
        <header className="discount-card-heading"><div><h2 id="near-days-title">Aviso de "vence pronto" (general)</h2><p>Con cuántos días de anticipación se avisa que un producto vence pronto. Vale para los productos y categorías que no tienen un aviso propio. Los productos que no vencen no avisan.</p></div></header>
        {data.errors.parameters ? <p className="error-message" role="alert"><TriangleAlert size={14} aria-hidden="true" /> {data.errors.parameters}</p> : <dl className="discount-value"><dt>Aviso actual</dt><dd>{data.loading && !data.parameters ? 'Consultando…' : nearDays?.value != null ? `${nearDays.value} ${nearDays.value === '1' ? 'día' : 'días'} antes` : 'Sin configurar'}</dd><dt>Última modificación</dt><dd>{updated(nearDays?.updatedAt ?? null)}</dd></dl>}
        <Button disabled={locked || !nearDays} onClick={() => open({ kind: 'nearDays', current: nearDays?.value ?? null })}><Pencil size={16} aria-hidden="true" />Cambiar aviso</Button>
      </section>
    </div>

    <Modal open={editing !== null} title={title} width={560} preventClose={locked} onClose={close}
      footer={<><Button disabled={locked} onClick={close}>Cancelar</Button><Button variant={editing?.kind === 'toggle' && editing.rule.active ? 'danger' : 'primary'} type="submit" form={formId} disabled={change.busy}>{change.busy ? 'Guardando…' : change.uncertain ? 'Reintentar el mismo cambio' : editing?.kind === 'toggle' ? (editing.rule.active ? 'Desactivar regla' : 'Reactivar regla') : 'Guardar cambio'}</Button></>}>
      <form id={formId} className="discount-form" onSubmit={event => void submit(event)} aria-busy={change.busy}>
        {/* Mientras la respuesta es incierta los campos quedan fijos: el reintento manda exactamente lo mismo. */}
        <fieldset disabled={locked}>
          {editing?.kind === 'rule' && <>
            <fieldset className="discount-weekdays"><legend>Días de la semana</legend><div>{WEEK.map(day => <Checkbox key={day} label={capitalized(weekdayName(day))} checked={weekdays.includes(day)} onChange={event => setWeekdays(previous => event.target.checked ? [...previous, day] : previous.filter(item => item !== day))} />)}</div></fieldset>
            <TextInput id="discount-rule-percent" label="Descuento (%)" required inputMode="decimal" pattern="[0-9]{1,3}([.,][0-9]{1,6})?" maxLength={10} value={percent} onChange={event => setPercent(event.target.value)} />
            <TextInput id="discount-rule-min" label="La compra tiene que superar ($, opcional)" description="Vacío o 0 = sin mínimo. Se compara con la compra antes de otros descuentos: con $ 30.000 justos no alcanza para «más de $ 30.000»." inputMode="decimal" pattern="[0-9]{1,12}([.,][0-9]{1,2})?" maxLength={15} value={minGross} onChange={event => setMinGross(event.target.value)} />
          </>}
          {editing?.kind === 'toggle' && <p className="discount-note"><Info size={14} aria-hidden="true" />{editing.rule.active ? `Desde ahora no se aplica el ${percentText(editing.rule.percent)} % de ${weekdaysLabel(editing.rule.weekdays)}. La regla no se borra y podés reactivarla. Una venta ya cotizada con esta regla pide revisar de nuevo.` : `Vuelve a aplicarse el ${percentText(editing.rule.percent)} % de ${weekdaysLabel(editing.rule.weekdays)}.`}</p>}
          {editing?.kind === 'sellerCap' && <TextInput id="seller-cap-value" label="Tope (%)" description="Si la vendedora lo supera, el sistema rechaza la venta y le pide que lo consulte con administración." required inputMode="decimal" pattern="[0-9]{1,3}([.,][0-9]{1,6})?" maxLength={10} value={value} onChange={event => setValue(event.target.value)} />}
          {editing?.kind === 'changeWarning' && <TextInput id="change-warning-value" label="Advertir cuando el vuelto supera (veces lo aplicado)" description="Por ejemplo, 5: con $ 1.000 aplicados, se advierte si el vuelto pasa de $ 5.000." required inputMode="decimal" pattern="[0-9]{1,5}([.,][0-9]{1,2})?" maxLength={8} value={value} onChange={event => setValue(event.target.value)} />}
          {editing?.kind === 'nearDays' && <TextInput id="near-days-value" label="Avisar con cuántos días de anticipación" description="Un número entero de 1 a 365. Por ejemplo, 30: un producto que vence el 30 de diciembre empieza a avisar el 30 de noviembre." required inputMode="numeric" pattern="[0-9]{1,3}" maxLength={3} value={value} onChange={event => setValue(event.target.value)} />}
          <TextInput id="discount-settings-reason" label="Motivo del cambio" required minLength={3} maxLength={255} value={reason} onChange={event => setReason(event.target.value)} />
        </fieldset>
      </form>
      {change.error && <p className="error-message" role="alert"><TriangleAlert size={14} aria-hidden="true" /> {change.error}</p>}
    </Modal>
  </div>;
}
