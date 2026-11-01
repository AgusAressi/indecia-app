import { StrictMode, useEffect, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { ApiError, errorMessage, request, type ManagedUser, type Role, type Session } from './api';
import './styles.css';
import { People } from './People';
import { Products } from './Products';
import { Accounts, Cash } from './Treasury';
import { Sales, Collections } from './Commerce';

const roleNames: Record<Role, string> = { SUPERADMIN: 'Superadministrador', ADMIN: 'Administrador', SELLER: 'Vendedor' };
const modules = [
  { name: 'Compras y proveedores', permission: 'finance.read' },
  { name: 'Gastos y pagos', permission: 'finance.read' },
  { name: 'Reportes', permission: 'finance.read' },
  { name: 'Configuración', permission: 'config.manage' },
];

function Brand() {
  return <div className="brand"><span className="brand-symbol" aria-hidden="true">i</span><div><span className="brand-name">indecia</span><span className="brand-caption">APP · GESTIÓN DEL LOCAL</span></div></div>;
}

function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [unavailable, setUnavailable] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [section, setSection] = useState<'home' | 'users' | 'people' | 'products' | 'accounts' | 'cash' | 'sales' | 'collections'>('home');
  const [logoutBusy, setLogoutBusy] = useState(false);
  const [financialPending, setFinancialPending] = useState(false);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setLoading(true);
    setUnavailable(false);
    void request<Session>('/auth/me', { signal: controller.signal }).then(data => {
      if (active) { setSession(data); setNotice(''); }
    }).catch(error => {
      if (!active) return;
      if (!(error instanceof ApiError && error.status === 401)) { setUnavailable(true); setNotice(errorMessage(error)); }
      setSession(null);
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; controller.abort(); };
  }, [attempt]);

  function expired(error: unknown) {
    if (error instanceof ApiError && error.status === 401) {
      setSession(null); setSection('home'); setPasswordOpen(false); setNotice('Tu sesión terminó. Volvé a ingresar.');
    }
  }
  function authenticated(data: Session) {
    setSession(data); setNotice(''); setPasswordOpen(false); setSection('home');
  }
  async function logout() {
    if (!session) return;
    setLogoutBusy(true); setNotice('');
    try {
      await request('/auth/logout', { method: 'POST', csrfToken: session.csrfToken });
      setSession(null); setSection('home'); setPasswordOpen(false); setNotice('Cerraste tu sesión.');
    } catch (error) { expired(error); setNotice(errorMessage(error)); }
    finally { setLogoutBusy(false); }
  }

  if (loading) return <div className="auth-layout"><Brand /><main className="auth-card" aria-busy="true"><h1>Preparando tu espacio</h1><p role="status">Comprobando tu sesión…</p></main></div>;
  if (!session) return <div className="auth-layout"><Brand />{unavailable ? <main className="auth-card"><h1>Volvamos a conectar</h1><p role="alert">{notice}</p><button className="primary-button" onClick={() => setAttempt(value => value + 1)}>Volver a intentar</button></main> : <Login notice={notice} onSuccess={authenticated} /> }<p className="auth-footer">Indecia · Morteros, Córdoba</p></div>;

  return <div className="app-shell">
    <a className="skip-link" href="#main">Ir al contenido</a>
    <aside className="sidebar" aria-label="Navegación principal"><Brand /><p className="nav-caption">ESPACIO DE TRABAJO</p><nav>
      <button className={`nav-button ${section === 'home' ? 'nav-current' : ''}`} disabled={financialPending} onClick={() => setSection('home')} aria-current={section === 'home' ? 'page' : undefined}>Inicio</button>
      {session.permissions.includes('users.manage') && <button className={`nav-button ${section === 'users' ? 'nav-current' : ''}`} disabled={financialPending} onClick={() => setSection('users')} aria-current={section === 'users' ? 'page' : undefined}>Usuarios y accesos</button>}
      {session.permissions.includes('customers.write') && <button className={`nav-button ${section === 'people' ? 'nav-current' : ''}`} disabled={financialPending} onClick={() => setSection('people')} aria-current={section === 'people' ? 'page' : undefined}>Personas</button>}
      {session.permissions.includes('inventory.read') && <button className={`nav-button ${section === 'products' ? 'nav-current' : ''}`} disabled={financialPending} onClick={() => setSection('products')} aria-current={section === 'products' ? 'page' : undefined}>Productos y stock</button>}
      {session.permissions.includes('finance.read') && <button className={`nav-button ${section === 'accounts' ? 'nav-current' : ''}`} disabled={financialPending} onClick={() => setSection('accounts')} aria-current={section === 'accounts' ? 'page' : undefined}>Cuentas</button>}
      {session.permissions.includes('shifts.read.own') && <button className={`nav-button ${section === 'cash' ? 'nav-current' : ''}`} disabled={financialPending} onClick={() => setSection('cash')} aria-current={section === 'cash' ? 'page' : undefined}>Caja y turnos</button>}
      {session.permissions.includes('sales.write') && <button className={`nav-button ${section === 'sales' ? 'nav-current' : ''}`} disabled={financialPending} onClick={() => setSection('sales')} aria-current={section === 'sales' ? 'page' : undefined}>Ventas</button>}
      {session.permissions.includes('payments.write') && <button className={`nav-button ${section === 'collections' ? 'nav-current' : ''}`} disabled={financialPending} onClick={() => setSection('collections')} aria-current={section === 'collections' ? 'page' : undefined}>Cobros</button>}
      <ul className="module-list">{modules.filter(module => session.permissions.includes(module.permission)).map(module => <li key={module.name}><span>{module.name}</span><span className="module-status">En preparación</span></li>)}</ul>
    </nav><div className="sidebar-footer">Cada movimiento, en su lugar.</div></aside>
    <div className="workspace"><header className="topbar"><span>Indecia App</span><div className="account-controls"><span><strong>{session.user.login}</strong><small>{roleNames[session.user.role]}</small></span><button className="text-button" disabled={financialPending} onClick={() => setPasswordOpen(true)}>Cambiar contraseña</button><button className="text-button" disabled={logoutBusy || financialPending} onClick={() => void logout()}>{logoutBusy ? 'Cerrando…' : 'Salir'}</button></div></header>
      <main id="main" tabIndex={-1}>{notice && <p className="message" role="status">{notice}</p>}
        {session.user.mustChangePassword || passwordOpen ? <PasswordForm session={session} required={session.user.mustChangePassword} onSuccess={authenticated} onExpired={expired} onCancel={() => setPasswordOpen(false)} /> : section === 'users' && session.permissions.includes('users.manage') ? <Users session={session} onExpired={expired} onRefresh={async () => { try { setSession(await request<Session>('/auth/me')); } catch (error) { expired(error); throw error; } }} /> : section === 'people' && session.permissions.includes('customers.write') ? <People session={session} onExpired={expired} /> : section === 'products' && session.permissions.includes('inventory.read') ? <Products session={session} onExpired={expired} /> : section === 'accounts' && session.permissions.includes('finance.read') ? <Accounts session={session} onExpired={expired} onPendingChange={setFinancialPending} /> : section === 'cash' && session.permissions.includes('shifts.read.own') ? <Cash session={session} onExpired={expired} onPendingChange={setFinancialPending} /> : section === 'sales' && session.permissions.includes('sales.write') ? <Sales session={session} onExpired={expired} onPendingChange={setFinancialPending} /> : section === 'collections' && session.permissions.includes('payments.write') ? <Collections session={session} onExpired={expired} onPendingChange={setFinancialPending} /> : <>
          <div className="page-heading"><p className="eyebrow">BIENVENIDO A INDECIA</p><h1>Tu espacio de trabajo</h1><p>Ingresaste como {roleNames[session.user.role].toLocaleLowerCase('es-AR')}.</p></div>
          <section className="welcome-panel" aria-labelledby="welcome-title"><div className="welcome-art" aria-hidden="true"><span className="leaf leaf-one" /><span className="leaf leaf-two" /><span className="leaf leaf-three" /><span className="stem" /></div><div><span className="section-tag">PRIMEROS PASOS</span><h2 id="welcome-title">Vamos construyendo Indecia App</h2><p>Tu acceso ya está preparado. Podés gestionar personas y productos, preparar cuentas, abrir tu turno y registrar ventas y cobros. Los demás módulos se irán incorporando.</p>{session.permissions.includes('users.manage') && <button className="primary-button panel-action" disabled={financialPending} onClick={() => setSection('users')}>Administrar usuarios</button>}</div></section>
        </>}
        <footer className="page-footer">Indecia · Morteros, Córdoba<span>Una gestión más simple.</span></footer>
      </main>
    </div>
  </div>;
}

