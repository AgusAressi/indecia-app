import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { Eye, Pencil, Plus, RefreshCw, Search, Trash2, UserCheck, UserX } from 'lucide-react';
import type { Session } from './api';
import { PersonForm, type PersonFormValues } from './features/people/PersonForm';
import { AnonymizeSection, ConsentSwitch, CustomerAccountSection } from './features/people/CustomerSections';
import { accountChanges, accountFormValues, ANONYMIZE_EXPLANATION, ANONYMIZE_IRREVERSIBLE, ANONYMIZED_VIEW, anonymizeOffer, emptyPersonForm, isAnonymized, personFormValues, validReason, type AccountFormValues } from './features/people/customers';
import { peopleColumns } from './features/people/peopleColumns';
import type { PeopleQuery, PersonSummary } from './features/people/peopleApi';
import { usePeople } from './features/people/usePeople';
import { usePersonActions } from './features/people/usePersonActions';
import { Alert, Button, Modal, ModuleHeader, RecordTable, SelectDropdown, TextInput, type DropdownItem } from './ui';
import './people.css';

export type { PersonSummary } from './features/people/peopleApi';
type Props = { session: Session; onExpired: (error: unknown) => void };
const initialForm: PersonFormValues = emptyPersonForm;

export function People({ session, onExpired }: Props) {
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<PeopleQuery['kind']>();
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState<PersonSummary | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState<PersonFormValues>(initialForm);
  const [action, setAction] = useState<{ person: PersonSummary; kind: 'status' | 'delete' | 'anonymize' } | null>(null);
  const [reason, setReason] = useState('');
  // F3.1: cuenta corriente de la ficha abierta (A y S).
  const [account, setAccount] = useState<AccountFormValues | null>(null);
  const personFormId = useId();
  const reasonFormId = useId();
  const seller = session.user.role === 'SELLER';
  const previousSeller = useRef(seller);
  const people = usePeople({ query: { q: query, page, pageSize: 25, kind: seller ? undefined : kind }, onExpired });
  const columns = useMemo(() => peopleColumns(seller), [seller]);
  const actions = usePersonActions({ csrfToken: session.csrfToken, seller, onExpired, onDone: message => { setNotice(message); people.reload(); } });
  const { data: result, loading, lastPage } = people;
  const { saving } = actions;

  useEffect(() => {
    if (previousSeller.current !== seller) { previousSeller.current = seller; people.reload(); }
  }, [seller, people.reload]);
  useEffect(() => {
    if (lastPage !== null && page > lastPage) setPage(lastPage);
  }, [lastPage, page]);

  function submitSearch(event: FormEvent) {
    event.preventDefault(); setPage(1); setQuery(search.trim()); setNotice(''); setEditing(null); setCreating(false);
    actions.clearError(); people.reload();
  }
  function clearErrors() { people.clearError(); actions.clearError(); }
  function create() { setAction(null); setCreating(true); setEditing(null); setForm(initialForm); clearErrors(); setNotice(''); }
  function edit(person: PersonSummary) {
    if (saving) return;
    setAction(null); setCreating(false); setEditing(person);
    // La vendedora recibe los contactos en null: el formulario arranca vacío y vacío significa no cambiar.
    setForm(personFormValues(person)); setAccount(!seller && person.isCustomer && !isAnonymized(person) ? accountFormValues(person) : null);
    clearErrors(); setNotice('');
  }
  function closeEditor() {
    if (!saving) { setEditing(null); setCreating(false); actions.clearError(); }
  }
  function openAction(person: PersonSummary, actionKind: 'status' | 'delete' | 'anonymize') {
    if (seller || saving) return;
    setEditing(null); setCreating(false); setAction({ person, kind: actionKind }); setReason(''); actions.clearError(); setNotice('');
  }
  function closeAction() { if (!saving) { setAction(null); actions.clearError(); } }
  async function savePerson() {
    if (!editing && !creating) return;
    people.clearError(); setNotice('');
    const target = creating ? { mode: 'create' as const } : { mode: 'edit' as const, id: editing!.id };
    if (await actions.save(target, form)) { setEditing(null); setCreating(false); setForm(initialForm); setAccount(null); }
  }
  /** F3.1: la respuesta trae la persona actualizada; se refresca la ficha abierta sin tocar lo que se está escribiendo. */
  async function saveAccount() {
    if (!editing || !account) return;
    const changes = accountChanges(editing, account);
    if (!changes.ok || !changes.changed) return;
    setNotice('');
    const updated = await actions.saveAccount(editing, changes.body);
    if (updated) { setEditing(updated); setAccount(accountFormValues(updated)); }
  }
  async function changeConsent(granted: boolean) {
    if (!editing) return;
    setNotice('');
    const updated = await actions.changeConsent(editing, granted);
    if (updated) setEditing(updated);
  }
  async function applyAction(event: FormEvent) {
    event.preventDefault(); if (!action) return;
    people.clearError();
    if (action.kind === 'anonymize' && !validReason(reason)) return;
    const succeeded = action.kind === 'status' ? await actions.changeStatus(action.person, reason)
      : action.kind === 'anonymize' ? await actions.anonymize(action.person, reason) : await actions.remove(action.person, reason);
    if (succeeded) { setAction(null); setReason(''); }
  }
  function rowActions(person: PersonSummary): DropdownItem[] {
    // F3.1 PR B: anonimizada, solo se mira (la API da 409 PERSON_ANONYMIZED a cualquier cambio).
    if (isAnonymized(person)) return [{ id: 'view', label: 'Ver ficha', icon: Eye, disabled: saving, onSelect: () => edit(person) }];
    const editAction: DropdownItem = { id: 'edit', label: seller ? 'Editar contacto' : 'Editar', icon: Pencil, disabled: saving, onSelect: () => edit(person) };
    if (seller) return [editAction];
    return [editAction,
      { id: 'status', label: person.active ? 'Deshabilitar' : 'Reactivar', icon: person.active ? UserX : UserCheck, disabled: saving, onSelect: () => openAction(person, 'status') },
      { kind: 'separator', id: 'separator' },
      { id: 'delete', label: 'Borrar', icon: Trash2, danger: true, disabled: saving, onSelect: () => openAction(person, 'delete') },
    ];
  }
  const pages = lastPage ?? 1;
  const actionVerb = action?.kind === 'anonymize' ? 'Anonimizar a' : action?.kind === 'delete' ? 'Borrar' : action?.person.active ? 'Deshabilitar' : 'Reactivar';
  const anonymizing = action?.kind === 'anonymize';
  const readOnly = editing !== null && isAnonymized(editing);
  const errorFor = (field: 'form' | 'document' | 'account' | 'consent') => actions.error?.field === field ? actions.error.text : undefined;
  const editorTitle = creating ? (seller ? 'Nuevo cliente' : 'Crear persona') : readOnly ? editing?.name ?? '' : `Editar ${editing?.name ?? ''}`;
  const editorDescription = readOnly ? undefined : creating
    ? 'Solo el nombre es obligatorio. Cargar el correo no suscribe a nadie: para recibir mensajes hace falta el consentimiento.'
    : seller ? 'Por privacidad no ves el teléfono ni el correo actuales: escribí solo lo que cambia. Para borrar un dato, pedíselo a administración.'
      : 'Cargar el correo no suscribe a nadie: para recibir mensajes hace falta el consentimiento.';
  const saveLabel = creating ? (seller ? 'Guardar cliente' : 'Guardar persona') : 'Guardar datos';

  return <div className="people-ui">
    <ModuleHeader title="Clientes y proveedores" description={seller ? 'Buscá tus clientes, dalos de alta y mantené actualizado su contacto.' : 'Sus datos de contacto en un solo lugar.'} actions={<Button variant="primary" disabled={saving} onClick={create}><Plus size={16} strokeWidth={1.6} aria-hidden="true" />{seller ? 'Nuevo cliente' : 'Crear persona'}</Button>} />
    <div className="people-toolbar">
      <form className="people-search-form" onSubmit={submitSearch} role="search" aria-label="Buscar personas">
        <TextInput id="people-search" label={seller ? 'Buscar cliente' : 'Buscar persona'} type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder={seller ? 'Nombre o DNI completo' : 'Nombre, DNI, teléfono o email'} maxLength={100} disabled={saving} icon={<Search size={16} strokeWidth={1.6} />} />
      </form>
      {!seller && <SelectDropdown label="Perfil" value={kind ?? null} options={[{ value: 'customer', label: 'Clientes', color: 'blue' }, { value: 'supplier', label: 'Proveedores', color: 'purple' }]} onChange={value => { setKind(value ?? undefined); setPage(1); setEditing(null); setNotice(''); actions.clearError(); }} placeholder="Todos" clearable disabled={saving} />}
      <div className="people-toolbar-actions"><Button disabled={loading || saving} onClick={() => { actions.clearError(); people.reload(); }}><RefreshCw size={16} strokeWidth={1.6} aria-hidden="true" />Actualizar</Button>
      </div>
    </div>
    {people.error && <p className="people-feedback people-feedback-error" role="alert">{people.error}</p>}
    {notice && <p className="people-feedback" role="status">{notice}</p>}
    {(loading || result) && <RecordTable columns={columns} rows={result?.people ?? []} getRowId={person => person.id} onRowClick={edit} rowActions={rowActions} loading={loading} emptyMessage={query || kind ? 'No encontramos personas con esa búsqueda.' : 'Todavía no hay personas cargadas.'} caption="Clientes y proveedores, con sus datos de contacto" />}
    {result && <div className="people-table-footer"><p>{result.total} {result.total === 1 ? 'persona encontrada' : 'personas encontradas'}</p>
      <nav className="people-page-controls" aria-label="Páginas de personas"><Button disabled={page <= 1 || saving || loading} onClick={() => { setPage(value => value - 1); setEditing(null); actions.clearError(); }}>Anterior</Button><span>Página {page} de {pages}</span><Button disabled={page >= pages || saving || loading} onClick={() => { setPage(value => value + 1); setEditing(null); actions.clearError(); }}>Siguiente</Button></nav>
    </div>}
    <Modal open={editing !== null || creating} onClose={closeEditor} title={editorTitle} description={editorDescription} preventClose={saving}
      footer={readOnly ? <Button onClick={closeEditor} disabled={saving}>Cerrar</Button> : <><Button onClick={closeEditor} disabled={saving}>Cancelar</Button><Button variant="primary" type="submit" form={personFormId} disabled={saving}>{saving ? 'Guardando…' : saveLabel}</Button></>}>
      {readOnly ? <Alert tone="info" blocking={false} title="Cliente anonimizado">{ANONYMIZED_VIEW}</Alert> : <>
      {seller && editing && <dl className="people-masked" aria-label="Datos guardados del cliente"><div><dt>DNI</dt><dd>{editing.documentHint ?? 'Sin dato'}</dd></div><div><dt>Cuenta corriente</dt><dd>{editing.creditEnabled ? 'Sí' : 'No'}</dd></div></dl>}
      <PersonForm formId={personFormId} values={form} onChange={setForm} onSubmit={() => void savePerson()} seller={seller} creating={creating} saving={saving} documentError={errorFor('document')} hints={seller && editing ? { phone: editing.phoneHint, email: editing.emailHint } : undefined} />
      {errorFor('form') && <Alert tone="danger" blocking>{errorFor('form')}</Alert>}
      {editing?.isCustomer && <ConsentSwitch person={editing} seller={seller} saving={saving} error={errorFor('consent')} onChange={granted => void changeConsent(granted)} />}
      {!seller && editing?.isCustomer && account && <CustomerAccountSection person={editing} values={account} onChange={setAccount} onSubmit={() => void saveAccount()} saving={saving} error={errorFor('account')} />}
      {editing && <AnonymizeSection offer={anonymizeOffer(editing, seller)} saving={saving} onAnonymize={() => openAction(editing, 'anonymize')} />}
      </>}
      {editing && notice && <Alert tone="success" blocking={false}>{notice}</Alert>}
    </Modal>
    <Modal open={action !== null} onClose={closeAction} width={480} title={`${actionVerb} ${action?.person.name ?? ''}`} preventClose={saving}
      footer={<><Button onClick={closeAction} disabled={saving}>Cancelar</Button><Button variant={action?.kind === 'delete' || anonymizing ? 'danger' : 'primary'} type="submit" form={reasonFormId} disabled={saving || (anonymizing && !validReason(reason))}>{saving ? 'Guardando…' : anonymizing ? 'Anonimizar' : 'Confirmar'}</Button></>}>
      {anonymizing ? <div className="people-action-description"><Alert tone="warning" blocking={false} title={ANONYMIZE_IRREVERSIBLE}><p>{ANONYMIZE_EXPLANATION}</p></Alert></div>
        : <p className="people-action-description">{action?.kind === 'delete' ? 'Se quitará de los listados y no podrá usarse en nuevas operaciones. Se conservan sus referencias históricas.' : 'El historial se conserva. Las personas inactivas no están disponibles para nuevas ventas.'}</p>}
      <form id={reasonFormId} className="people-form" onSubmit={event => void applyAction(event)} aria-busy={saving}><fieldset disabled={saving}><TextInput id="person-reason" label="Motivo" required minLength={3} maxLength={255} value={reason} onChange={event => setReason(event.target.value)} description={anonymizing ? 'Obligatorio. Por ejemplo: "pedido del titular". Queda en la auditoría: no escribas datos personales ni de salud.' : undefined} /></fieldset></form>
      {errorFor('form') && <Alert tone="danger" blocking>{errorFor('form')}</Alert>}
    </Modal>
  </div>;
}

export default People;
