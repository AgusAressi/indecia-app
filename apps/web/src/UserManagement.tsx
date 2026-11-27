import { useEffect, useState, type FormEvent } from 'react';
import { ApiError, errorMessage, request, type ManagedUser, type Role, type Session } from './api';
import { Ellipsis, KeyRound, LogOut, Pencil, Plus, RefreshCw, Users } from 'lucide-react';
import { Alert, Button, Dropdown, EmptyState, Modal, ModuleHeader, type DropdownItem } from './ui';
import { passwordResetMessage, reasonValid, revokedMessage, temporaryPasswordValid, TEMPORARY_PASSWORD_MAX, TEMPORARY_PASSWORD_MIN, userActionError, userActions, usersListPath, usersMode, usersNavLabel, type UsersMode } from './features/users/users';
const roleNames: Record<Role, string> = { SUPERADMIN: 'Superadministrador', ADMIN: 'Administrador', SELLER: 'Vendedor' };

export function UserManagement({ session, onExpired, onRefresh }: { session: Session; onExpired: (error: unknown) => void; onRefresh: () => Promise<void> }) {
  // F3.8 (D-140): Superadmin ve todo; Administración, solo las vendedoras y solo "Reiniciar contraseña". La API lo controla igual.
  const mode: UsersMode = usersMode(session.permissions) ?? 'sellers';
  const full = mode === 'full';
  const [creating, setCreating] = useState(false);
  const [users, setUsers] = useState<ManagedUser[]>([]); const [loading, setLoading] = useState(true); const [error, setError] = useState(''); const [notice, setNotice] = useState(''); const [busy, setBusy] = useState(false);
  const [login, setLogin] = useState(''); const [role, setRole] = useState<Role>('SELLER'); const [password, setPassword] = useState('');
  const [reason, setReason] = useState('');
  const [change, setChange] = useState<{ user: ManagedUser; login: string; role: Role; active: boolean } | null>(null);
  // F3.8 (decisiones 7 y 8): las dos acciones nuevas, cada una con su motivo.
  const [reset, setReset] = useState<ManagedUser | null>(null); const [temporaryPassword, setTemporaryPassword] = useState('');
  const [revoke, setRevoke] = useState<ManagedUser | null>(null);
  const dialogOpen = creating || change !== null || reset !== null || revoke !== null;
  async function load() { setLoading(true); try { const result = await request<{ users: ManagedUser[] }>(usersListPath(mode)); setUsers(result.users); } catch (failure) { onExpired(failure); setError(userActionError(failure instanceof ApiError ? failure.code : undefined, errorMessage(failure))); } finally { setLoading(false); } }
  useEffect(() => { void load(); }, [mode]);
  function closeDialogs() { setCreating(false); setChange(null); setReset(null); setRevoke(null); setPassword(''); setTemporaryPassword(''); setReason(''); setError(''); }
  async function create(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    const body = { login: login.trim(), role, password }; setPassword('');
    try { await request('/admin/users', { method: 'POST', csrfToken: session.csrfToken, body }); setCreating(false); setLogin(''); setRole('SELLER'); setNotice('Usuario creado. Entregale su contraseña inicial por un medio privado; deberá cambiarla al ingresar.'); await load(); }
    catch (failure) { onExpired(failure); setError(userActionError(failure instanceof ApiError ? failure.code : undefined, errorMessage(failure))); } finally { setBusy(false); }
  }
  async function saveChange() {
    if (!change || reason.trim().length < 3) return;
    setBusy(true); setError(''); setNotice('');
    try { await request(`/admin/users/${encodeURIComponent(change.user.id)}`, { method: 'PATCH', csrfToken: session.csrfToken, body: { login: change.login, role: change.role, active: change.active, reason: reason.trim() } }); setChange(null); setReason(''); setNotice('Acceso actualizado. Las sesiones anteriores de esa cuenta se cerraron.'); await onRefresh(); await load(); }
    catch (failure) { onExpired(failure); setError(userActionError(failure instanceof ApiError ? failure.code : undefined, errorMessage(failure))); } finally { setBusy(false); }
  }
  async function resetPassword(event: FormEvent) {
    event.preventDefault();
    if (!reset || !temporaryPasswordValid(temporaryPassword) || !reasonValid(reason)) return;
    const target = reset;
    // La contraseña temporal no queda en el estado después de mandarla, ni si falla.
    const body = { temporaryPassword, reason: reason.trim() }; setTemporaryPassword('');
    setBusy(true); setError(''); setNotice('');
    try { await request(`/admin/users/${encodeURIComponent(target.id)}/password-reset`, { method: 'POST', csrfToken: session.csrfToken, body }); setReset(null); setReason(''); setNotice(passwordResetMessage(target.login)); await load(); }
    catch (failure) { onExpired(failure); setError(userActionError(failure instanceof ApiError ? failure.code : undefined, errorMessage(failure))); } finally { setBusy(false); }
  }
  async function revokeSessions(event: FormEvent) {
    event.preventDefault();
    if (!revoke || !reasonValid(reason)) return;
    const target = revoke;
    setBusy(true); setError(''); setNotice('');
    try { const result = await request<{ revoked: number }>(`/admin/users/${encodeURIComponent(target.id)}/sessions/revoke`, { method: 'POST', csrfToken: session.csrfToken, body: { reason: reason.trim() } }); setRevoke(null); setReason(''); setNotice(revokedMessage(result.revoked, target.login)); }
    catch (failure) { onExpired(failure); setError(userActionError(failure instanceof ApiError ? failure.code : undefined, errorMessage(failure))); } finally { setBusy(false); }
  }
  function openAction(action: 'edit' | 'resetPassword' | 'revokeSessions', user: ManagedUser) {
    closeDialogs(); setNotice('');
    if (action === 'edit') setChange({ user, login: user.login, role: user.role, active: user.active });
    else if (action === 'resetPassword') setReset(user);
    else setRevoke(user);
  }
  function rowActions(user: ManagedUser): DropdownItem[] {
    const labels = { edit: { label: 'Editar acceso', icon: Pencil }, resetPassword: { label: 'Reiniciar contraseña', icon: KeyRound }, revokeSessions: { label: 'Cerrar sesiones', icon: LogOut } } as const;
    return userActions(mode, user, session.user.id).map(action => ({ id: action, label: labels[action].label, icon: labels[action].icon, disabled: busy, onSelect: () => openAction(action, user) }));
  }
  function actionsCell(user: ManagedUser) {
    const actions = userActions(mode, user, session.user.id);
    if (actions.length === 0) return null;
    // Modo restringido: una sola acción, a la vista (sin menú "…").
    if (!full) return <Button size="sm" variant="tertiary" disabled={busy} onClick={() => openAction('resetPassword', user)} aria-label={`Reiniciar contraseña de ${user.login}`}><KeyRound size={16} strokeWidth={1.6} aria-hidden="true" />Reiniciar contraseña</Button>;
    return <Dropdown label={`Acciones de ${user.login}`} items={rowActions(user)} trigger={props => <Button {...props} size="sm" variant="tertiary" disabled={busy} aria-label={`Acciones de ${user.login}`}><Ellipsis size={16} strokeWidth={1.6} aria-hidden="true" /></Button>} />;
  }
  return <>
  <ModuleHeader title={full ? 'Usuarios y permisos' : usersNavLabel(mode)} description={full ? 'Cada persona ingresa con su propia cuenta. Los usuarios se desactivan, no se borran.' : 'Si una vendedora se olvidó la contraseña, podés reiniciarla. Crear, editar o desactivar cuentas lo hace el superadministrador.'} actions={<><Button disabled={loading || busy} onClick={() => { setError(''); void load(); }}><RefreshCw size={16} strokeWidth={1.6} aria-hidden="true" />Actualizar</Button>{full && <Button variant="primary" disabled={busy} onClick={() => { closeDialogs(); setCreating(true); setLogin(''); setRole('SELLER'); }}><Plus size={16} strokeWidth={1.6} aria-hidden="true" />Crear usuario</Button>}</>} />
  {error && !dialogOpen && <Alert tone="danger" title="No se pudo completar la acción">{error}</Alert>}
  {notice && <Alert tone="success">{notice}</Alert>}
  <section className="ui-data-panel" aria-labelledby="team-title"><h2 id="team-title" className="ui-sr-only">{full ? 'Cuentas del equipo' : 'Cuentas de vendedoras'}</h2>
    {loading ? <p role="status">Cargando usuarios…</p> : users.length === 0 ? <EmptyState icon={Users} title={full ? 'No hay usuarios cargados' : 'No hay vendedoras cargadas'}>{full ? 'Las cuentas aparecen acá cuando las creás.' : 'Cuando el superadministrador cree una cuenta de vendedora, va a aparecer acá.'}</EmptyState> : <div className="table-scroll"><table><caption className="sr-only">{full ? 'Usuarios del equipo y nivel de acceso' : 'Vendedoras y estado de su acceso'}</caption><thead><tr><th>Usuario</th><th>Rol</th><th>Estado</th><th><span className="ui-sr-only">Acciones</span></th></tr></thead><tbody>{users.map(user => <tr key={user.id}><td>{user.login}{user.id === session.user.id && <small>Tu cuenta</small>}</td><td>{roleNames[user.role]}</td><td>{user.active ? 'Activo' : 'Inactivo'}{user.mustChangePassword && <small>Tiene que cambiar la contraseña al entrar</small>}</td><td>{actionsCell(user)}</td></tr>)}</tbody></table></div>}
  </section>
  {full && <Modal open={creating || change !== null} title={change ? `Editar acceso de ${change.user.login}` : 'Crear usuario'} preventClose={busy} onClose={() => { if (!busy) closeDialogs(); }}>
    <p className="form-description">{change ? 'Al confirmar se cerrarán sus sesiones actuales. Desactivar una cuenta impide que vuelva a ingresar.' : 'La cuenta deberá cambiar su contraseña en el primer ingreso.'}</p>
    {error && <Alert tone="danger">{error}</Alert>}
    <form onSubmit={event => { event.preventDefault(); if (change) void saveChange(); else void create(event); }} aria-busy={busy}><fieldset className="user-form" disabled={busy}>
      <div><label htmlFor={change ? 'edit-login' : 'new-login'}>Usuario</label><input id={change ? 'edit-login' : 'new-login'} autoComplete="off" autoCapitalize="none" spellCheck={false} required minLength={3} maxLength={64} pattern="[a-zA-Z0-9._@+\-]+" title="Entre 3 y 64 letras, números o . _ @ + -" value={change ? change.login : login} onChange={event => change ? setChange({ ...change, login: event.target.value }) : setLogin(event.target.value)} /></div>
      <div><label htmlFor={change ? 'edit-role' : 'new-role'}>Rol</label><select id={change ? 'edit-role' : 'new-role'} value={change ? change.role : role} onChange={event => change ? setChange({ ...change, role: event.target.value as Role }) : setRole(event.target.value as Role)}>{Object.entries(roleNames).map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select></div>
      {change ? <><div className="treasury-wide"><label className="checkbox-label"><input type="checkbox" checked={change.active} onChange={event => setChange({ ...change, active: event.target.checked })} /> Cuenta activa</label></div><div className="treasury-wide"><label htmlFor="user-change-reason">Motivo del cambio</label><input id="user-change-reason" required minLength={3} maxLength={255} value={reason} onChange={event => setReason(event.target.value)} /></div><p className="review-summary treasury-wide">Resultado: <strong>{roleNames[change.role]}</strong> · <strong>{change.active ? 'Cuenta activa' : 'Cuenta inactiva'}</strong></p></> : <div className="treasury-wide"><label htmlFor="initial-password">Contraseña inicial</label><input id="initial-password" type="password" autoComplete="new-password" minLength={TEMPORARY_PASSWORD_MIN} maxLength={TEMPORARY_PASSWORD_MAX} required value={password} onChange={event => setPassword(event.target.value)} /><small>Entre 12 y 128 caracteres.</small></div>}
      <div className="form-actions treasury-wide"><Button disabled={busy} onClick={closeDialogs}>Cancelar</Button><Button variant="primary" type="submit" disabled={busy || Boolean(change && (reason.trim().length < 3 || !/^[a-zA-Z0-9._@+\-]{3,64}$/.test(change.login) || (change.login === change.user.login && change.role === change.user.role && change.active === change.user.active)))}>{busy ? 'Guardando…' : change ? 'Confirmar cambio' : 'Crear usuario'}</Button></div>
    </fieldset></form>
  </Modal>}
  {reset && <Modal open title={`Reiniciar la contraseña de ${reset.login}`} width={560} preventClose={busy} onClose={() => { if (!busy) closeDialogs(); }}>
    <p className="form-description">Poné una contraseña temporal y entregásela por un medio privado. Al confirmar se cierran sus sesiones abiertas, y al entrar {reset.login} va a tener que cambiarla por una propia.</p>
    {error && <Alert tone="danger">{error}</Alert>}
    <form onSubmit={event => void resetPassword(event)} aria-busy={busy}><fieldset disabled={busy}>
      <label htmlFor="reset-temporary-password">Contraseña temporal</label><input id="reset-temporary-password" type="password" autoComplete="off" required minLength={TEMPORARY_PASSWORD_MIN} maxLength={TEMPORARY_PASSWORD_MAX} value={temporaryPassword} onChange={event => setTemporaryPassword(event.target.value)} aria-describedby="reset-temporary-password-help" /><small id="reset-temporary-password-help" className="ui-help">Entre 12 y 128 caracteres.</small>
      <label htmlFor="reset-reason">Motivo</label><input id="reset-reason" required minLength={3} maxLength={255} value={reason} onChange={event => setReason(event.target.value)} />
      <div className="form-actions"><Button onClick={closeDialogs}>Cancelar</Button><Button variant="primary" type="submit" disabled={busy || !temporaryPasswordValid(temporaryPassword) || !reasonValid(reason)}>{busy ? 'Guardando…' : 'Reiniciar contraseña'}</Button></div>
    </fieldset></form>
  </Modal>}
  {full && revoke && <Modal open title={`Cerrar las sesiones de ${revoke.login}`} width={560} preventClose={busy} onClose={() => { if (!busy) closeDialogs(); }}>
    <p className="form-description">Sirve si perdió el celular o dejó una sesión abierta en otro equipo. La cuenta sigue activa y su contraseña no cambia: puede volver a ingresar. Para que no pueda entrar, usá "Editar acceso" y desactivá la cuenta.</p>
    {error && <Alert tone="danger">{error}</Alert>}
    <form onSubmit={event => void revokeSessions(event)} aria-busy={busy}><fieldset disabled={busy}>
      <label htmlFor="revoke-reason">Motivo</label><input id="revoke-reason" required minLength={3} maxLength={255} value={reason} onChange={event => setReason(event.target.value)} />
      <div className="form-actions"><Button onClick={closeDialogs}>Cancelar</Button><Button variant="danger" type="submit" disabled={busy || !reasonValid(reason)}>{busy ? 'Cerrando…' : 'Cerrar sesiones'}</Button></div>
    </fieldset></form>
  </Modal>}
</>;
}