function Login({ notice, onSuccess }: { notice: string; onSuccess: (session: Session) => void }) {
  const [login, setLogin] = useState(''); const [password, setPassword] = useState('');
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('');
    const submittedPassword = password; setPassword('');
    try { onSuccess(await request<Session>('/auth/login', { method: 'POST', body: { login: login.trim(), password: submittedPassword } })); }
    catch (failure) { setError(errorMessage(failure, true)); }
    finally { setBusy(false); }
  }
  return <main className="auth-card"><p className="eyebrow">BIENVENIDO</p><h1>Ingresá a tu cuenta</h1><p className="form-description">Tu usuario es personal. Usá las credenciales que te entregó el administrador.</p>{notice && <p className="message" role="status">{notice}</p>}<form onSubmit={event => void submit(event)} aria-busy={busy}><fieldset disabled={busy}><label htmlFor="login">Usuario</label><input id="login" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required minLength={3} maxLength={64} pattern="[a-zA-Z0-9._@+\-]+" title="Entre 3 y 64 letras, números o . _ @ + -" value={login} onChange={event => setLogin(event.target.value)} /><label htmlFor="password">Contraseña</label><input id="password" name="password" type="password" autoComplete="current-password" required maxLength={128} value={password} onChange={event => setPassword(event.target.value)} />{error && <p className="error-message" role="alert">{error}</p>}<button className="primary-button full-width" type="submit">{busy ? 'Ingresando…' : 'Ingresar'}</button></fieldset></form><p className="form-footnote">Si no tenés acceso, pedile ayuda al superadministrador.</p></main>;
}

