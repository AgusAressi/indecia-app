import { StrictMode, useEffect, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { ApiError, errorMessage, request, type Role, type Session } from './api';
import './ui/theme.css';
import { UserManagement } from './UserManagement';
import { People } from './People';
import { Products } from './Products';
import { Accounts, Cash } from './Treasury';
import { Sales, Collections } from './Commerce';
import { Procurement } from './Procurement';

const roleNames: Record<Role, string> = { SUPERADMIN: 'Superadministrador', ADMIN: 'Administrador', SELLER: 'Vendedor' };
const modules = [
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
  const [section, setSection] = useState<'home' | 'users' | 'people' | 'products' | 'accounts' | 'cash' | 'sales' | 'collections' | 'purchases' | 'expenses'>('home');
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
      {session.permissions.includes('procurement.manage') && <button className={`nav-button ${section === 'purchases' ? 'nav-current' : ''}`} disabled={financialPending} onClick={() => setSection('purchases')} aria-current={section === 'purchases' ? 'page' : undefined}>Compras y proveedores</button>}
      {session.permissions.includes('procurement.manage') && <button className={`nav-button ${section === 'expenses' ? 'nav-current' : ''}`} disabled={financialPending} onClick={() => setSection('expenses')} aria-current={section === 'expenses' ? 'page' : undefined}>Gastos y pagos</button>}
      <ul className="module-list">{modules.filter(module => session.permissions.includes(module.permission)).map(module => <li key={module.name}><span>{module.name}</span><span className="module-status">En preparación</span></li>)}</ul>
    </nav><div className="sidebar-footer">Cada movimiento, en su lugar.</div></aside>
    <div className="workspace"><header className="topbar"><span>Indecia App</span><div className="account-controls"><span><strong>{session.user.login}</strong><small>{roleNames[session.user.role]}</small></span><button className="text-button" disabled={financialPending} onClick={() => setPasswordOpen(true)}>Cambiar contraseña</button><button className="text-button" disabled={logoutBusy || financialPending} onClick={() => void logout()}>{logoutBusy ? 'Cerrando…' : 'Salir'}</button></div></header>
      <main id="main" tabIndex={-1}>{notice && <p className="message" role="status">{notice}</p>}
        {session.user.mustChangePassword || passwordOpen ? <PasswordForm session={session} required={session.user.mustChangePassword} onSuccess={authenticated} onExpired={expired} onCancel={() => setPasswordOpen(false)} /> : section === 'users' && session.permissions.includes('users.manage') ? <UserManagement session={session} onExpired={expired} onRefresh={async () => { try { setSession(await request<Session>('/auth/me')); } catch (error) { expired(error); throw error; } }} /> : section === 'people' && session.permissions.includes('customers.write') ? <People session={session} onExpired={expired} /> : section === 'products' && session.permissions.includes('inventory.read') ? <Products session={session} onExpired={expired} /> : section === 'accounts' && session.permissions.includes('finance.read') ? <Accounts session={session} onExpired={expired} onPendingChange={setFinancialPending} /> : section === 'cash' && session.permissions.includes('shifts.read.own') ? <Cash session={session} onExpired={expired} onPendingChange={setFinancialPending} /> : section === 'sales' && session.permissions.includes('sales.write') ? <Sales session={session} onExpired={expired} onPendingChange={setFinancialPending} /> : section === 'purchases' && session.permissions.includes('procurement.manage') ? <Procurement key="purchases" mode="purchases" session={session} onExpired={expired} onPendingChange={setFinancialPending} /> : section === 'expenses' && session.permissions.includes('procurement.manage') ? <Procurement key="expenses" mode="expenses" session={session} onExpired={expired} onPendingChange={setFinancialPending} /> : section === 'collections' && session.permissions.includes('payments.write') ? <Collections session={session} onExpired={expired} onPendingChange={setFinancialPending} /> : <>
          <div className="page-heading"><p className="eyebrow">BIENVENIDO A INDECIA</p><h1>Tu espacio de trabajo</h1><p>Ingresaste como {roleNames[session.user.role].toLocaleLowerCase('es-AR')}.</p></div>
          <section className="welcome-panel" aria-labelledby="welcome-title"><div className="welcome-art" aria-hidden="true"><span className="leaf leaf-one" /><span className="leaf leaf-two" /><span className="leaf leaf-three" /><span className="stem" /></div><div><span className="section-tag">PRIMEROS PASOS</span><h2 id="welcome-title">Vamos construyendo Indecia App</h2><p>Tu acceso ya está preparado. Podés gestionar personas y productos, preparar cuentas, abrir tu turno registrar ventas y cobros, gestionar compras, recepciones, gastos y pagos según tu rol. Los demás módulos se irán incorporando.</p>{session.permissions.includes('users.manage') && <button className="primary-button panel-action" disabled={financialPending} onClick={() => setSection('users')}>Administrar usuarios</button>}</div></section>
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

const root = createRoot(document.getElementById('root')!);
if (import.meta.env.DEV && new URLSearchParams(window.location.search).has('ui-playground')) {
  void import('./ui/Playground').then(({ Playground }) => root.render(<StrictMode><Playground /></StrictMode>));
} else {
  root.render(<StrictMode><App /></StrictMode>);
}
