import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Session } from './api';
import { PersonForm, type PersonFormValues } from './features/people/PersonForm';
import type { PeopleQuery, PersonSummary } from './features/people/peopleApi';
import { usePeople } from './features/people/usePeople';
import { usePersonActions } from './features/people/usePersonActions';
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
  const emailInput = useRef<HTMLInputElement>(null);
  const seller = session.user.role === 'SELLER';
  const previousSeller = useRef(seller);
  const people = usePeople({ query: { q: query, page, pageSize: 25, kind: seller ? undefined : kind }, onExpired });
  const actions = usePersonActions({ csrfToken: session.csrfToken, seller, onExpired, onDone: message => { setNotice(message); people.reload(); } });
  const { data: result, loading, lastPage } = people;
  const { saving } = actions;
  const error = actions.error || people.error;

  useEffect(() => {
    if (previousSeller.current !== seller) { previousSeller.current = seller; people.reload(); }
  }, [seller, people.reload]);

  useEffect(() => {
    if (lastPage !== null && page > lastPage) setPage(lastPage);
  }, [lastPage, page]);

  useEffect(() => {
    if (editing || creating) { emailInput.current?.focus(); emailInput.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  }, [editing, creating]);

  function submitSearch(event: FormEvent) {
    event.preventDefault(); setPage(1); setQuery(search.trim()); setNotice(''); setEditing(null); setCreating(false);
    actions.clearError(); people.reload();
  }
  function clearErrors() { people.clearError(); actions.clearError(); }
  function create() { setCreating(true); setEditing(null); setForm(initialForm); clearErrors(); }
  function edit(person: PersonSummary) {
    setCreating(false); setEditing(person); setForm(values => ({ ...values, name: person.name, document: person.document ?? '', phone: person.phone ?? '', email: person.email ?? '' })); clearErrors(); setNotice('');
  }
  async function savePerson() {
    if (!editing && !creating) return;
    people.clearError(); setNotice('');
    const target = creating ? { mode: 'create' as const } : { mode: 'edit' as const, id: editing!.id };
    if (await actions.save(target, form)) { setEditing(null); setCreating(false); setForm(values => ({ ...values, email: '' })); }
  }
  async function applyAction(event: FormEvent) {
    event.preventDefault(); if (!action) return;
    people.clearError();
    const succeeded = action.kind === 'status' ? await actions.changeStatus(action.person, reason) : await actions.remove(action.person, reason);
    if (succeeded) { setAction(null); setReason(''); }
  }
  const pages = result ? Math.max(1, Math.ceil(result.total / result.pageSize)) : 1;

  return <>
    <div className="page-heading"><p className="eyebrow">DATOS DEL NEGOCIO</p><h1>Personas</h1><p>{seller ? 'Consultá tus clientes y mantené actualizado su email de contacto.' : 'Clientes y proveedores, con sus datos de contacto en un solo lugar.'}</p></div>
    <section className="form-panel people-panel" aria-labelledby="people-list-title">
      <div className="section-heading">{!seller && <button type="button" className="primary-button" disabled={saving} onClick={create}>Crear persona</button>}<h2 id="people-list-title">{seller ? 'Clientes' : 'Clientes y proveedores'}</h2><button className="secondary-button" disabled={loading || saving} onClick={() => { actions.clearError(); people.reload(); }}>Actualizar</button></div>
      <form className="people-search" onSubmit={submitSearch} role="search">
        <div className="people-search-input"><label htmlFor="people-search">Buscar persona</label><input id="people-search" type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Nombre, documento, teléfono o email" maxLength={100} disabled={saving} /></div>
        {!seller && <div><label htmlFor="people-kind">Perfil</label><select id="people-kind" value={kind ?? ''} disabled={saving} onChange={event => { const value = event.target.value; setKind(value === 'customer' || value === 'supplier' ? value : undefined); setPage(1); setEditing(null); setNotice(''); actions.clearError(); }}><option value="">Todos</option><option value="customer">Clientes</option><option value="supplier">Proveedores</option></select></div>}
        <button className="primary-button" type="submit" disabled={saving}>Buscar</button>
      </form>
      {error && <p className="error-message" role="alert">{error}</p>}
      {notice && <p className="message" role="status">{notice}</p>}
      <div aria-live="polite" aria-busy={loading}>
        {loading ? <p className="people-state" role="status">Cargando personas…</p> : result && result.people.length === 0 ? <p className="people-state">{query || kind ? 'No encontramos personas con esa búsqueda.' : 'Todavía no hay personas cargadas.'}</p> : result && <>
          <p className="people-count">{result.total} {result.total === 1 ? 'persona encontrada' : 'personas encontradas'}</p>
          <div className="table-scroll"><table className="people-table"><caption className="sr-only">Personas y datos de contacto</caption><thead><tr><th>Nombre</th><th>Perfil</th><th>Documento</th><th>Teléfono</th><th>Email</th><th>Acciones</th></tr></thead><tbody>{result.people.map(person => <tr key={person.id}><td>{person.name}{!person.active && <small>Inactivo</small>}</td><td>{person.isCustomer && person.isSupplier ? 'Cliente y proveedor' : person.isCustomer ? 'Cliente' : person.isSupplier ? 'Proveedor' : 'Sin perfil'}</td><td>{person.document || 'Sin dato'}</td><td>{person.phone || 'Sin dato'}</td><td className="people-email">{person.email || 'Sin email'}</td><td><button type="button" className="text-button" disabled={saving} aria-label={`Editar email de ${person.name}`} onClick={() => edit(person)}>{seller ? 'Editar email' : 'Editar'}</button>{!seller && <><button type="button" className="text-button" disabled={saving} onClick={() => { setAction({ person, kind: 'status' }); setReason(''); }}>{person.active ? 'Deshabilitar' : 'Reactivar'}</button><button type="button" className="text-button" disabled={saving} onClick={() => { setAction({ person, kind: 'delete' }); setReason(''); }}>Borrar</button></>}</td></tr>)}</tbody></table></div>
          <nav className="people-pagination" aria-label="Páginas de personas"><button type="button" className="secondary-button" disabled={page <= 1 || saving} onClick={() => { setPage(value => value - 1); setEditing(null); actions.clearError(); }}>Anterior</button><span>Página {page} de {pages}</span><button type="button" className="secondary-button" disabled={page >= pages || saving} onClick={() => { setPage(value => value + 1); setEditing(null); actions.clearError(); }}>Siguiente</button></nav>
        </>}
      </div>
    </section>
    {(editing || creating) && <section className="form-panel narrow-panel people-edit" aria-labelledby="person-email-title"><h2 id="person-email-title">{creating ? 'Crear persona' : `Editar ${editing?.name ?? ''}`}</h2><p className="form-description">Guardá un email de contacto. Completar este dato no suscribe a la persona a campañas de marketing.</p><PersonForm values={form} onChange={setForm} onSubmit={() => void savePerson()} onCancel={() => { setEditing(null); setCreating(false); setForm(values => ({ ...values, email: '' })); }} seller={seller} creating={creating} saving={saving} emailInputRef={emailInput} /></section>}
    {action && <section className="form-panel narrow-panel"><h2>{action.kind === 'delete' ? 'Borrar' : action.person.active ? 'Deshabilitar' : 'Reactivar'} {action.person.name}</h2><p>{action.kind === 'delete' ? 'Se quitará de los listados y no podrá usarse en nuevas operaciones. Se conservan sus referencias históricas.' : 'El historial se conserva. Las personas inactivas no están disponibles para nuevas ventas.'}</p><form onSubmit={event => void applyAction(event)}><fieldset disabled={saving}><label htmlFor="person-reason">Motivo</label><input id="person-reason" required minLength={3} maxLength={255} value={reason} onChange={e => setReason(e.target.value)} /><div className="form-actions"><button className="primary-button" type="submit">Confirmar</button><button className="secondary-button" type="button" onClick={() => setAction(null)}>Cancelar</button></div></fieldset></form></section>}
  </>;
}

export default People;
