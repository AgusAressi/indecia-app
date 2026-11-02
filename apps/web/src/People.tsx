import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Pencil, Plus, RefreshCw, Search, Trash2, UserCheck, UserX } from 'lucide-react';
import type { Session } from './api';
import { PersonForm, type PersonFormValues } from './features/people/PersonForm';
import { peopleColumns } from './features/people/peopleColumns';
import type { PeopleQuery, PersonSummary } from './features/people/peopleApi';
import { usePeople } from './features/people/usePeople';
import { usePersonActions } from './features/people/usePersonActions';
import { Button, RecordTable, SelectDropdown, SidePanel, TextInput, type DropdownItem } from './ui';
import './people.css';

export type { PersonSummary } from './features/people/peopleApi';
type Props = { session: Session; onExpired: (error: unknown) => void };
const initialForm: PersonFormValues = { name: '', document: '', phone: '', email: '', isCustomer: true, isSupplier: false };

export function People({ session, onExpired }: Props) {
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<PeopleQuery['kind']>();
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState<PersonSummary | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState<PersonFormValues>(initialForm);
  const [action, setAction] = useState<{ person: PersonSummary; kind: 'status' | 'delete' } | null>(null);
  const [reason, setReason] = useState('');
  const personFormId = useId();
  const reasonFormId = useId();
  const seller = session.user.role === 'SELLER';
  const previousSeller = useRef(seller);
  const people = usePeople({ query: { q: query, page, pageSize: 25, kind: seller ? undefined : kind }, onExpired });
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
    setForm({ name: person.name, document: person.document ?? '', phone: person.phone ?? '', email: person.email ?? '', isCustomer: person.isCustomer, isSupplier: person.isSupplier });
    clearErrors(); setNotice('');
  }
  function closeEditor() {
    if (!saving) { setEditing(null); setCreating(false); actions.clearError(); }
  }
  function openAction(person: PersonSummary, actionKind: 'status' | 'delete') {
    if (seller || saving) return;
    setEditing(null); setCreating(false); setAction({ person, kind: actionKind }); setReason(''); actions.clearError(); setNotice('');
  }
  function closeAction() { if (!saving) { setAction(null); actions.clearError(); } }
  async function savePerson() {
    if (!editing && !creating) return;
    people.clearError(); setNotice('');
    const target = creating ? { mode: 'create' as const } : { mode: 'edit' as const, id: editing!.id };
    if (await actions.save(target, form)) { setEditing(null); setCreating(false); setForm(initialForm); }
  }
  async function applyAction(event: FormEvent) {
    event.preventDefault(); if (!action) return;
    people.clearError();
    const succeeded = action.kind === 'status' ? await actions.changeStatus(action.person, reason) : await actions.remove(action.person, reason);
    if (succeeded) { setAction(null); setReason(''); }
  }
  function rowActions(person: PersonSummary): DropdownItem[] {
    const editAction: DropdownItem = { id: 'edit', label: seller ? 'Editar email' : 'Editar', icon: Pencil, disabled: saving, onSelect: () => edit(person) };
    if (seller) return [editAction];
    return [editAction,
      { id: 'status', label: person.active ? 'Deshabilitar' : 'Reactivar', icon: person.active ? UserX : UserCheck, disabled: saving, onSelect: () => openAction(person, 'status') },
      { kind: 'separator', id: 'separator' },
      { id: 'delete', label: 'Borrar', icon: Trash2, danger: true, disabled: saving, onSelect: () => openAction(person, 'delete') },
    ];
  }
  const pages = lastPage ?? 1;
  const actionVerb = action?.kind === 'delete' ? 'Borrar' : action?.person.active ? 'Deshabilitar' : 'Reactivar';

  return <div className="people-ui">
    <header className="people-heading"><h1>Personas</h1><p>{seller ? 'Consultá tus clientes y mantené actualizado su email de contacto.' : 'Clientes y proveedores, con sus datos de contacto en un solo lugar.'}</p></header>
    <div className="people-toolbar">
      <form className="people-search-form" onSubmit={submitSearch} role="search" aria-label="Buscar personas">
        <TextInput id="people-search" label="Buscar persona" type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Nombre, documento, teléfono o email" maxLength={100} disabled={saving} icon={<Search size={16} strokeWidth={1.6} />} />
      </form>
      {!seller && <SelectDropdown label="Perfil" value={kind ?? null} options={[{ value: 'customer', label: 'Clientes', color: 'blue' }, { value: 'supplier', label: 'Proveedores', color: 'purple' }]} onChange={value => { setKind(value ?? undefined); setPage(1); setEditing(null); setNotice(''); actions.clearError(); }} placeholder="Todos" clearable disabled={saving} />}
      <div className="people-toolbar-actions"><Button disabled={loading || saving} onClick={() => { actions.clearError(); people.reload(); }}><RefreshCw size={16} strokeWidth={1.6} aria-hidden="true" />Actualizar</Button>
        {!seller && <Button variant="primary" disabled={saving} onClick={create}><Plus size={16} strokeWidth={1.6} aria-hidden="true" />Crear persona</Button>}
      </div>
    </div>
    {people.error && <p className="people-feedback people-feedback-error" role="alert">{people.error}</p>}
    {notice && <p className="people-feedback" role="status">{notice}</p>}
    {(loading || result) && <RecordTable columns={peopleColumns} rows={result?.people ?? []} getRowId={person => person.id} onRowClick={edit} rowActions={rowActions} loading={loading} emptyMessage={query || kind ? 'No encontramos personas con esa búsqueda.' : 'Todavía no hay personas cargadas.'} caption="Personas y datos de contacto" />}
    {result && <div className="people-table-footer"><p>{result.total} {result.total === 1 ? 'persona encontrada' : 'personas encontradas'}</p>
      <nav className="people-page-controls" aria-label="Páginas de personas"><Button disabled={page <= 1 || saving || loading} onClick={() => { setPage(value => value - 1); setEditing(null); actions.clearError(); }}>Anterior</Button><span>Página {page} de {pages}</span><Button disabled={page >= pages || saving || loading} onClick={() => { setPage(value => value + 1); setEditing(null); actions.clearError(); }}>Siguiente</Button></nav>
    </div>}
    <SidePanel open={editing !== null || creating} onClose={closeEditor} title={creating ? 'Crear persona' : `Editar ${editing?.name ?? ''}`} description="Guardá un email de contacto. Completar este dato no suscribe a la persona a campañas de marketing." preventClose={saving}
      footer={<><Button onClick={closeEditor} disabled={saving}>Cancelar</Button><Button variant="primary" type="submit" form={personFormId} disabled={saving}>{saving ? 'Guardando…' : 'Guardar persona'}</Button></>}>
      <PersonForm formId={personFormId} values={form} onChange={setForm} onSubmit={() => void savePerson()} seller={seller} creating={creating} saving={saving} />
      {actions.error && <p className="people-feedback people-feedback-error" role="alert">{actions.error}</p>}
    </SidePanel>
    <SidePanel open={action !== null} onClose={closeAction} width={400} title={`${actionVerb} ${action?.person.name ?? ''}`} preventClose={saving}
      footer={<><Button onClick={closeAction} disabled={saving}>Cancelar</Button><Button variant={action?.kind === 'delete' ? 'danger' : 'primary'} type="submit" form={reasonFormId} disabled={saving}>{saving ? 'Guardando…' : 'Confirmar'}</Button></>}>
      <p className="people-action-description">{action?.kind === 'delete' ? 'Se quitará de los listados y no podrá usarse en nuevas operaciones. Se conservan sus referencias históricas.' : 'El historial se conserva. Las personas inactivas no están disponibles para nuevas ventas.'}</p>
      <form id={reasonFormId} className="people-form" onSubmit={event => void applyAction(event)} aria-busy={saving}><fieldset disabled={saving}><TextInput id="person-reason" label="Motivo" required minLength={3} maxLength={255} value={reason} onChange={event => setReason(event.target.value)} /></fieldset></form>
      {actions.error && <p className="people-feedback people-feedback-error" role="alert">{actions.error}</p>}
    </SidePanel>
  </div>;
}

export default People;
