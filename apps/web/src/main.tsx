import { StrictMode, useEffect, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { ApiError, errorMessage, request, type Role, type Session } from './api';
import { sessionEndedMessage } from './features/session/sessionEnd';
import { demoNotice } from './features/session/demo';
import { IDLE_CHECK_MS, idleExpired, lastApiActivity } from './features/session/idle';
import { canOpenUsers, userActionError, usersMode, usersNavLabel } from './features/users/users';
import './ui/theme.css';
import { UserManagement } from './UserManagement';
import { People } from './People';
import { Products } from './Products';
import { Accounts, Cash } from './Treasury';
import { Collections } from './Commerce';
import { Sales } from './Sales';
import { Procurement } from './Procurement';
import { Receiving } from './Receiving';
import { canReceive, RECEIVE_PERMISSION } from './features/receiving/receiving';
import { DiscountSettings } from './DiscountSettings';
import { ExpirySettings } from './ExpirySettings';
import { canManageExpiry, EXPIRY_PERMISSION } from './features/expiry/expiry';
import { Tasks } from './Tasks';
import { HomeTasks } from './features/tasks/HomeTasks';
import { canUseTasks, TASKS_PERMISSION } from './features/tasks/tasks';
import { StockControl } from './StockControl';
import { WriteOffReport } from './WriteOffReport';
import { ADJUST_PERMISSION, canAdjustStock } from './features/stock/stock';
import { BadgePercent, CalendarClock, ChartColumn, ClipboardCheck, PackageMinus, HandCoins, House, Landmark, ListChecks, LogOut, Package, PackagePlus, Receipt, Settings, ShieldCheck, ShoppingCart, Truck, Users, Wallet, LockKeyhole, type LucideIcon } from 'lucide-react';
import { Alert, Button, Card, ModuleHeader, Sidebar, type SidebarItem, type SidebarSection } from './ui';
import { homeDateText } from './features/home/home';
import './app-nav.css';
import './modules.css';
import './login.css';
import { Brand } from './Brand';
import { clearAllPending, clearOtherUsersPending } from './pendingOperation';

const roleNames: Record<Role, string> = { SUPERADMIN: 'Superadministrador', ADMIN: 'Administrador', SELLER: 'Vendedor' };
type Section = 'home' | 'users' | 'people' | 'products' | 'accounts' | 'cash' | 'sales' | 'collections' | 'purchases' | 'expenses' | 'discounts' | 'expiry' | 'receiving' | 'tasks' | 'stockControl' | 'writeOffs';

function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [unavailable, setUnavailable] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [section, setSection] = useState<Section>('home');
  const [logoutBusy, setLogoutBusy] = useState(false);
  const [financialPending, setFinancialPending] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try { return localStorage.getItem('indecia.sidebar.collapsed') === 'true'; }
    catch { return false; }
  });

  function changeSidebarCollapsed(value: boolean) {
    try { localStorage.setItem('indecia.sidebar.collapsed', String(value)); setSidebarCollapsed(value); }
    catch { setSidebarCollapsed(false); }
  }

  // D-100: con cualquier sesión nueva (login, recarga con la sesión viva, refresco del usuario) se borra el reintento de
  // recepción de otra persona. `authenticated` también lo hace antes de mostrar nada; esto cubre los caminos que no pasan
  // por ahí (revisión de `seguridad`).
  const sessionUserId = session?.user.id;
  useEffect(() => { if (sessionUserId) clearOtherUsersPending(sessionUserId); }, [sessionUserId]);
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
      // F3.8: al recargar con la sesión vencida, el ingreso dice por qué (solo si la API mandó el motivo).
      else if (error.code) setNotice(sessionEndedMessage(error.code));
      setSession(null);
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; controller.abort(); };
  }, [attempt]);

  // F3.8 (agregado de Agus del 27/11): a los 30 min sin respuestas de la API, la web vuelve sola al ingreso y deja de
  // mostrar los datos. Solo compara la hora: nunca llama al servidor (no mantiene viva la sesión). Los reintentos
  // pendientes se conservan, como en cualquier 401: la misma persona puede volver a entrar y reintentar.
  const hasSession = session !== null;
  useEffect(() => {
    if (!hasSession) return;
    // La sesión siempre llega con una respuesta (ingreso o /auth/me) que ya quedó registrada; esto es solo un respaldo.
    const startedAt = Date.now();
    function check() {
      if (!idleExpired(lastApiActivity() ?? startedAt, Date.now())) return;
      setSession(null); setSection('home'); setPasswordOpen(false); setNotice(sessionEndedMessage('SESSION_IDLE'));
    }
    const timer = setInterval(check, IDLE_CHECK_MS);
    // Con la pestaña oculta o la PC suspendida el intervalo se frena: al volver se controla en el acto.
    function visible() { if (document.visibilityState === 'visible') check(); }
    document.addEventListener('visibilitychange', visible);
    window.addEventListener('focus', check);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', visible); window.removeEventListener('focus', check); };
  }, [hasSession]);

  function expired(error: unknown) {
    if (error instanceof ApiError && error.status === 401) {
      setSession(null); setSection('home'); setPasswordOpen(false); setNotice(sessionEndedMessage(error.code));
    }
  }
  function authenticated(data: Session) {
    // D-100: el reintento de recepción de otra persona no queda en esta pestaña.
    clearOtherUsersPending(data.user.id);
    setSession(data); setNotice(''); setPasswordOpen(false); setSection('home');
  }
  async function logout() {
    if (!session) return;
    setLogoutBusy(true); setNotice('');
    try {
      await request('/auth/logout', { method: 'POST', csrfToken: session.csrfToken });
      // S-03: al salir a propósito no queda nada para la próxima persona (en un 401 sí se conserva para reintentar).
      clearAllPending();
      setSession(null); setSection('home'); setPasswordOpen(false); setNotice('Cerraste tu sesión.');
    } catch (error) { expired(error); setNotice(errorMessage(error)); }
    finally { setLogoutBusy(false); }
  }

  if (loading) return <div className="auth-layout"><Brand /><main className="auth-card" aria-busy="true"><h1>Preparando tu espacio</h1><p role="status">Comprobando tu sesión…</p></main></div>;
  if (!session) return <div className="auth-layout"><Brand />{unavailable ? <main className="auth-card"><h1>Volvamos a conectar</h1><p role="alert">{notice}</p><button className="primary-button" onClick={() => setAttempt(value => value + 1)}>Volver a intentar</button></main> : <Login notice={notice} onSuccess={authenticated} /> }<p className="auth-footer">Indecia · Morteros, Córdoba</p></div>;

  function navItem(id: Section, label: string, icon: LucideIcon, permission?: string): SidebarItem[] {
    if (permission !== undefined && !session!.permissions.includes(permission)) return [];
    return [{ id, label, icon, disabled: financialPending }];
  }
  const usersModeOf = usersMode(session.permissions);
  const navigation: SidebarSection[] = [
    { id: 'start', items: navItem('home', 'Inicio', House) },
    { id: 'operations', title: 'Operación', items: [...navItem('sales', 'Ventas', ShoppingCart, 'sales.write'), ...navItem('collections', 'Cobros', HandCoins, 'payments.write'), ...navItem('cash', 'Caja y turnos', Wallet, 'shifts.read.own'), ...navItem('tasks', 'Tareas', ListChecks, TASKS_PERMISSION)] },
    // F2.2: "Recibir mercadería" pide `receipts.write` (vendedora, administración y superadmin): para la vendedora es su
    // única entrada de compras; el resto de la sección sigue con `procurement.manage`. El servidor vuelve a controlarlo.
    { id: 'procurement', title: 'Compras y gastos', items: [...navItem('receiving', 'Recibir mercadería', PackagePlus, RECEIVE_PERMISSION), ...navItem('purchases', 'Compras y proveedores', Truck, 'procurement.manage'), ...navItem('expenses', 'Gastos y pagos', Receipt, 'procurement.manage')] },
    { id: 'data', title: 'Datos', items: [...navItem('people', 'Clientes y proveedores', Users, 'customers.write'), ...navItem('products', 'Productos y stock', Package, 'inventory.read'), ...navItem('accounts', 'Cuentas', Landmark, 'finance.read')] },
    // F1.4 (D-43): solo administración y superadmin tienen `commerce.manage`; el servidor vuelve a controlarlo en cada endpoint.
    // F2.1: "Vencimientos por categoría" pide `inventory.manage` (administración y superadmin), igual que su API.
    // F2.6: "Control de stock" y "Pérdida por mermas" piden `stock.adjust` (A y S, D-122); la vendedora da de baja desde los lotes y las tareas.
    { id: 'admin', title: 'Gestión', items: [...navItem('discounts', 'Descuentos y parámetros', BadgePercent, 'commerce.manage'), ...navItem('expiry', 'Vencimientos por categoría', CalendarClock, EXPIRY_PERMISSION), ...navItem('stockControl', 'Control de stock', ClipboardCheck, ADJUST_PERMISSION), ...navItem('writeOffs', 'Pérdida por mermas', PackageMinus, ADJUST_PERMISSION), ...(usersModeOf ? navItem('users', usersNavLabel(usersModeOf), ShieldCheck) : [])] },
    { id: 'soon', title: 'Próximamente', collapsible: true, items: [
      ...(session.permissions.includes('finance.read') ? [{ id: 'reports', label: 'Reportes', icon: ChartColumn, hint: 'En preparación', disabled: true }] : []),
      ...(session.permissions.includes('config.manage') ? [{ id: 'settings', label: 'Configuración', icon: Settings, hint: 'En preparación', disabled: true }] : []),
    ] },
  ];
  function selectSection(id: string) {
    const item = navigation.flatMap(group => group.items).find(candidate => candidate.id === id);
    if (financialPending || !item || item.disabled) return;
    if (id === 'home' || id === 'users' || id === 'people' || id === 'products' || id === 'accounts' || id === 'cash' || id === 'sales' || id === 'collections' || id === 'purchases' || id === 'expenses' || id === 'discounts' || id === 'expiry' || id === 'receiving' || id === 'tasks' || id === 'stockControl' || id === 'writeOffs') setSection(id);
  }
  return <div className="app-shell ui-app-shell">
    <a className="skip-link" href="#main">Ir al contenido</a>
    <Sidebar tone="neutral" brand={<Brand />} sections={navigation} activeId={section} onSelect={selectSection} collapsed={sidebarCollapsed} onCollapsedChange={changeSidebarCollapsed}
      user={{ name: session.user.login, caption: roleNames[session.user.role], initials: session.user.login.slice(0, 2).toLocaleUpperCase('es-AR') }}
      userActions={[{ id: 'password', label: 'Cambiar contraseña', icon: LockKeyhole, disabled: financialPending, onSelect: () => { if (!financialPending) setPasswordOpen(true); } }, { id: 'logout', label: logoutBusy ? 'Cerrando…' : 'Salir', icon: LogOut, disabled: logoutBusy || financialPending, onSelect: () => { if (!logoutBusy && !financialPending) void logout(); } }]} />
    <div className="workspace ui-workspace"><main id="main" className="ui-main" tabIndex={-1}>{notice && <p className="message" role="status">{notice}</p>}
        {session.user.mustChangePassword || passwordOpen ? <PasswordForm session={session} required={session.user.mustChangePassword} onSuccess={authenticated} onExpired={expired} onCancel={() => setPasswordOpen(false)} /> : section === 'users' && canOpenUsers(session.permissions) ? <UserManagement session={session} onExpired={expired} onRefresh={async () => { try { setSession(await request<Session>('/auth/me')); } catch (error) { expired(error); throw error; } }} /> : section === 'people' && session.permissions.includes('customers.write') ? <People session={session} onExpired={expired} /> : section === 'products' && session.permissions.includes('inventory.read') ? <Products session={session} onExpired={expired} onPendingChange={setFinancialPending} /> : section === 'accounts' && session.permissions.includes('finance.read') ? <Accounts session={session} onExpired={expired} onPendingChange={setFinancialPending} /> : section === 'cash' && session.permissions.includes('shifts.read.own') ? <Cash session={session} onExpired={expired} onPendingChange={setFinancialPending} /> : section === 'sales' && session.permissions.includes('sales.write') ? <Sales session={session} onExpired={expired} onPendingChange={setFinancialPending} /> : section === 'purchases' && session.permissions.includes('procurement.manage') ? <Procurement key="purchases" mode="purchases" session={session} onExpired={expired} onPendingChange={setFinancialPending} onOpenReceiving={canReceive(session.permissions) ? () => setSection('receiving') : undefined} /> : section === 'expenses' && session.permissions.includes('procurement.manage') ? <Procurement key="expenses" mode="expenses" session={session} onExpired={expired} onPendingChange={setFinancialPending} /> : section === 'receiving' && canReceive(session.permissions) ? <Receiving session={session} onExpired={expired} onPendingChange={setFinancialPending} onOpenPurchases={session.permissions.includes('procurement.manage') ? () => setSection('purchases') : undefined} /> : section === 'collections' && session.permissions.includes('payments.write') ? <Collections session={session} onExpired={expired} onPendingChange={setFinancialPending} /> : section === 'discounts' && session.permissions.includes('commerce.manage') ? <DiscountSettings session={session} onExpired={expired} onPendingChange={setFinancialPending} /> : section === 'expiry' && canManageExpiry(session.permissions) ? <ExpirySettings session={session} onExpired={expired} onPendingChange={setFinancialPending} onOpenParameters={session.permissions.includes('commerce.manage') ? () => setSection('discounts') : undefined} /> : section === 'tasks' && canUseTasks(session.permissions) ? <Tasks session={session} onExpired={expired} /> : section === 'stockControl' && canAdjustStock(session.permissions) ? <StockControl session={session} onExpired={expired} onPendingChange={setFinancialPending} /> : section === 'writeOffs' && canAdjustStock(session.permissions) ? <WriteOffReport session={session} onExpired={expired} onPendingChange={setFinancialPending} /> : <>
          {/* P1 (DESIGN.md §4 y §6): encabezado con la fecha del local; después, "Qué pide atención" y la bienvenida. */}
          <ModuleHeader eyebrow="Lo que pasa hoy en el local" title="Inicio" meta={homeDateText(new Date())} description={`Ingresaste como ${roleNames[session.user.role].toLocaleLowerCase('es-AR')}.`} />
          {/* F2.4: tareas pendientes (los tres roles) y, para A y S, el aviso de la revisión diaria. */}
          {canUseTasks(session.permissions) && <HomeTasks permissions={session.permissions} csrfToken={session.csrfToken} onExpired={expired} onOpenTasks={() => { if (!financialPending) setSection('tasks'); }} />}
          <Card title="Vamos construyendo Indecia App" className="home-welcome"><p>Tu acceso ya está preparado. Podés gestionar personas y productos, preparar cuentas, abrir tu turno, registrar ventas y cobros, gestionar compras, recepciones, gastos y pagos según tu rol. Los demás módulos se irán incorporando.</p>{session.permissions.includes('users.manage') && <div><Button variant="primary" disabled={financialPending} onClick={() => setSection('users')}>Administrar usuarios</Button></div>}</Card>
        </>}
      </main>
    </div>
  </div>;
}

