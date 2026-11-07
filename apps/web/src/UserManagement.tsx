import { useEffect, useState, type FormEvent } from 'react';
import { errorMessage, request, type ManagedUser, type Role, type Session } from './api';
import { Plus, RefreshCw } from 'lucide-react';
import { Button, Modal, ModuleHeader } from './ui';
const roleNames: Record<Role, string> = { SUPERADMIN: 'Superadministrador', ADMIN: 'Administrador', SELLER: 'Vendedor' };

export function UserManagement({ session, onExpired, onRefresh }: { session: Session; onExpired: (error: unknown) => void; onRefresh: () => Promise<void> }) {
  const [creating, setCreating] = useState(false);
  const [users, setUsers] = useState<ManagedUser[]>([]); const [loading, setLoading] = useState(true); const [error, setError] = useState(''); const [notice, setNotice] = useState(''); const [busy, setBusy] = useState(false);
  const [login, setLogin] = useState(''); const [role, setRole] = useState<Role>('SELLER'); const [password, setPassword] = useState('');
  const [reason, setReason] = useState(''); const [remove, setRemove] = useState<ManagedUser | null>(null);
  const [change, setChange] = useState<{ user: ManagedUser; login: string; role: Role; active: boolean } | null>(null);
  async function load() { setLoading(true); try { const result = await request<{ users: ManagedUser[] }>('/admin/users'); setUsers(result.users); } catch (failure) { onExpired(failure); setError(errorMessage(failure)); } finally { setLoading(false); } }
  useEffect(() => { void load(); }, []);
  async function create(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    const body = { login: login.trim(), role, password }; setPassword('');
    try { await request('/admin/users', { method: 'POST', csrfToken: session.csrfToken, body }); setCreating(false); setLogin(''); setRole('SELLER'); setNotice('Usuario creado. Entregale su contraseña inicial por un medio privado; deberá cambiarla al ingresar.'); await load(); }
    catch (failure) { onExpired(failure); setError(errorMessage(failure)); } finally { setBusy(false); }
  }
  async function saveChange() {
    if (!change || reason.trim().length < 3) return;
    setBusy(true); setError(''); setNotice('');
    try { await request(`/admin/users/${encodeURIComponent(change.user.id)}`, { method: 'PATCH', csrfToken: session.csrfToken, body: { login: change.login, role: change.role, active: change.active, reason: reason.trim() } }); setChange(null); setReason(''); setNotice('Acceso actualizado. Las sesiones anteriores de esa cuenta se cerraron.'); await onRefresh(); await load(); }
    catch (failure) { onExpired(failure); setError(errorMessage(failure)); } finally { setBusy(false); }
  }
  async function deleteUser() {
    if (!remove || reason.trim().length < 3) return;
    setBusy(true); setError(''); setNotice('');
    try { await request(`/admin/users/${encodeURIComponent(remove.id)}`, { method: 'DELETE', csrfToken: session.csrfToken, body: { reason: reason.trim() } }); setRemove(null); setReason(''); setNotice('Usuario borrado. Se conservan su identidad y referencias históricas.'); await load(); }
    catch (failure) { onExpired(failure); setError(errorMessage(failure)); } finally { setBusy(false); }
  }
  return <>
  <ModuleHeader title="Usuarios y permisos" description="Cada persona ingresa con su propia cuenta." actions={<><Button disabled={loading || busy} onClick={() => { setError(''); void load(); }}><RefreshCw size={16} strokeWidth={1.6} aria-hidden="true" />Actualizar</Button><Button variant="primary" disabled={busy} onClick={() => { setCreating(true); setChange(null); setRemove(null); setLogin(''); setRole('SELLER'); setPassword(''); setError(''); }}><Plus size={16} strokeWidth={1.6} aria-hidden="true" />Crear usuario</Button></>} />
  {error && !creating && !change && !remove && <p className="error-message" role="alert">{error}</p>}
  {notice && <p className="message" role="status">{notice}</p>}
  <section className="ui-data-panel" aria-labelledby="team-title"><h2 id="team-title" className="ui-sr-only">Cuentas del equipo</h2>
    {loading ? <p role="status">Cargando usuarios…</p> : <div className="table-scroll"><table><caption className="sr-only">Usuarios del equipo y nivel de acceso</caption><thead><tr><th>Usuario</th><th>Rol</th><th>Estado</th><th>Acceso</th></tr></thead><tbody>{users.map(user => <tr key={user.id}><td>{user.login}{user.id === session.user.id && <small>Tu cuenta</small>}</td><td>{roleNames[user.role]}</td><td>{user.active ? 'Activo' : 'Inactivo'}{user.mustChangePassword && <small>Contraseña inicial pendiente</small>}</td><td><button className="text-button" disabled={busy || user.id === session.user.id} onClick={() => { setCreating(false); setRemove(null); setReason(''); setError(''); setChange({ user, login: user.login, role: user.role, active: user.active }); }} aria-label={`Editar acceso de ${user.login}`}>Editar</button><button className="text-button" disabled={busy || user.id === session.user.id} onClick={() => { setCreating(false); setChange(null); setReason(''); setError(''); setRemove(user); }} aria-label={`Borrar usuario ${user.login}`}>Borrar</button></td></tr>)}</tbody></table></div>}
  </section>
  <Modal open={creating || change !== null} title={change ? `Editar acceso de ${change.user.login}` : 'Crear usuario'} preventClose={busy} onClose={() => { if (!busy) { setCreating(false); setChange(null); setPassword(''); } }}>
    <p className="form-description">{change ? 'Al confirmar se cerrarán sus sesiones actuales. Desactivar una cuenta impide que vuelva a ingresar.' : 'La cuenta deberá cambiar su contraseña en el primer ingreso.'}</p>
    {error && <p className="error-message" role="alert">{error}</p>}
    <form onSubmit={event => { event.preventDefault(); if (change) void saveChange(); else void create(event); }} aria-busy={busy}><fieldset className="user-form" disabled={busy}>
      <div><label htmlFor={change ? 'edit-login' : 'new-login'}>Usuario</label><input id={change ? 'edit-login' : 'new-login'} autoComplete="off" autoCapitalize="none" spellCheck={false} required minLength={3} maxLength={64} pattern="[a-zA-Z0-9._@+\-]+" title="Entre 3 y 64 letras, números o . _ @ + -" value={change ? change.login : login} onChange={event => change ? setChange({ ...change, login: event.target.value }) : setLogin(event.target.value)} /></div>
      <div><label htmlFor={change ? 'edit-role' : 'new-role'}>Rol</label><select id={change ? 'edit-role' : 'new-role'} value={change ? change.role : role} onChange={event => change ? setChange({ ...change, role: event.target.value as Role }) : setRole(event.target.value as Role)}>{Object.entries(roleNames).map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select></div>
      {change ? <><div className="treasury-wide"><label className="checkbox-label"><input type="checkbox" checked={change.active} onChange={event => setChange({ ...change, active: event.target.checked })} /> Cuenta activa</label></div><div className="treasury-wide"><label htmlFor="user-change-reason">Motivo del cambio</label><input id="user-change-reason" required minLength={3} maxLength={255} value={reason} onChange={event => setReason(event.target.value)} /></div><p className="review-summary treasury-wide">Resultado: <strong>{roleNames[change.role]}</strong> · <strong>{change.active ? 'Cuenta activa' : 'Cuenta inactiva'}</strong></p></> : <div className="treasury-wide"><label htmlFor="initial-password">Contraseña inicial</label><input id="initial-password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required value={password} onChange={event => setPassword(event.target.value)} /><small>Entre 12 y 128 caracteres.</small></div>}
      <div className="form-actions treasury-wide"><Button disabled={busy} onClick={() => { setCreating(false); setChange(null); setPassword(''); }}>Cancelar</Button><Button variant="primary" type="submit" disabled={busy || Boolean(change && (reason.trim().length < 3 || !/^[a-zA-Z0-9._@+\-]{3,64}$/.test(change.login) || (change.login === change.user.login && change.role === change.user.role && change.active === change.user.active)))}>{busy ? 'Guardando…' : change ? 'Confirmar cambio' : 'Crear usuario'}</Button></div>
    </fieldset></form>
  </Modal>
  {remove && <Modal open title={`Borrar usuario ${remove.login}`} width={560} preventClose={busy} onClose={() => { if (!busy) setRemove(null); }}><p className="form-description">Ya no podrá ingresar ni aparecerá en el equipo. Su identidad quedará asociada a sus operaciones y auditorías anteriores. Para suspenderlo temporalmente, usá Editar y desactivá la cuenta.</p>{error && <p className="error-message" role="alert">{error}</p>}<fieldset disabled={busy}><label htmlFor="delete-user-reason">Motivo del borrado</label><input id="delete-user-reason" required minLength={3} maxLength={255} value={reason} onChange={event => setReason(event.target.value)} /><div className="form-actions"><Button onClick={() => setRemove(null)}>Cancelar</Button><Button variant="danger" disabled={reason.trim().length < 3 || busy} onClick={() => void deleteUser()}>Confirmar borrado</Button></div></fieldset></Modal>}
</>;
}
