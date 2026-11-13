import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { CalendarClock, FolderTree, Info, Pencil, RefreshCw, Settings2, Tag, TriangleAlert } from 'lucide-react';
import { errorMessage, type Session } from './api';
import { Alert, Button, Modal, ModuleHeader, RecordTable, TextInput, type ColumnDef } from './ui';
import { listCategoryExpiry } from './features/expiry/expiryApi';
import { categoryDaysView, categoryExpiryChange, categoryRows, categoryTypeView, daysApply, daysText, EXPIRY_TYPE_LABELS, expiryFields, formFrom, type CategoryExpiry, type CategoryRow, type ExpiryChoice, type ExpiryForm, type Shown } from './features/expiry/expiry';
import { useAuditedChange } from './features/settings/useAuditedChange';
import { ExpiryValue } from './features/expiry/ExpiryValue';
import './expiry.css';

type Props = { session: Session; onExpired: (error: unknown) => void; onPendingChange?: (pending: boolean) => void; onOpenParameters?: () => void };

/** Lectura de rubros y subrubros; la API ya trae el valor que vale (`effective`) y el aviso general. */
function useCategoryExpiry(onExpired: Props['onExpired']) {
  const [data, setData] = useState<{ categories: CategoryExpiry[]; generalNearDays: number } | null>(null);
  const [error, setError] = useState(''), [loading, setLoading] = useState(true), [refresh, setRefresh] = useState(0);
  const expired = useRef(onExpired); expired.current = onExpired;
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError('');
    void listCategoryExpiry(controller.signal).then(value => { if (!controller.signal.aborted) setData(value); }).catch(failure => {
      if (controller.signal.aborted) return;
      expired.current(failure); setError(errorMessage(failure)); setData(null);
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [refresh]);
  return { data, error, loading, reload: useCallback(() => setRefresh(value => value + 1), []) };
}

export function ExpirySettings({ session, onExpired, onPendingChange, onOpenParameters }: Props) {
  const list = useCategoryExpiry(onExpired);
  const change = useAuditedChange(session.csrfToken, onExpired, onPendingChange);
  const [editing, setEditing] = useState<CategoryRow | null>(null), [form, setForm] = useState<ExpiryForm>({ type: 'INHERIT', days: '' }), [reason, setReason] = useState(''), [notice, setNotice] = useState('');
  const locked = change.pending;
  const rows = useMemo(() => categoryRows(list.data?.categories ?? []), [list.data]);
  const general = list.data?.generalNearDays ?? null;

  function open(row: CategoryRow) {
    if (locked) return;
    change.clear(); setNotice(''); setReason(''); setForm(formFrom(row)); setEditing(row);
  }
  function close() { if (!locked) { setEditing(null); change.clear(); } }
  const isCategory = editing?.level === 'CATEGORY';
  // Lo que heredaría con "Hereda": el subrubro, el tipo de su rubro. Un rubro no puede heredar el tipo (D-85).
  const inheritedType = editing?.level === 'SUBCATEGORY' ? editing.parentType : null;
  const inheritedDays = editing ? (editing.level === 'SUBCATEGORY' && editing.parentDays !== null ? { days: editing.parentDays, origin: editing.parentName ? `del rubro ${editing.parentName}` : 'del rubro' } : general !== null ? { days: general, origin: 'del aviso general' } : null) : null;
  const daysEditable = daysApply(form, inheritedType);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!editing) return;
    const fields = expiryFields(form, editing, { typeRequired: editing.level === 'CATEGORY', daysApply: daysEditable });
    if (!fields.ok) { change.setError(fields.error); return; }
    const id = editing.id, name = editing.name;
    if (await change.apply(() => categoryExpiryChange(id, fields.fields, reason, crypto.randomUUID()))) {
      setEditing(null); setNotice(`Vencimiento de ${name} actualizado. El cambio quedó auditado con su motivo; los subrubros y productos que heredan ya toman el valor nuevo.`); list.reload();
    }
  }

  const columns: ColumnDef<CategoryRow>[] = [
    { key: 'name', header: 'Rubro / subrubro', icon: FolderTree, cell: row => row.level === 'CATEGORY' ? <strong className="expiry-category">{row.name}</strong> : <span className="expiry-subcategory"><span className="ui-sr-only">Subrubro de {row.parentName ?? 'otro rubro'}: </span>{row.name}</span> },
    { key: 'type', header: 'Tipo de vencimiento', icon: Tag, cell: row => <ExpiryValue value={categoryTypeView(row)} /> },
    { key: 'days', header: 'Avisar "vence pronto" con', icon: CalendarClock, cell: row => <ExpiryValue value={categoryDaysView(row)} suffix="de anticipación" /> },
    { key: 'edit', header: 'Cambiar', width: '120px', cell: row => <Button size="sm" disabled={locked} aria-label={`Cambiar el vencimiento de ${row.name}`} onClick={() => open(row)}><Pencil size={14} aria-hidden="true" />Cambiar</Button> },
  ];
  const typeOptions: { value: ExpiryChoice; label: string }[] = [
    ...(isCategory ? [] : [{ value: 'INHERIT' as const, label: editing?.parentType ? `Hereda del rubro (${EXPIRY_TYPE_LABELS[editing.parentType]})` : 'Hereda del rubro' }]),
    { value: 'SHORT', label: EXPIRY_TYPE_LABELS.SHORT }, { value: 'NORMAL', label: EXPIRY_TYPE_LABELS.NORMAL }, { value: 'NONE', label: EXPIRY_TYPE_LABELS.NONE },
  ];
  const formId = 'expiry-category-form';
  const currentType: Shown | null = editing ? categoryTypeView(editing) : null, currentDays: Shown | null = editing ? categoryDaysView(editing) : null;

  return <div className="expiry-settings">
    <ModuleHeader title="Vencimientos por categoría" description="Qué tipo de vencimiento tiene cada rubro y con cuántos días de anticipación avisar que un producto vence pronto. El subrubro hereda del rubro y el producto, de su subrubro, salvo que tengan un valor propio. Cada cambio pide motivo y queda auditado." actions={<Button disabled={list.loading || locked} onClick={list.reload}><RefreshCw size={16} aria-hidden="true" />Actualizar</Button>} />
    {notice && <p className="message" role="status">{notice}</p>}

    <section className="expiry-general" aria-labelledby="expiry-general-title">
      <Settings2 size={18} aria-hidden="true" />
      <div><h2 id="expiry-general-title">Aviso general</h2><p>{general !== null ? <>Avisar con <strong>{daysText(general)}</strong> de anticipación. Vale para los rubros, subrubros y productos que no tienen un aviso propio.</> : list.loading ? 'Consultando…' : 'Sin dato.'}</p></div>
      {onOpenParameters && <Button variant="tertiary" disabled={locked} onClick={onOpenParameters}>Cambiarlo en Descuentos y parámetros</Button>}
    </section>

    {list.error && <Alert tone="danger" title="No se pudieron consultar los rubros" actions={<Button onClick={list.reload} disabled={list.loading}><RefreshCw size={16} aria-hidden="true" />Volver a intentar</Button>}><p>{list.error}</p></Alert>}
    <RecordTable columns={columns} rows={rows} getRowId={row => row.id} loading={list.loading} caption="Tipo de vencimiento y aviso de cada rubro y subrubro" emptyMessage={list.error ? 'No se pudieron consultar los rubros. Volvé a intentar.' : 'Todavía no hay rubros cargados.'} />
    <p className="expiry-note"><Info size={14} aria-hidden="true" />Lo que se ve en gris es heredado: cambia solo si cambia el rubro o el aviso general. "No aplica" quiere decir que el tipo es "No vence" y no se avisa.</p>

    <Modal open={editing !== null} title={editing ? `Vencimiento de ${editing.name}` : ''} width={560} className="expiry-modal" preventClose={locked} onClose={close}
      footer={<><Button disabled={locked} onClick={close}>Cancelar</Button><Button variant="primary" type="submit" form={formId} disabled={change.busy}>{change.busy ? 'Guardando…' : change.uncertain ? 'Reintentar el mismo cambio' : 'Guardar cambio'}</Button></>}>
      {editing && <form id={formId} className="expiry-form" onSubmit={event => void submit(event)} aria-busy={change.busy}>
        <p className="expiry-level">{isCategory ? 'Rubro' : `Subrubro de ${editing.parentName ?? 'otro rubro'}`}</p>
        <dl className="expiry-current">
          <dt>Tipo hoy</dt><dd><ExpiryValue value={currentType!} /></dd>
          <dt>Aviso hoy</dt><dd><ExpiryValue value={currentDays!} suffix="de anticipación" /></dd>
        </dl>
        {/* Mientras la respuesta es incierta los campos quedan fijos: el reintento manda exactamente lo mismo. */}
        <fieldset disabled={locked}>
          <div className="ui-field">
            <label className="ui-label" htmlFor="expiry-category-type">Tipo de vencimiento</label>
            <select id="expiry-category-type" required value={form.type} aria-describedby="expiry-category-type-help" onChange={event => setForm({ ...form, type: event.target.value as ExpiryChoice })}>
              {typeOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
            <small className="ui-help" id="expiry-category-type-help">{isCategory ? 'El rubro siempre tiene un tipo. Sus subrubros lo heredan salvo que tengan uno propio.' : 'Con "Hereda del rubro" toma el tipo del rubro y cambia cuando cambie el rubro.'}</small>
          </div>
          {daysEditable
            ? <TextInput id="expiry-category-days" label='Avisar "vence pronto" con cuántos días de anticipación' description={`Número entero de 1 a 365. Vacío = hereda${inheritedDays ? ` ${inheritedDays.origin} (${daysText(inheritedDays.days)})` : ''}.`} inputMode="numeric" pattern="[0-9]{1,3}" maxLength={3} placeholder={inheritedDays ? `Hereda: ${inheritedDays.days}` : 'Hereda'} value={form.days} onChange={event => setForm({ ...form, days: event.target.value })} />
            : <div className="ui-field"><span className="ui-label" id="expiry-category-days-na">Avisar "vence pronto" con cuántos días de anticipación</span><p className="expiry-not-applicable" aria-describedby="expiry-category-days-na"><Info size={14} aria-hidden="true" />No aplica: con "No vence" no se avisa. Si había días cargados, se conservan pero no se usan.</p></div>}
          <TextInput id="expiry-category-reason" label="Motivo del cambio" required minLength={3} maxLength={255} value={reason} onChange={event => setReason(event.target.value)} />
        </fieldset>
      </form>}
      {change.error && <p className="error-message" role="alert"><TriangleAlert size={14} aria-hidden="true" /> {change.error}</p>}
    </Modal>
  </div>;
}