function Login({ notice, onSuccess }: { notice: string; onSuccess: (session: Session) => void }) {
  const [login, setLogin] = useState(''); const [password, setPassword] = useState('');
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const demo = demoNotice(import.meta.env);
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('');
    const submittedPassword = password; setPassword('');
    try { onSuccess(await request<Session>('/auth/login', { method: 'POST', body: { login: login.trim(), password: submittedPassword } })); }
    catch (failure) { setError(errorMessage(failure, true)); }
    finally { setBusy(false); }
  }
  return <main className="auth-card">{demo && <Alert note>{demo}</Alert>}<p className="eyebrow">Bienvenido</p><h1>Ingresá a tu cuenta</h1><p className="form-description">Tu usuario es personal. Usá las credenciales que te entregó el administrador.</p>{notice && <p className="message" role="status">{notice}</p>}<form onSubmit={event => void submit(event)} aria-busy={busy}><fieldset disabled={busy}><label htmlFor="login">Usuario</label><input id="login" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required minLength={3} maxLength={64} pattern="[a-zA-Z0-9._@+\-]+" title="Entre 3 y 64 letras, números o . _ @ + -" value={login} onChange={event => setLogin(event.target.value)} /><label htmlFor="password">Contraseña</label><input id="password" name="password" type="password" autoComplete="current-password" required maxLength={128} value={password} onChange={event => setPassword(event.target.value)} />{error && <p className="error-message" role="alert">{error}</p>}<button className="primary-button full-width" type="submit">{busy ? 'Ingresando…' : 'Ingresar'}</button></fieldset></form><p className="form-footnote">Si no tenés acceso, pedile ayuda al superadministrador.</p></main>;
}

