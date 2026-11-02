import { useEffect, useRef, useState, type FormEvent } from 'react';
import { errorMessage, request, type Session } from './api';
import './people.css';

export type PersonSummary = {
  id: string;
  name: string;
  document: string | null;
  email: string | null;
  phone: string | null;
  active: boolean;
  isCustomer: boolean;
  isSupplier: boolean;
};
type PeopleResult = { people: PersonSummary[]; total: number; page: number; pageSize: number };
type Props = { session: Session; onExpired: (error: unknown) => void };

export function People({ session, onExpired }: Props) {
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState('');
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [result, setResult] = useState<PeopleResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState<PersonSummary | null>(null);
  const [email, setEmail] = useState('');
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [document, setDocument] = useState('');
  const [phone, setPhone] = useState('');
  const [isCustomer, setIsCustomer] = useState(true);
  const [isSupplier, setIsSupplier] = useState(false);
  const [action, setAction] = useState<{ person: PersonSummary; kind: 'status' | 'delete' } | null>(null);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const emailInput = useRef<HTMLInputElement>(null);
  const expired = useRef(onExpired);
  expired.current = onExpired;
  const seller = session.user.role === 'SELLER';

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError(''); setResult(null);
    const params = new URLSearchParams({ q: query, page: String(page), pageSize: '25' });
    if (kind && !seller) params.set('kind', kind);
    void request<PeopleResult>(`/people?${params}`, { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) {
        setResult(data);
        const lastPage = Math.max(1, Math.ceil(data.total / data.pageSize));
        if (page > lastPage) setPage(lastPage);
      }
    }).catch(failure => {
      if (!controller.signal.aborted) { expired.current(failure); setError(errorMessage(failure)); }
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [query, kind, page, refresh, seller]);

  useEffect(() => {
    if (editing || creating) { emailInput.current?.focus(); emailInput.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  }, [editing, creating]);

  function submitSearch(event: FormEvent) {
    event.preventDefault(); setPage(1); setQuery(search.trim()); setNotice(''); setEditing(null); setCreating(false);
    setRefresh(value => value + 1);
  }
  function edit(person: PersonSummary) {
    setCreating(false); setEditing(person); setName(person.name); setDocument(person.document ?? ''); setPhone(person.phone ?? ''); setEmail(person.email ?? ''); setError(''); setNotice('');
  }
  async function saveEmail(event: FormEvent) {
    event.preventDefault();
    if (!editing && !creating) return;
    setSaving(true); setError(''); setNotice('');
    try {
      await request(creating ? '/people' : `/people/${encodeURIComponent(editing!.id)}`, { method: creating ? 'POST' : 'PATCH', csrfToken: session.csrfToken, body: seller ? { email: email.trim() || null } : { name, document: document || null, phone: phone || null, email: email.trim() || null, ...(creating ? { isCustomer, isSupplier } : {}) } });
      setEditing(null); setCreating(false); setEmail(''); setNotice('Persona guardada.'); setRefresh(value => value + 1);
    } catch (failure) { expired.current(failure); setError(errorMessage(failure)); }
    finally { setSaving(false); }
  }
  async function applyAction(event: FormEvent) {
    event.preventDefault(); if (!action) return;
    setSaving(true); setError('');
    try {
      await request(`/people/${encodeURIComponent(action.person.id)}${action.kind === 'status' ? '/status' : ''}`, { method: action.kind === 'status' ? 'PATCH' : 'DELETE', csrfToken: session.csrfToken, body: { reason, ...(action.kind === 'status' ? { active: !action.person.active } : {}) } });
      setAction(null); setReason(''); setNotice('Estado de persona actualizado.'); setRefresh(v => v + 1);
    } catch (failure) { expired.current(failure); setError(errorMessage(failure)); } finally { setSaving(false); }
  }
  const pages = result ? Math.max(1, Math.ceil(result.total / result.pageSize)) : 1;

  return <>
    <div className="page-heading"><p className="eyebrow">DATOS DEL NEGOCIO</p><h1>Personas</h1><p>{seller ? 'Consultá tus clientes y mantené actualizado su email de contacto.' : 'Clientes y proveedores, con sus datos de contacto en un solo lugar.'}</p></div>
    <section className="form-panel people-panel" aria-labelledby="people-list-title">
      <div className="section-heading">{!seller && <button type="button" className="primary-button" disabled={saving} onClick={() => { setCreating(true); setEditing(null); setName(''); setDocument(''); setPhone(''); setEmail(''); setIsCustomer(true); setIsSupplier(false); setError(''); }}>Crear persona</button>}<h2 id="people-list-title">{seller ? 'Clientes' : 'Clientes y proveedores'}</h2><button className="secondary-button" disabled={loading || saving} onClick={() => setRefresh(value => value + 1)}>Actualizar</button></div>
      <form className="people-search" onSubmit={submitSearch} role="search">
        <div className="people-search-input"><label htmlFor="people-search">Buscar persona</label><input id="people-search" type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Nombre, documento, teléfono o email" maxLength={100} disabled={saving} /></div>
        {!seller && <div><label htmlFor="people-kind">Perfil</label><select id="people-kind" value={kind} disabled={saving} onChange={event => { setKind(event.target.value); setPage(1); setEditing(null); setNotice(''); }}><option value="">Todos</option><option value="customer">Clientes</option><option value="supplier">Proveedores</option></select></div>}
        <button className="primary-button" type="submit" disabled={saving}>Buscar</button>
      </form>
      {error && <p className="error-message" role="alert">{error}</p>}
      {notice && <p className="message" role="status">{notice}</p>}
      <div aria-live="polite" aria-busy={loading}>
        {loading ? <p className="people-state" role="status">Cargando personas…</p> : result && result.people.length === 0 ? <p className="people-state">{query || kind ? 'No encontramos personas con esa búsqueda.' : 'Todavía no hay personas cargadas.'}</p> : result && <>
          <p className="people-count">{result.total} {result.total === 1 ? 'persona encontrada' : 'personas encontradas'}</p>
          <div className="table-scroll"><table className="people-table"><caption className="sr-only">Personas y datos de contacto</caption><thead><tr><th>Nombre</th><th>Perfil</th><th>Documento</th><th>Teléfono</th><th>Email</th><th>Acciones</th></tr></thead><tbody>{result.people.map(person => <tr key={person.id}><td>{person.name}{!person.active && <small>Inactivo</small>}</td><td>{person.isCustomer && person.isSupplier ? 'Cliente y proveedor' : person.isCustomer ? 'Cliente' : person.isSupplier ? 'Proveedor' : 'Sin perfil'}</td><td>{person.document || 'Sin dato'}</td><td>{person.phone || 'Sin dato'}</td><td className="people-email">{person.email || 'Sin email'}</td><td><button type="button" className="text-button" disabled={saving} aria-label={`Editar email de ${person.name}`} onClick={() => edit(person)}>{seller ? 'Editar email' : 'Editar'}</button>{!seller && <><button type="button" className="text-button" disabled={saving} onClick={() => { setAction({ person, kind: 'status' }); setReason(''); }}>{person.active ? 'Deshabilitar' : 'Reactivar'}</button><button type="button" className="text-button" disabled={saving} onClick={() => { setAction({ person, kind: 'delete' }); setReason(''); }}>Borrar</button></>}</td></tr>)}</tbody></table></div>
          <nav className="people-pagination" aria-label="Páginas de personas"><button type="button" className="secondary-button" disabled={page <= 1 || saving} onClick={() => { setPage(value => value - 1); setEditing(null); }}>Anterior</button><span>Página {page} de {pages}</span><button type="button" className="secondary-button" disabled={page >= pages || saving} onClick={() => { setPage(value => value + 1); setEditing(null); }}>Siguiente</button></nav>
        </>}
      </div>
    </section>
    {(editing || creating) && <section className="form-panel narrow-panel people-edit" aria-labelledby="person-email-title"><h2 id="person-email-title">{creating ? 'Crear persona' : `Editar ${editing?.name ?? ''}`}</h2><p className="form-description">Guardá un email de contacto. Completar este dato no suscribe a la persona a campañas de marketing.</p><form onSubmit={event => void saveEmail(event)} aria-busy={saving}><fieldset disabled={saving}>{!seller && <><label htmlFor="person-name">Nombre</label><input id="person-name" required maxLength={191} value={name} onChange={e => setName(e.target.value)} /><label htmlFor="person-document">Documento</label><input id="person-document" maxLength={40} value={document} onChange={e => setDocument(e.target.value)} /><label htmlFor="person-phone">Teléfono</label><input id="person-phone" maxLength={80} value={phone} onChange={e => setPhone(e.target.value)} />{creating && <><label><input type="checkbox" checked={isCustomer} onChange={e => setIsCustomer(e.target.checked)} /> Cliente</label><label><input type="checkbox" checked={isSupplier} onChange={e => setIsSupplier(e.target.checked)} /> Proveedor</label></>}</>}<label htmlFor="person-email">Email</label><input ref={emailInput} id="person-email" type="email" autoComplete="email" maxLength={254} value={email} onChange={event => setEmail(event.target.value)} aria-describedby="person-email-help" /><small id="person-email-help" className="people-email-help">Dejalo vacío si querés quitar el email registrado.</small><div className="form-actions"><button type="submit" className="primary-button">{saving ? 'Guardando…' : 'Guardar persona'}</button><button type="button" className="secondary-button" onClick={() => { setEditing(null); setCreating(false); setEmail(''); }}>Cancelar</button></div></fieldset></form></section>}
    {action && <section className="form-panel narrow-panel"><h2>{action.kind === 'delete' ? 'Borrar' : action.person.active ? 'Deshabilitar' : 'Reactivar'} {action.person.name}</h2><p>{action.kind === 'delete' ? 'Se quitará de los listados y no podrá usarse en nuevas operaciones. Se conservan sus referencias históricas.' : 'El historial se conserva. Las personas inactivas no están disponibles para nuevas ventas.'}</p><form onSubmit={event => void applyAction(event)}><fieldset disabled={saving}><label htmlFor="person-reason">Motivo</label><input id="person-reason" required minLength={3} maxLength={255} value={reason} onChange={e => setReason(e.target.value)} /><div className="form-actions"><button className="primary-button" type="submit">Confirmar</button><button className="secondary-button" type="button" onClick={() => setAction(null)}>Cancelar</button></div></fieldset></form></section>}
  </>;
}

export default People;