function PasswordForm({ session, required, onSuccess, onExpired, onCancel }: { session: Session; required: boolean; onSuccess: (session: Session) => void; onExpired: (error: unknown) => void; onCancel: () => void }) {
  const [current, setCurrent] = useState(''); const [next, setNext] = useState(''); const [confirmation, setConfirmation] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault(); setError('');
    if (next !== confirmation) { setError('Las contraseñas nuevas no coinciden.'); return; }
    if (next === current) { setError('Elegí una contraseña distinta de la actual.'); return; }
    setBusy(true); const body = { currentPassword: current, newPassword: next }; setCurrent(''); setNext(''); setConfirmation('');
    try { onSuccess(await request<Session>('/auth/password', { method: 'POST', csrfToken: session.csrfToken, body })); }
    catch (failure) { onExpired(failure); setError(errorMessage(failure)); }
    finally { setBusy(false); }
  }
  return <section className="form-panel narrow-panel"><p className="eyebrow">CUIDÁ TU ACCESO</p><h1>{required ? 'Elegí tu contraseña personal' : 'Cambiar contraseña'}</h1><p className="form-description">{required ? 'Antes de continuar, reemplazá la contraseña inicial.' : 'Las otras sesiones abiertas se cerrarán al guardar.'} Usá entre 12 y 128 caracteres.</p><form onSubmit={event => void submit(event)} aria-busy={busy}><fieldset disabled={busy}><label htmlFor="current-password">Contraseña actual</label><input id="current-password" type="password" autoComplete="current-password" required maxLength={128} value={current} onChange={event => setCurrent(event.target.value)} /><label htmlFor="new-password">Nueva contraseña</label><input id="new-password" type="password" autoComplete="new-password" required minLength={12} maxLength={128} value={next} onChange={event => setNext(event.target.value)} /><label htmlFor="confirm-password">Repetir nueva contraseña</label><input id="confirm-password" type="password" autoComplete="new-password" required minLength={12} maxLength={128} value={confirmation} onChange={event => setConfirmation(event.target.value)} />{error && <p className="error-message" role="alert">{error}</p>}<div className="form-actions"><button type="submit" className="primary-button">{busy ? 'Guardando…' : 'Guardar contraseña'}</button>{!required && <button type="button" className="secondary-button" onClick={onCancel}>Cancelar</button>}</div></fieldset></form></section>;
}

