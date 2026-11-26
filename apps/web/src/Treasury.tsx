import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError, errorMessage, request, type Session } from './api';
import { CASH_CLOSE_SESSION, closedSession } from './features/session/sessionEnd';
import './treasury.css';
import { Plus, RefreshCw } from 'lucide-react';
import { Alert, Button, Modal, ModuleHeader } from './ui';
import { sendTracked } from './pendingOperation';
import { PendingRecoveryNotice, usePendingRecovery } from './features/pending/PendingRecovery';

type Props = { session: Session; onExpired: (error: unknown) => void; onPendingChange?: (pending: boolean) => void };
function usePendingOperation(pending: boolean, notify?: (pending: boolean) => void) {
  useEffect(() => { notify?.(pending); return () => notify?.(false); }, [pending, notify]);
  useEffect(() => { if (!pending) return; const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; }; window.addEventListener('beforeunload', warn); return () => window.removeEventListener('beforeunload', warn); }, [pending]);
}
type AccountKind = 'PETTY_CASH' | 'MAIN_CASH' | 'BANK' | 'PROCESSOR_PENDING';
type Account = { id: string; code: string; name: string; kind: AccountKind; currency: string; active: boolean; openingConfigured: boolean; balance: string | null };
type AccountOption = Pick<Account, 'id' | 'code' | 'name' | 'kind'>;
type ShiftPerson = { id: string; name: string };
// F1.2: el turno es de la caja (M-14); openedBy es quien lo abrió.
type Shift = { id: string; userId: string; openedBy: ShiftPerson; accountId: string; accountName: string; status: 'OPEN' | 'CLOSING' | 'CONFIRMED'; expectedOpeningCash: string; openingCash: string; openingDifference: string; openingDifferenceReason: string | null; expectedCash: string; countedCash: string | null; retainedCash: string | null; difference?: string | null; openedAt: string; closingStartedAt: string | null; closingStartedBy: ShiftPerson | null; closedAt: string | null; closedBy: ShiftPerson | null };
type CashAccount = { id: string; name: string };
// D-27 (conteo a ciegas): el esperado llega recién después de declarar lo contado.
type DeclaredCount = { accountId: string; openingCash: string; expectedOpeningCash: string; difference: string };
type CashOptions = { accounts: AccountOption[]; canAdjustDifference: boolean; canTransferOwnCash: boolean };
const kinds: Record<AccountKind, string> = { PETTY_CASH: 'Caja menor', MAIN_CASH: 'Caja mayor', BANK: 'Cuenta bancaria o Mercado Pago', PROCESSOR_PENDING: 'Pendiente de acreditación (Payway)' };
class InputError extends Error {}
function decimal(value: string, signed = false): string {
  const text = value.trim().replace(',', '.');
  if (!(signed ? /^-?\d{1,12}(?:\.\d{1,2})?$/ : /^\d{1,12}(?:\.\d{1,2})?$/).test(text)) throw new InputError('Ingresá un importe válido, con hasta dos decimales y sin separadores de miles.');
  const negative = text.startsWith('-'); const [integer = '0', fraction = ''] = (negative ? text.slice(1) : text).split('.');
  const amount = BigInt(integer) * 100n + BigInt(fraction.padEnd(2, '0'));
  return `${negative && amount !== 0n ? '-' : ''}${amount / 100n}.${String(amount % 100n).padStart(2, '0')}`;
}
function cents(value: string): bigint { const normalized = decimal(value, true); const negative = normalized.startsWith('-'); const parts = (negative ? normalized.slice(1) : normalized).split('.'); const result = BigInt(parts[0]!) * 100n + BigInt(parts[1]!); return negative ? -result : result; }
function money(value: string | null | undefined): string {
  if (value == null) return 'Sin saldo inicial';
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value); if (!match) return value;
  return `$ ${match[1]}${match[2]!.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${(match[3] ?? '').padEnd(2, '0')}`;
}
function localDateTime(): string { const now = new Date(); const pad = (n: number) => String(n).padStart(2, '0'); return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`; }
function instant(value: string): string { const date = new Date(value); if (!value || Number.isNaN(date.getTime())) throw new InputError('Elegí una fecha y hora de corte válidas.'); return date.toISOString(); }
function when(value: string | null): string { return value ? new Date(value).toLocaleString('es-AR') : 'Abierto'; }
const statusLabel: Record<Shift['status'], string> = { OPEN: 'Abierto', CLOSING: 'En cierre', CONFIRMED: 'Confirmado' };
function signedCents(result: bigint): string { const abs = result < 0n ? -result : result; return `${result < 0n ? '-' : ''}${abs / 100n}.${String(abs % 100n).padStart(2, '0')}`; }
function message(error: unknown): string {
  if (error instanceof InputError) return error.message;
  const accountErrors: Record<string, string> = {
    ACCOUNT_KIND_HAS_OPERATIONS: 'La cuenta ya tiene operaciones vinculadas. Su tipo no puede cambiarse; requiere una corrección auditada.',
    ACCOUNT_HAS_OPEN_SHIFT: 'Cerrá el turno abierto antes de deshabilitar o borrar esta cuenta.',
    NEGATIVE_CASH_OPENING: 'Una apertura negativa solo se puede conservar en una cuenta bancaria.',
    ACCOUNT_NOT_FOUND: 'La cuenta fue borrada o ya no está disponible. Actualizá el listado.',
  };
  if (error instanceof ApiError && error.code && accountErrors[error.code]) return accountErrors[error.code]!;
  const status = error instanceof ApiError ? error.status : 0;
  if (status === 401) return 'Tu sesión terminó. Volvé a ingresar.';
  if (status === 403) return 'Tu cuenta no tiene permiso para esta operación.';
  if (status === 409 || status === 400) return errorMessage(error);
  if (status === 404) return 'No encontramos la cuenta o el turno. Actualizá la pantalla.';
  if (status === 0 || status >= 500) return 'No recibimos confirmación. Reintentá sin cambiar los datos para conservar la misma solicitud y evitar duplicados.';
  return 'No pudimos completar la operación. Volvé a intentar cuando se restablezca la conexión.';
}
function useRequestKey() {
  const operation = useRef<{ payload: string; key: string } | null>(null);
  return { forPayload(payload: unknown) { const text = JSON.stringify(payload); if (operation.current?.payload !== text) operation.current = { payload: text, key: crypto.randomUUID() }; return operation.current.key; }, clear() { operation.current = null; } };
}
function AmountInput({ id, label, value, set, disabled, required = true, signed = false, readOnly = false }: { id: string; label: string; value: string; set: (value: string) => void; disabled?: boolean; required?: boolean; signed?: boolean; readOnly?: boolean }) {
  return <div><label htmlFor={id}>{label}</label><input id={id} type="text" inputMode="decimal" autoComplete="off" value={value} onChange={event => set(event.target.value)} disabled={disabled} required={required} readOnly={readOnly} maxLength={18} pattern={signed ? '-?[0-9]+([.,][0-9]{1,2})?' : '[0-9]+([.,][0-9]{1,2})?'} placeholder="Importe real" /><small className="treasury-help">Sin separadores de miles; hasta dos decimales.</small></div>;
}

export function Accounts({ session, onExpired, onPendingChange }: Props) {
  const [creating, setCreating] = useState(false);
  const [accounts, setAccounts] = useState<Account[]>([]); const [loading, setLoading] = useState(true); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [notice, setNotice] = useState(''); const [refresh, setRefresh] = useState(0);
  const [code, setCode] = useState(''); const [name, setName] = useState(''); const [kind, setKind] = useState<AccountKind | ''>(''); const [initialize, setInitialize] = useState(false); const [opening, setOpening] = useState(''); const [cutoff, setCutoff] = useState(localDateTime);
  const [initializing, setInitializing] = useState<Account | null>(null); const [initialAmount, setInitialAmount] = useState(''); const [initialCutoff, setInitialCutoff] = useState(localDateTime);
  const [editing, setEditing] = useState<Account | null>(null); const [editCode, setEditCode] = useState(''); const [editName, setEditName] = useState(''); const [editKind, setEditKind] = useState<AccountKind>('BANK'); const [editActive, setEditActive] = useState(true); const [editReason, setEditReason] = useState(''); const [deleting, setDeleting] = useState(false); const [deleteConfirmed, setDeleteConfirmed] = useState(false); const editKey = useRequestKey();
  const [uncertain, setUncertain] = useState<'create' | 'opening' | 'edit' | null>(null); const locked = busy || uncertain !== null; usePendingOperation(locked, onPendingChange);
  const expired = useRef(onExpired); expired.current = onExpired; const createKey = useRequestKey(); const openingKey = useRequestKey(); const configure = session.permissions.includes('config.manage');
  useEffect(() => { const controller = new AbortController(); setLoading(true); setError(''); void request<{ accounts: Account[] }>('/accounts', { signal: controller.signal }).then(data => { if (!controller.signal.aborted) setAccounts(data.accounts); }).catch(failure => { if (!controller.signal.aborted) { expired.current(failure); setError(message(failure)); } }).finally(() => { if (!controller.signal.aborted) setLoading(false); }); return () => controller.abort(); }, [refresh]);
  async function create(event?: FormEvent) {
    event?.preventDefault(); if (!configure || !kind) return; setBusy(true); setError(''); setUncertain(null); setNotice('');
    try {
      const body = { code: code.trim().toUpperCase(), name: name.trim(), kind, ...(initialize ? { openingBalance: decimal(opening, kind === 'BANK'), cutoff: instant(cutoff) } : {}) };
      await request('/accounts', { method: 'POST', csrfToken: session.csrfToken, body: { ...body, idempotencyKey: createKey.forPayload(body) } });
      createKey.clear(); setCreating(false); setCode(''); setName(''); setKind(''); setOpening(''); setInitialize(false); setUncertain(null); setNotice(initialize ? 'Cuenta creada con su saldo inicial registrado.' : 'Cuenta creada. Falta registrar su saldo inicial antes de operar.'); setRefresh(value => value + 1);
    } catch (failure) { setUncertain(failure instanceof ApiError && (failure.status === 0 || failure.status >= 500) ? 'create' : null); onExpired(failure); setError(message(failure)); } finally { setBusy(false); }
  }
  async function initializeAccount(event?: FormEvent) {
    event?.preventDefault(); if (!initializing || !configure) return; setBusy(true); setError(''); setUncertain(null); setNotice('');
    try {
      const body = { amount: decimal(initialAmount, initializing.kind === 'BANK'), cutoff: instant(initialCutoff) };
      await request(`/accounts/${encodeURIComponent(initializing.id)}/opening`, { method: 'POST', csrfToken: session.csrfToken, body: { ...body, idempotencyKey: openingKey.forPayload({ accountId: initializing.id, ...body }) } });
      openingKey.clear(); setInitializing(null); setInitialAmount(''); setUncertain(null); setNotice('Saldo inicial registrado.'); setRefresh(value => value + 1);
    } catch (failure) { setUncertain(failure instanceof ApiError && (failure.status === 0 || failure.status >= 500) ? 'opening' : null); onExpired(failure); setError(message(failure)); } finally { setBusy(false); }
  }
  function edit(account: Account, remove = false) { setEditing(account); setEditCode(account.code); setEditName(account.name); setEditKind(account.kind); setEditActive(account.active); setEditReason(''); setDeleting(remove); setDeleteConfirmed(false); setError(''); setNotice(''); editKey.clear(); }
  async function saveEdit(event?: FormEvent) {
    event?.preventDefault(); if (!editing || !configure || (deleting && !deleteConfirmed)) return;
    setBusy(true); setError(''); setNotice(''); setUncertain(null);
    try {
      if (editReason.trim().length < 3) throw new InputError('Ingresá un motivo de al menos tres caracteres.');
      const body = deleting ? { reason: editReason.trim() } : { code: editCode.trim().toUpperCase(), name: editName.trim(), kind: editKind, active: editActive, reason: editReason.trim() };
      await request(`/accounts/${encodeURIComponent(editing.id)}`, { method: deleting ? 'DELETE' : 'PATCH', csrfToken: session.csrfToken, body: { ...body, idempotencyKey: editKey.forPayload({ accountId: editing.id, deleting, ...body }) } });
      editKey.clear(); setEditing(null); setNotice(deleting ? 'Cuenta borrada del listado. Su apertura y referencias históricas se conservaron.' : 'Cuenta actualizada. Se conservó la apertura y el historial.'); setRefresh(value => value + 1);
    } catch (failure) { setUncertain(failure instanceof ApiError && (failure.status === 0 || failure.status >= 500) ? 'edit' : null); onExpired(failure); setError(message(failure)); } finally { setBusy(false); }
  }
  return <>
    <ModuleHeader title="Cuentas" description="Caja menor, caja mayor, bancos y pendientes de acreditación." actions={<><Button disabled={loading || locked} onClick={() => setRefresh(value => value + 1)}><RefreshCw size={16} strokeWidth={1.6} aria-hidden="true" />Actualizar</Button>{configure && <Button variant="primary" disabled={locked} onClick={() => { setCreating(true); setEditing(null); setInitializing(null); setError(''); }}><Plus size={16} strokeWidth={1.6} aria-hidden="true" />Crear cuenta</Button>}</>} />
    {error && <p className="error-message" role="alert">{error}</p>}{notice && <p className="message" role="status">{notice}</p>}{uncertain && <p className="message" role="status">La confirmación está pendiente. Conservamos la misma solicitud y bloqueamos cambios para evitar duplicados. <button className="secondary-button" type="button" disabled={busy} onClick={() => void (uncertain === 'create' ? create() : uncertain === 'edit' ? saveEdit() : initializeAccount())}>Reintentar la misma operación</button></p>}
    <section className="ui-data-panel"><h2 className="ui-sr-only">Cuentas del negocio</h2><p className="treasury-help">Un saldo pendiente de configurar no equivale a cero. Los saldos se calculan desde los movimientos registrados.</p>
      {loading ? <p role="status">Cargando cuentas…</p> : accounts.length === 0 ? <p>Todavía no hay cuentas configuradas. El superadministrador puede crearlas aquí.</p> : <div className="table-scroll"><table><caption className="sr-only">Cuentas, saldos e inicialización</caption><thead><tr><th scope="col">Cuenta</th><th scope="col">Tipo</th><th scope="col">Estado</th><th scope="col" className="treasury-money">Saldo registrado</th>{configure && <th scope="col">Acciones</th>}</tr></thead><tbody>{accounts.map(account => <tr key={account.id}><td>{account.name}<small>{account.code}</small></td><td>{kinds[account.kind]}</td><td>{account.active ? 'Activa' : 'Inactiva'}{!account.openingConfigured && <small>Saldo inicial pendiente</small>}</td><td className="treasury-money">{account.openingConfigured ? money(account.balance) : 'Sin saldo inicial'}</td>{configure && <td><button className="text-button" disabled={locked} onClick={() => edit(account)}>Editar / {account.active ? 'deshabilitar' : 'reactivar'}</button><button className="text-button" disabled={locked} onClick={() => edit(account, true)}>Borrar</button>{!account.openingConfigured && <button className="text-button" disabled={locked} onClick={() => { setInitializing(account); setInitialAmount(''); setInitialCutoff(localDateTime()); setError(''); setNotice(''); }}>Registrar saldo inicial</button>}</td>}</tr>)}</tbody></table></div>}
    </section>
    {configure && <Modal open={creating} width={760} title="Crear cuenta" preventClose={locked} onClose={() => { if (!locked) setCreating(false); }}>{error && <p className="error-message" role="alert">{error}</p>}{uncertain && <p className="message" role="status">La confirmación está pendiente. Conservamos la misma solicitud. <button className="secondary-button" type="button" disabled={busy} onClick={() => void (uncertain === "create" ? create() : uncertain === "edit" ? saveEdit() : initializeAccount())}>Reintentar la misma operación</button></p>}<section className="form-panel"><h2>Crear cuenta</h2><p className="treasury-help">Creá solo las cuentas que usa Indecia. Por ejemplo: caja menor, caja mayor, MP, BICA y pendientes Payway. Los nombres son sugerencias; no se cargan saldos automáticamente.</p><form onSubmit={event => void create(event)} aria-busy={busy}><fieldset disabled={locked} className="treasury-grid"><div><label htmlFor="account-code">Código de cuenta</label><input id="account-code" autoComplete="off" value={code} onChange={event => setCode(event.target.value)} minLength={2} maxLength={40} required placeholder="Ej.: CAJA_MENOR" /></div><div><label htmlFor="account-name">Nombre de cuenta</label><input id="account-name" value={name} onChange={event => setName(event.target.value)} maxLength={191} required placeholder="Nombre que verá el equipo" /></div><div><label htmlFor="account-kind">Tipo de cuenta</label><select id="account-kind" value={kind} onChange={event => setKind(event.target.value as AccountKind | '')} required><option value="">Elegir tipo</option>{Object.entries(kinds).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div><div className="treasury-wide"><label className="checkbox-label"><input type="checkbox" checked={initialize} onChange={event => setInitialize(event.target.checked)} /> Registrar saldo inicial ahora</label></div>{initialize && <><AmountInput id="account-opening" label="Saldo inicial real" value={opening} set={setOpening} signed={kind === 'BANK'} /><div><label htmlFor="account-cutoff">Fecha y hora de corte</label><input id="account-cutoff" type="datetime-local" value={cutoff} onChange={event => setCutoff(event.target.value)} required /><small className="treasury-help">Corresponde al saldo informado, no a movimientos históricos.</small></div></>}<div className="form-actions treasury-wide"><button type="button" className="secondary-button" onClick={() => setCreating(false)}>Cancelar</button><button type="submit" className="primary-button">{busy ? 'Guardando…' : 'Crear cuenta'}</button></div></fieldset></form></section></Modal>}
    {configure && editing && <Modal open width={760} title={`${deleting ? 'Borrar cuenta' : 'Editar cuenta'}: ${editing.name}`} preventClose={locked} onClose={() => { if (!locked) setEditing(null); }}>{error && <p className="error-message" role="alert">{error}</p>}{uncertain && <p className="message" role="status">La confirmación está pendiente. Conservamos la misma solicitud. <button className="secondary-button" type="button" disabled={busy} onClick={() => void (uncertain === "create" ? create() : uncertain === "edit" ? saveEdit() : initializeAccount())}>Reintentar la misma operación</button></p>}<section className="form-panel"><h2>{deleting ? 'Borrar cuenta' : 'Editar cuenta'}: {editing.name}</h2><p className="treasury-help">El tipo puede cambiar solo si no hay operaciones vinculadas. La apertura se conserva. Borrar retira la cuenta del listado sin eliminar movimientos ni referencias históricas.</p><form onSubmit={event => void saveEdit(event)} aria-busy={busy}><fieldset disabled={locked} className="treasury-grid">{!deleting && <><div><label htmlFor="edit-account-code">Código de cuenta a editar</label><input id="edit-account-code" value={editCode} onChange={event => setEditCode(event.target.value)} required minLength={2} maxLength={40} /></div><div><label htmlFor="edit-account-name">Nombre de cuenta a editar</label><input id="edit-account-name" value={editName} onChange={event => setEditName(event.target.value)} required maxLength={191} /></div><div><label htmlFor="edit-account-kind">Nuevo tipo de cuenta</label><select id="edit-account-kind" value={editKind} onChange={event => setEditKind(event.target.value as AccountKind)}>{Object.entries(kinds).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div><div><label className="checkbox-label"><input type="checkbox" checked={editActive} onChange={event => setEditActive(event.target.checked)} /> Cuenta activa</label></div></>}<div className="treasury-wide"><label htmlFor="edit-account-reason">Motivo del cambio de cuenta</label><textarea id="edit-account-reason" value={editReason} onChange={event => setEditReason(event.target.value)} required minLength={3} maxLength={255} /></div>{deleting && <div className="treasury-wide"><label className="checkbox-label"><input type="checkbox" checked={deleteConfirmed} onChange={event => setDeleteConfirmed(event.target.checked)} required /> Confirmo que quiero borrar esta cuenta del listado y conservar su historial.</label></div>}<div className="form-actions treasury-wide"><button className="primary-button" type="submit">{deleting ? 'Confirmar borrado de cuenta' : 'Guardar cambios de cuenta'}</button><button className="secondary-button" type="button" onClick={() => setEditing(null)}>Cancelar</button></div></fieldset></form></section></Modal>}
    {configure && initializing && <Modal open width={640} title={`Saldo inicial de ${initializing.name}`} preventClose={locked} onClose={() => { if (!locked) setInitializing(null); }}>{error && <p className="error-message" role="alert">{error}</p>}{uncertain && <p className="message" role="status">La confirmación está pendiente. Conservamos la misma solicitud. <button className="secondary-button" type="button" disabled={busy} onClick={() => void (uncertain === "create" ? create() : uncertain === "edit" ? saveEdit() : initializeAccount())}>Reintentar la misma operación</button></p>}<section className="form-panel narrow-panel"><h2>Saldo inicial de {initializing.name}</h2><p className="treasury-help">Ingresá el saldo real aprobado, incluso si es cero. Esta apertura no se debe repetir ni sumar otra vez a movimientos históricos.</p><form onSubmit={event => void initializeAccount(event)} aria-busy={busy}><fieldset disabled={locked}><AmountInput id="existing-opening" label="Saldo inicial real" value={initialAmount} set={setInitialAmount} signed={initializing.kind === 'BANK'} /><label htmlFor="existing-cutoff">Fecha y hora de corte</label><input id="existing-cutoff" type="datetime-local" value={initialCutoff} onChange={event => setInitialCutoff(event.target.value)} required /><div className="form-actions"><button className="primary-button" type="submit">{busy ? 'Guardando…' : 'Registrar saldo inicial'}</button><button className="secondary-button" type="button" onClick={() => setInitializing(null)}>Cancelar</button></div></fieldset></form></section></Modal>}
  </>;
}

export function Cash({ session, onExpired, onPendingChange }: Props) {
  const [options, setOptions] = useState<CashOptions | null>(null); const [shift, setShift] = useState<Shift | null>(null); const [history, setHistory] = useState<Shift[]>([]); const [loading, setLoading] = useState(true); const [busy, setBusy] = useState(false); const [refresh, setRefresh] = useState(0); const [error, setError] = useState(''); const [notice, setNotice] = useState('');
  const [openingReason, setOpeningReason] = useState(''); const [declared, setDeclared] = useState<DeclaredCount | null>(null);
  const [accountId, setAccountId] = useState(''); const [openingCash, setOpeningCash] = useState(''); const [counted, setCounted] = useState(''); const [retained, setRetained] = useState(''); const [destination, setDestination] = useState(''); const [reason, setReason] = useState('');
  const [from, setFrom] = useState(''); const [to, setTo] = useState(''); const [amount, setAmount] = useState(''); const [transferReason, setTransferReason] = useState('');
  const [uncertain, setUncertain] = useState<'count' | 'open' | 'closing' | 'cancel' | 'close' | 'transfer' | null>(null); const locked = busy || uncertain !== null; usePendingOperation(locked, onPendingChange);
  const countKey = useRequestKey(); const openingKey = useRequestKey(); const closingKey = useRequestKey(); const cancelKey = useRequestKey(); const closeKey = useRequestKey(); const transferKey = useRequestKey(); const expired = useRef(onExpired); expired.current = onExpired;
  const canTransfer = session.permissions.includes('treasury.manage');
  useEffect(() => {
    const controller = new AbortController(); setLoading(true); setError('');
    void Promise.all([request<CashOptions>('/cash/options', { signal: controller.signal }), request<{ shift: Shift | null; account: CashAccount | null }>('/cash/shifts/current', { signal: controller.signal }), request<{ shifts: Shift[] }>('/cash/shifts', { signal: controller.signal })]).then(([choices, current, past]) => { if (!controller.signal.aborted) { setOptions(choices); setShift(current.shift); if (current.account) setAccountId(current.account.id); setHistory(past.shifts); } }).catch(failure => { if (!controller.signal.aborted) { expired.current(failure); setError(message(failure)); } }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [refresh]);
  // D-27 · Paso 1: se declara lo contado (queda auditado) y recién ahí el servidor muestra el esperado y la diferencia.
  async function declareCount(event?: FormEvent) {
    event?.preventDefault(); setBusy(true); setError(''); setUncertain(null); setNotice('');
    try {
      const body = { accountId, openingCash: decimal(openingCash) };
      const result = await sendTracked<{ expectedOpeningCash: string; openingCash: string; difference: string }>('cash', { method: 'POST', path: '/cash/shifts/opening-count', csrfToken: session.csrfToken, userId: session.user.id, body: { ...body, idempotencyKey: countKey.forPayload(body) } });
      countKey.clear(); setOpeningReason(''); setDeclared({ accountId, ...result });
    } catch (failure) { setUncertain(failure instanceof ApiError && (failure.status === 0 || failure.status >= 500) ? 'count' : null); onExpired(failure); setError(message(failure)); } finally { setBusy(false); }
  }
  // Paso 2: se abre con el conteo declarado y el esperado que vio quien abre.
  async function open(event?: FormEvent) {
    event?.preventDefault(); if (!declared) return; setBusy(true); setError(''); setUncertain(null); setNotice('');
    try {
      const differs = cents(declared.difference) !== 0n;
      if (differs && openingReason.trim().length < 3) throw new InputError('Lo contado no coincide con el efectivo esperado: ingresá un motivo de al menos tres caracteres.');
      const body = { accountId: declared.accountId, openingCash: declared.openingCash, expectedOpeningCash: declared.expectedOpeningCash, ...(differs ? { openingDifferenceReason: openingReason.trim() } : {}) }; await sendTracked('cash', { method: 'POST', path: '/cash/shifts', csrfToken: session.csrfToken, userId: session.user.id, body: { ...body, idempotencyKey: openingKey.forPayload(body) } }); openingKey.clear(); setOpeningCash(''); setOpeningReason(''); setDeclared(null); setUncertain(null); setNotice('Turno abierto.'); setRefresh(value => value + 1); }
    catch (failure) { if (failure instanceof ApiError && (failure.code === 'OPENING_EXPECTED_CHANGED' || failure.code === 'OPENING_COUNT_NOT_DECLARED')) setDeclared(null); setUncertain(failure instanceof ApiError && (failure.status === 0 || failure.status >= 500) ? 'open' : null); onExpired(failure); setError(message(failure)); } finally { setBusy(false); }
  }
  async function closingStep(kind: 'closing' | 'cancel') {
    if (!shift) return; setBusy(true); setError(''); setUncertain(null); setNotice('');
    const key = kind === 'closing' ? closingKey : cancelKey; const path = kind === 'closing' ? 'closing' : 'closing/cancel';
    try {
      await sendTracked('cash', { method: 'POST', path: `/cash/shifts/${encodeURIComponent(shift.id)}/${path}`, csrfToken: session.csrfToken, userId: session.user.id, body: { idempotencyKey: key.forPayload({ shiftId: shift.id, kind }) } });
      key.clear(); setUncertain(null); setNotice(kind === 'closing' ? 'Caja en cierre: contá el efectivo. Mientras tanto no se aceptan cobros en efectivo.' : 'Cierre cancelado: la caja vuelve a aceptar efectivo.'); setRefresh(value => value + 1);
    } catch (failure) { setUncertain(failure instanceof ApiError && (failure.status === 0 || failure.status >= 500) ? kind : null); onExpired(failure); setError(message(failure)); } finally { setBusy(false); }
  }
  async function close(event?: FormEvent) {
    event?.preventDefault(); if (!shift) return; setBusy(true); setError(''); setUncertain(null); setNotice('');
    try {
      const countedCash = decimal(counted); const retainedCash = canTransfer ? decimal(retained) : countedCash;
      if (cents(retainedCash) > cents(countedCash)) throw new InputError('El fondo retenido no puede superar el efectivo contado.');
      if (cents(countedCash) !== cents(shift.expectedCash) && reason.trim().length < 3) throw new InputError('Ingresá un motivo de al menos tres caracteres para justificar la diferencia.');
      const withdraw = cents(retainedCash) < cents(countedCash);
      if (withdraw && (!canTransfer || !destination)) throw new InputError('Elegí la caja mayor de destino para registrar el retiro solicitado.');
      const body = { countedCash, retainedCash, ...(withdraw ? { transferToAccountId: destination } : {}), ...(reason.trim() ? { reason: reason.trim() } : {}) };
      const closed = await sendTracked<unknown>('cash', { method: 'POST', path: `/cash/shifts/${encodeURIComponent(shift.id)}/close`, csrfToken: session.csrfToken, userId: session.user.id, body: { ...body, idempotencyKey: closeKey.forPayload({ shiftId: shift.id, ...body }) } });
      closeKey.clear();
      // F3.8 (CP-SEG-05): si el cierre cerró la sesión de quien confirma, se vuelve al ingreso con el motivo.
      if (closedSession(closed)) { onExpired(new ApiError(401, CASH_CLOSE_SESSION)); return; }
      setCounted(''); setRetained(''); setDestination(''); setReason(''); setUncertain(null); setNotice('Turno confirmado. Sus movimientos ya no se pueden editar.'); setRefresh(value => value + 1);
    } catch (failure) { setUncertain(failure instanceof ApiError && (failure.status === 0 || failure.status >= 500) ? 'close' : null); onExpired(failure); setError(message(failure)); } finally { setBusy(false); }
  }
  async function transfer(event?: FormEvent) {
    event?.preventDefault(); if (!canTransfer) return; setBusy(true); setError(''); setUncertain(null); setNotice('');
    try {
      const normalized = decimal(amount); if (cents(normalized) <= 0n || from === to) throw new InputError('Elegí dos cuentas distintas y un importe mayor que cero.');
      const body = { fromAccountId: from, toAccountId: to, amount: normalized, reason: transferReason.trim(), ...(shift && (shift.accountId === from || shift.accountId === to) ? { shiftId: shift.id } : {}) };
      await sendTracked('cash', { method: 'POST', path: '/cash/transfers', csrfToken: session.csrfToken, userId: session.user.id, body: { ...body, idempotencyKey: transferKey.forPayload(body) } });
      transferKey.clear(); setAmount(''); setTransferReason(''); setUncertain(null); setNotice('Transferencia registrada una sola vez en ambas cuentas.'); setRefresh(value => value + 1);
    } catch (failure) { setUncertain(failure instanceof ApiError && (failure.status === 0 || failure.status >= 500) ? 'transfer' : null); onExpired(failure); setError(message(failure)); } finally { setBusy(false); }
  }
  // Operación de caja que quedó sin respuesta en un montaje anterior (por ejemplo, antes de volver a ingresar).
  const recovery = usePendingRecovery<{ expectedOpeningCash?: string; openingCash?: string; difference?: string; sessionClosed?: boolean }>('cash', session, onExpired, (result, pending) => {
    // F3.8 (CP-SEG-05): si el cierre pendiente se confirmó ahora y cerró la sesión, se vuelve al ingreso con el motivo.
    if (closedSession(result)) { onExpired(new ApiError(401, CASH_CLOSE_SESSION)); return; }
    const accountId = pending.body?.accountId;
    if (pending.path === '/cash/shifts/opening-count' && typeof accountId === 'string' && result.expectedOpeningCash && result.openingCash && result.difference) {
      setOpeningReason(''); setDeclared({ accountId, expectedOpeningCash: result.expectedOpeningCash, openingCash: result.openingCash, difference: result.difference });
      setNotice('El conteo pendiente quedó registrado. Revisá la diferencia y abrí el turno.');
    } else setNotice('La operación de caja pendiente quedó registrada.');
    setRefresh(value => value + 1);
  });
  const petty = options?.accounts.filter(account => account.kind === 'PETTY_CASH') ?? [];
  const major = options?.accounts.filter(account => account.kind === 'MAIN_CASH') ?? [];
  const transferable = options?.accounts.filter(account => account.kind !== 'PROCESSOR_PENDING') ?? [];
  let difference: string | null = null;
  try { if (shift && counted.trim()) difference = signedCents(cents(decimal(counted)) - cents(shift.expectedCash)); } catch { /* Invalid partial input is validated on submit. */ }
  const openingDiffers = !!declared && cents(declared.difference) !== 0n;
  // Cancela o confirma el cierre quien lo empezó o administración (F1.2).
  const controlsClosing = !!shift && shift.status === 'CLOSING' && (shift.closingStartedBy?.id === session.user.id || canTransfer);
  // P8: la etapa la decide el estado del turno (no se elige): se muestra como indicador, no como selector.
  // Va dentro del metadato del encabezado (un span), por eso es una lista con roles y no un <ol>.
  const stage = loading || !options ? null : !shift ? 'opening' : shift.status === 'CLOSING' ? 'closing' : 'open';
  const stageIndicator = stage && <span className="treasury-stage" role="list" aria-label="Etapa del turno">{([['opening', 'Apertura'], ['open', 'Turno abierto'], ['closing', 'Cierre']] as const).map(([key, label]) => <span key={key} role="listitem" aria-current={stage === key ? 'step' : undefined}>{label}</span>)}</span>;
  const header = <ModuleHeader title="Caja y turnos" description="Una caja física compartida: un solo turno abierto, en el que vende y cobra cualquiera." meta={stageIndicator || undefined} actions={<Button disabled={loading || locked || recovery.blocking} onClick={() => setRefresh(value => value + 1)}><RefreshCw size={16} strokeWidth={1.6} aria-hidden="true" />Actualizar caja</Button>} />;
  if (recovery.blocking) return <>{header}<PendingRecoveryNotice recovery={recovery} /></>;
  return <>
    {header}<PendingRecoveryNotice recovery={recovery} />
    {error && <p className="error-message" role="alert">{error}</p>}{notice && <p className="message" role="status">{notice}</p>}{uncertain && <p className="message" role="status">La confirmación está pendiente. No cambies los datos ni repitas el movimiento desde otra pantalla. <button className="secondary-button" type="button" disabled={busy} onClick={() => void (uncertain === 'count' ? declareCount() : uncertain === 'open' ? open() : uncertain === 'closing' || uncertain === 'cancel' ? closingStep(uncertain) : uncertain === 'close' ? close() : transfer())}>Reintentar la misma operación</button></p>}
    {loading ? <p role="status">Consultando el turno de la caja…</p> : !options ? <p>No pudimos cargar las cuentas de caja.</p> : <>
      {!shift ? <section className="form-panel narrow-panel"><h2>Abrir turno</h2><p className="treasury-help">Contá el fondo real de la caja menor y cargalo. Después vas a ver el efectivo esperado y la diferencia; si no coinciden, podés recontar o registrar la diferencia con un motivo. Abrir el turno no crea un ingreso nuevo.</p>{petty.length === 0 ? <p>Primero el superadministrador debe configurar caja menor y su saldo inicial en Cuentas.</p> : !declared ? <form onSubmit={event => void declareCount(event)} aria-busy={busy}><fieldset disabled={locked}><label htmlFor="shift-account">Caja menor</label><select id="shift-account" value={accountId} onChange={event => setAccountId(event.target.value)} required><option value="">Elegir caja</option>{petty.map(account => <option key={account.id} value={account.id}>{account.name}</option>)}</select><AmountInput id="shift-opening" label="Efectivo inicial contado" value={openingCash} set={setOpeningCash} /><button type="submit" className="primary-button treasury-submit">{busy ? 'Consultando…' : 'Ver diferencia'}</button></fieldset></form> : <form onSubmit={event => void open(event)} aria-busy={busy}><fieldset disabled={locked}><dl className="treasury-summary"><div><dt>Contaste</dt><dd>{money(declared.openingCash)}</dd></div><div><dt>Efectivo esperado</dt><dd>{money(declared.expectedOpeningCash)}</dd></div><div><dt>Diferencia</dt><dd>{openingDiffers ? <strong>{money(declared.difference)}</strong> : 'Sin diferencia'}</dd></div></dl>{openingDiffers && <><label htmlFor="shift-opening-reason">Motivo de la diferencia</label><textarea id="shift-opening-reason" value={openingReason} onChange={event => setOpeningReason(event.target.value)} required minLength={3} maxLength={255} rows={2} /></>}<button type="submit" className="primary-button treasury-submit">{busy ? 'Abriendo…' : 'Abrir turno'}</button><button type="button" className="secondary-button" onClick={() => { setDeclared(null); setOpeningCash(''); setOpeningReason(''); setError(''); }}>Recontar</button></fieldset></form>}</section> : <>
        <section className="form-panel"><h2>{shift.status === 'CLOSING' ? 'Caja en cierre' : 'Turno abierto de la caja'}</h2>{shift.status === 'CLOSING' && <p className="message" role="status">{shift.closingStartedBy?.name ?? 'Alguien'} está contando el efectivo. Mientras tanto no se aceptan cobros en efectivo; tarjeta, QR y transferencia sí.</p>}<dl className="treasury-summary"><div><dt>Caja</dt><dd>{shift.accountName}</dd></div><div><dt>Abierto por</dt><dd>{shift.openedBy.name}</dd></div><div><dt>Apertura</dt><dd>{when(shift.openedAt)}</dd></div><div><dt>Fondo inicial contado</dt><dd>{money(shift.openingCash)}</dd></div>{cents(shift.openingDifference) !== 0n && <div><dt>Diferencia de apertura</dt><dd>{money(shift.openingDifference)}{shift.openingDifferenceReason ? ` · ${shift.openingDifferenceReason}` : ''}</dd></div>}<div><dt>Efectivo esperado</dt><dd>{money(shift.expectedCash)}</dd></div></dl><p className="treasury-help">Solo incluye efectivo. Cualquier usuario vende y cobra en este turno y queda registrado quién cobró. Tarjetas, QR y transferencias no aumentan este recuento.</p>{shift.status === 'OPEN' && <div className="form-actions"><button type="button" className="primary-button" disabled={locked} onClick={() => void closingStep('closing')}>{busy ? 'Procesando…' : 'Empezar cierre'}</button></div>}</section>
        {shift.status === 'CLOSING' && (!controlsClosing ? <section className="form-panel narrow-panel"><h2>Confirmar cierre de turno</h2><p className="treasury-help">Solo {shift.closingStartedBy?.name ?? 'quien empezó el cierre'} o administración pueden confirmar o cancelar este cierre.</p></section> : <section className="form-panel narrow-panel"><h2>Confirmar cierre de turno</h2><p className="treasury-help">Contá el efectivo físico y justificá cualquier diferencia. Confirmar cierra el turno de la caja y congela sus movimientos.</p><form onSubmit={event => void close(event)} aria-busy={busy}><fieldset disabled={locked}><AmountInput id="shift-counted" label="Efectivo contado al cerrar" value={counted} set={setCounted} />{difference !== null && <Alert className="treasury-difference" tone={cents(difference) === 0n ? 'success' : 'warning'} title={`Diferencia con lo esperado: ${money(difference)}`} />}{canTransfer ? <><AmountInput id="shift-retained" label="Fondo que quedará en caja menor" value={retained} set={setRetained} /><label htmlFor="shift-destination">Caja mayor para el retiro solicitado</label><select id="shift-destination" value={destination} onChange={event => setDestination(event.target.value)}><option value="">Sin retiro a caja mayor</option>{major.map(account => <option key={account.id} value={account.id}>{account.name}</option>)}</select><p className="treasury-help">Si retenés menos de lo contado, se registra el traslado que estás solicitando a caja mayor al confirmar. No es una venta ni un gasto.</p></> : <p className="treasury-help">El efectivo contado queda en caja menor. Solo la dueña o el superadministrador pueden registrar un retiro a caja mayor.</p>}<label htmlFor="shift-reason">Motivo de la diferencia o nota del cierre</label><textarea id="shift-reason" value={reason} onChange={event => setReason(event.target.value)} maxLength={255} rows={3} /><div className="form-actions"><button type="button" className="secondary-button" onClick={() => void closingStep('cancel')}>Cancelar cierre</button><button type="submit" className="primary-button treasury-submit">{busy ? 'Confirmando…' : 'Confirmar cierre'}</button></div></fieldset></form></section>)}
      </>}
      {canTransfer && <section className="form-panel"><h2>Transferir entre cuentas</h2><p className="treasury-help">Registrá un movimiento real. Se descuenta de origen y se suma a destino; no cuenta como venta ni gasto. Si afecta la caja menor con un turno abierto, queda en ese turno; con la caja en cierre no se puede.</p><form onSubmit={event => void transfer(event)} aria-busy={busy}><fieldset disabled={locked} className="treasury-grid"><div><label htmlFor="transfer-from">Cuenta de origen</label><select id="transfer-from" value={from} onChange={event => setFrom(event.target.value)} required><option value="">Elegir origen</option>{transferable.map(account => <option key={account.id} value={account.id}>{account.name}</option>)}</select></div><div><label htmlFor="transfer-to">Cuenta de destino</label><select id="transfer-to" value={to} onChange={event => setTo(event.target.value)} required><option value="">Elegir destino</option>{transferable.filter(account => account.id !== from).map(account => <option key={account.id} value={account.id}>{account.name}</option>)}</select></div><AmountInput id="transfer-amount" label="Importe a transferir" value={amount} set={setAmount} /><div><label htmlFor="transfer-reason">Motivo de la transferencia</label><input id="transfer-reason" value={transferReason} onChange={event => setTransferReason(event.target.value)} required minLength={3} maxLength={255} /></div><div className="treasury-wide"><button className="primary-button" type="submit">{busy ? 'Registrando…' : 'Registrar transferencia'}</button></div></fieldset></form></section>}
      <section className="form-panel"><h2>Turnos registrados</h2><p className="treasury-help">Historial de consulta; no permite editar turnos confirmados.</p>{history.length === 0 ? <p>Todavía no hay turnos registrados.</p> : <div className="table-scroll"><table><caption className="sr-only">Turnos y cierres registrados</caption><thead><tr><th scope="col">Caja</th><th scope="col">Abrió</th><th scope="col">Apertura</th><th scope="col">Cierre</th><th scope="col">Estado</th><th scope="col" className="treasury-money">Esperado</th><th scope="col" className="treasury-money">Contado</th><th scope="col" className="treasury-money">Fondo retenido</th></tr></thead><tbody>{history.map(item => <tr key={item.id}><td>{item.accountName}</td><td>{item.openedBy.name}</td><td>{when(item.openedAt)}</td><td>{when(item.closedAt)}</td><td>{statusLabel[item.status]}</td><td className="treasury-money">{money(item.expectedCash)}</td><td className="treasury-money">{item.countedCash == null ? 'Sin cerrar' : money(item.countedCash)}</td><td className="treasury-money">{item.retainedCash == null ? 'Sin cerrar' : money(item.retainedCash)}</td></tr>)}</tbody></table></div>}</section>
    </>}
  </>;
}