function PasswordForm({ session, required, onSuccess, onExpired, onCancel }: { session: Session; required: boolean; onSuccess: (session: Session) => void; onExpired: (error: unknown) => void; onCancel: () => void }) {
  const [current, setCurrent] = useState(''); const [next, setNext] = useState(''); const [confirmation, setConfirmation] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault(); setError('');
    if (next !== confirmation) { setError('Las contraseñas nuevas no coinciden.'); return; }
    if (next === current) { setError('Elegí una contraseña distinta de la actual.'); return; }
    setBusy(true); const body = { currentPassword: current, newPassword: next }; setCurrent(''); setNext(''); setConfirmation('');
    try { onSuccess(await request<Session>('/auth/password', { method: 'POST', csrfToken: session.csrfToken, body })); }
    catch (failure) { onExpired(failure); setError(userActionError(failure instanceof ApiError ? failure.code : undefined, errorMessage(failure))); }
    finally { setBusy(false); }
  }
  return <section className="form-panel narrow-panel"><p className="eyebrow">Cuidá tu acceso</p><h1>{required ? 'Elegí tu contraseña personal' : 'Cambiar contraseña'}</h1><p className="form-description">{required ? 'Antes de continuar, reemplazá la contraseña inicial.' : 'Las otras sesiones abiertas se cerrarán al guardar.'} Usá entre 12 y 128 caracteres.</p><form onSubmit={event => void submit(event)} aria-busy={busy}><fieldset disabled={busy}><label htmlFor="current-password">Contraseña actual</label><input id="current-password" type="password" autoComplete="current-password" required maxLength={128} value={current} onChange={event => setCurrent(event.target.value)} /><label htmlFor="new-password">Nueva contraseña</label><input id="new-password" type="password" autoComplete="new-password" required minLength={12} maxLength={128} value={next} onChange={event => setNext(event.target.value)} /><label htmlFor="confirm-password">Repetir nueva contraseña</label><input id="confirm-password" type="password" autoComplete="new-password" required minLength={12} maxLength={128} value={confirmation} onChange={event => setConfirmation(event.target.value)} />{error && <p className="error-message" role="alert">{error}</p>}<div className="form-actions"><button type="submit" className="primary-button">{busy ? 'Guardando…' : 'Guardar contraseña'}</button>{!required && <button type="button" className="secondary-button" onClick={onCancel}>Cancelar</button>}</div></fieldset></form></section>;
}

const root = createRoot(document.getElementById('root')!);
if (import.meta.env.DEV && new URLSearchParams(window.location.search).has('ticket-preview')) {
  void import('./features/sales/TicketPreview').then(({ TicketPreview }) => root.render(<StrictMode><TicketPreview /></StrictMode>));
} else if (import.meta.env.DEV && new URLSearchParams(window.location.search).has('ui-playground')) {
  void import('./ui/Playground').then(({ Playground }) => root.render(<StrictMode><Playground /></StrictMode>));
} else {
  root.render(<StrictMode><App /></StrictMode>);
}