function Users({ session, onExpired, onRefresh }: { session: Session; onExpired: (error: unknown) => void; onRefresh: () => Promise<void> }) {
  const [users, setUsers] = useState<ManagedUser[]>([]); const [loading, setLoading] = useState(true); const [error, setError] = useState(''); const [notice, setNotice] = useState(''); const [busy, setBusy] = useState(false);
  const [login, setLogin] = useState(''); const [role, setRole] = useState<Role>('SELLER'); const [password, setPassword] = useState('');
  const [change, setChange] = useState<{ user: ManagedUser; role: Role; active: boolean } | null>(null);
  async function load() { setLoading(true); try { const result = await request<{ users: ManagedUser[] }>('/admin/users'); setUsers(result.users); } catch (failure) { onExpired(failure); setError(errorMessage(failure)); } finally { setLoading(false); } }
  useEffect(() => { void load(); }, []);
  async function create(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    const body = { login: login.trim(), role, password }; setPassword('');
    try { await request('/admin/users', { method: 'POST', csrfToken: session.csrfToken, body }); setLogin(''); setRole('SELLER'); setNotice('Usuario creado. Entregale su contraseña inicial por un medio privado; deberá cambiarla al ingresar.'); await load(); }
    catch (failure) { onExpired(failure); setError(errorMessage(failure)); } finally { setBusy(false); }
  }
  async function saveChange() {
    if (!change) return;
    setBusy(true); setError(''); setNotice('');
    try { await request(`/admin/users/${encodeURIComponent(change.user.id)}`, { method: 'PATCH', csrfToken: session.csrfToken, body: { role: change.role, active: change.active } }); setChange(null); setNotice('Acceso actualizado. Las sesiones anteriores de esa cuenta se cerraron.'); await onRefresh(); await load(); }
    catch (failure) { onExpired(failure); setError(errorMessage(failure)); } finally { setBusy(false); }
  }
  return <><div className="page-heading"><p className="eyebrow">CONTROL DE ACCESOS</p><h1>Usuarios y permisos</h1><p>Cada persona ingresa con su propia cuenta.</p></div>{error && <p className="error-message" role="alert">{error}</p>}{notice && <p className="message" role="status">{notice}</p>}
    <section className="form-panel"><h2>Crear usuario</h2><p className="form-description">La cuenta deberá cambiar su contraseña en el primer ingreso.</p><form onSubmit={event => void create(event)} aria-busy={busy}><fieldset className="user-form" disabled={busy}><div><label htmlFor="new-login">Usuario</label><input id="new-login" autoComplete="off" autoCapitalize="none" spellCheck={false} required minLength={3} maxLength={64} pattern="[a-zA-Z0-9._@+\-]+" title="Entre 3 y 64 letras, números o . _ @ + -" value={login} onChange={event => setLogin(event.target.value)} /></div><div><label htmlFor="new-role">Rol</label><select id="new-role" value={role} onChange={event => setRole(event.target.value as Role)}>{Object.entries(roleNames).map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select></div><div><label htmlFor="initial-password">Contraseña inicial</label><input id="initial-password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required value={password} onChange={event => setPassword(event.target.value)} /><small>Entre 12 y 128 caracteres.</small></div><button className="primary-button" type="submit">{busy ? 'Guardando…' : 'Crear usuario'}</button></fieldset></form></section>
    <section className="form-panel"><div className="section-heading"><h2>Cuentas del equipo</h2><button className="secondary-button" disabled={loading || busy} onClick={() => { setError(''); void load(); }}>Actualizar</button></div>{loading ? <p role="status">Cargando usuarios…</p> : <div className="table-scroll"><table><caption className="sr-only">Usuarios del equipo y nivel de acceso</caption><thead><tr><th>Usuario</th><th>Rol</th><th>Estado</th><th>Acceso</th></tr></thead><tbody>{users.map(user => <tr key={user.id}><td>{user.login}{user.id === session.user.id && <small>Tu cuenta</small>}</td><td>{roleNames[user.role]}</td><td>{user.active ? 'Activo' : 'Inactivo'}{user.mustChangePassword && <small>Contraseña inicial pendiente</small>}</td><td><button className="text-button" disabled={busy || user.id === session.user.id} onClick={() => setChange({ user, role: user.role, active: user.active })} aria-label={`Editar acceso de ${user.login}`}>Editar</button></td></tr>)}</tbody></table></div>}
    </section>
    {change && <section className="form-panel review-panel" aria-labelledby="access-review"><h2 id="access-review">Revisar acceso de {change.user.login}</h2><p>Al confirmar se cerrarán sus sesiones actuales. Desactivar una cuenta impide que vuelva a ingresar.</p><fieldset disabled={busy}><label htmlFor="edit-role">Rol</label><select id="edit-role" value={change.role} onChange={event => setChange({ ...change, role: event.target.value as Role })}>{Object.entries(roleNames).map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select><label className="checkbox-label"><input type="checkbox" checked={change.active} onChange={event => setChange({ ...change, active: event.target.checked })} /> Cuenta activa</label><p className="review-summary">Resultado: <strong>{roleNames[change.role]}</strong> · <strong>{change.active ? 'Cuenta activa' : 'Cuenta inactiva'}</strong></p><div className="form-actions"><button className="primary-button" onClick={() => void saveChange()} disabled={busy || (change.role === change.user.role && change.active === change.user.active)}>{busy ? 'Guardando…' : 'Confirmar cambio'}</button><button className="secondary-button" onClick={() => setChange(null)}>Cancelar</button></div></fieldset></section>}
  </>;
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
