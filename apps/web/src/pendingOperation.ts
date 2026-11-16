import { ApiError, request } from './api';

/**
 * Confirmaciones sin respuesta (0/5xx/401) que sobreviven a que la pantalla se desmonte (por ejemplo, el 401 que
 * devuelve al login). Se guardan en sessionStorage, que es por pestaña y se borra al cerrarla.
 *
 * Seguridad (la PC de la caja es compartida; cualquiera puede escribir en sessionStorage):
 * - método y ruta tienen que estar en la lista de permitidos de su tipo (S-01); si no, el registro se descarta y nunca
 *   se manda;
 * - el cuerpo se guarda solo si TODAS sus claves están en la lista de permitidas de su tipo y ruta, con valores
 *   acotados (ids, cantidades, importes, fechas, métodos, la clave y el quoteHash) (S-02). Cualquier otra clave
 *   (motivos, referencias, nombres…) hace que se guarde sin cuerpo y quede solo el aviso para revisar;
 * - solo se reenvía con la sesión del mismo usuario que lo dejó (S-04).
 *
 * D-96: la recepción de mercadería (`receipt`) usa el mismo mecanismo. Su remito y su lote son texto, pero acotado a un
 * patrón cerrado (letras, números, espacio y `._/-`, hasta 60); el motivo de la fecha anterior nunca se guarda.
 *
 * Supuesto: hay UN solo lugar guardado por tipo (`indecia.pending.cash` para todas las operaciones de caja). Un éxito
 * posterior de otra operación del mismo tipo lo borra. Hoy no pasa porque cada pantalla queda trabada (en memoria o con
 * el aviso de recuperación) mientras hay un pendiente, y no deja confirmar otra operación del mismo tipo. Si eso cambia,
 * hay que guardar por clave de idempotencia.
 */
export type PendingKind = 'sale' | 'payment' | 'cancel' | 'cash' | 'receipt';
export type PendingMethod = 'POST';
export type PendingOperation = {
  operation: PendingKind;
  method: PendingMethod;
  path: string;
  /** Solo presente si `replayable`; ya contiene la `idempotencyKey`. */
  body?: Record<string, unknown>;
  key: string;
  userId: string;
  /** Instante ISO (UTC) en que quedó sin respuesta. */
  at: string;
  replayable: boolean;
  /**
   * Solo si no se guarda el cuerpo (no se puede reintentar): el importe cargado, como decimal, para que el aviso ayude a
   * encontrar la operación en Ventas, Cobros o Caja. Nunca texto ni datos personales.
   */
  amount?: string;
  /** D-101: solo en la recepción, la fecha de recepción (AAAA-MM-DD), también cuando no se guarda el cuerpo. */
  receivedOn?: string;
};
export type PendingLookup = { kind: 'retry'; pending: PendingOperation } | { kind: 'check'; pending: PendingOperation } | { kind: 'otherUser' };

const STORAGE_PREFIX = 'indecia.pending.';
const KEY = /^[A-Za-z0-9._:-]{1,128}$/;
const USER_ID = /^[A-Za-z0-9._:-]{1,64}$/;

// ---- Valores permitidos en el cuerpo ----
type Rule = (value: unknown) => boolean;
const text = (pattern: RegExp): Rule => value => typeof value === 'string' && pattern.test(value);
const id = text(/^[1-9][0-9]{0,19}$/);
const amount = text(/^-?[0-9]{1,15}(?:\.[0-9]{1,6})?$/);
const date = text(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/);
const token = text(KEY);
const method = text(/^(?:CASH|TRANSFER|DEBIT|CREDIT|QR)$/);
const flag: Rule = value => typeof value === 'boolean';
/** D-96: remito y código de lote, acotados (sin `<`, comillas ni saltos de línea). Otro texto deja la recepción sin cuerpo. */
const shortCode = text(/^[A-Za-z0-9 ._\/-]{1,60}$/);
const quantity = text(/^[0-9]{1,12}(?:\.[0-9]{1,3})?$/);
const cost = text(/^[0-9]{1,12}(?:\.[0-9]{1,6})?$/);
const installments: Rule = value => typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 999;
type Shape = Record<string, Rule>;
const object = (shape: Shape, required: string[] = []): Rule => value => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const entries = Object.entries(value as Record<string, unknown>);
  return required.every(key => key in (value as object)) && entries.every(([key, item]) => Object.hasOwn(shape, key) && shape[key]!(item));
};
const list = (item: Rule, max: number): Rule => value => Array.isArray(value) && value.length <= max && value.every(item);
const paymentItem = object({ method, accountId: id, amount, tendered: amount, installments }, ['method', 'accountId']);

/** S-01 + S-02: rutas permitidas por tipo y, para cada una, las claves permitidas del cuerpo. */
const ROUTES: Record<PendingKind, { path: RegExp; body: Rule | null }[]> = {
  sale: [{ path: /^\/sales$/, body: object({ businessDate: date, saleDiscountPercent: amount, customerId: id, lines: list(object({ skuId: id, quantity: amount, manualDiscountPercent: amount }, ['skuId', 'quantity']), 100), payments: list(paymentItem, 10), quoteHash: token, shiftId: id, idempotencyKey: token, sendTicketEmail: flag }, ['lines', 'payments', 'quoteHash', 'shiftId', 'idempotencyKey']) }],
  payment: [{ path: /^\/payments$/, body: object({ customerId: id, shiftId: id, idempotencyKey: token, components: list(paymentItem, 10), allocations: list(object({ collectibleId: id, amount }, ['collectibleId', 'amount']), 200) }, ['shiftId', 'idempotencyKey', 'components', 'allocations']) }],
  cash: [
    { path: /^\/cash\/shifts\/opening-count$/, body: object({ accountId: id, openingCash: amount, idempotencyKey: token }, ['accountId', 'openingCash', 'idempotencyKey']) },
    { path: /^\/cash\/shifts$/, body: object({ accountId: id, openingCash: amount, expectedOpeningCash: amount, idempotencyKey: token }, ['accountId', 'openingCash', 'expectedOpeningCash', 'idempotencyKey']) },
    { path: /^\/cash\/shifts\/[1-9][0-9]{0,19}\/(?:closing|closing\/cancel)$/, body: object({ idempotencyKey: token }, ['idempotencyKey']) },
    { path: /^\/cash\/shifts\/[1-9][0-9]{0,19}\/close$/, body: object({ countedCash: amount, retainedCash: amount, transferToAccountId: id, idempotencyKey: token }, ['countedCash', 'retainedCash', 'idempotencyKey']) },
    // La transferencia siempre lleva motivo: nunca se guarda su cuerpo.
    { path: /^\/cash\/transfers$/, body: null },
  ],
  // La anulación siempre lleva motivo: nunca se reintenta desde lo guardado.
  cancel: [{ path: /^\/sales\/[1-9][0-9]{0,19}\/cancel$/, body: null }],
  // D-96: sin `reason` en la lista. Con motivo (fecha anterior) se guarda sin cuerpo y queda solo el aviso para revisar.
  // `unitCost` solo lo manda administración; nunca se muestra en el aviso.
  receipt: [{ path: /^\/procurement\/receipts$/, body: object({ supplierId: id, reference: shortCode, noReference: flag, receivedOn: date, idempotencyKey: token, lines: list(object({ skuId: id, quantity, unitCost: cost, lotCode: shortCode, expiresOn: date }, ['skuId', 'quantity']), 100) }, ['supplierId', 'receivedOn', 'idempotencyKey', 'lines']) }],
};

function route(operation: PendingKind, method: unknown, path: unknown) {
  if (method !== 'POST' || typeof path !== 'string') return null;
  return ROUTES[operation].find(candidate => candidate.path.test(path)) ?? null;
}
/** S-01: método y ruta permitidos para el tipo. */
export function routeAllowed(operation: PendingKind, method: unknown, path: unknown): boolean { return route(operation, method, path) !== null; }
/** S-02: true solo si la ruta es del tipo y todas las claves del cuerpo están permitidas para esa ruta. */
export function bodyAllowed(operation: PendingKind, path: string, body: unknown): boolean {
  const rule = route(operation, 'POST', path)?.body;
  return !!rule && rule(body);
}

// ---- S-06: resumen de lo que se va a reintentar (sale del cuerpo guardado, no del servidor) ----
const CASH_LABELS: [RegExp, string][] = [
  [/^\/cash\/shifts\/opening-count$/, 'Conteo de apertura'],
  [/^\/cash\/shifts$/, 'Apertura de turno'],
  [/^\/cash\/shifts\/[1-9][0-9]{0,19}\/closing$/, 'Empezar cierre'],
  [/^\/cash\/shifts\/[1-9][0-9]{0,19}\/closing\/cancel$/, 'Cancelar cierre'],
  [/^\/cash\/shifts\/[1-9][0-9]{0,19}\/close$/, 'Confirmar cierre'],
  [/^\/cash\/transfers$/, 'Transferencia entre cuentas'],
];
function operationLabel(pending: Pick<PendingOperation, 'operation' | 'path'>): string {
  if (pending.operation === 'sale') return 'Venta';
  if (pending.operation === 'payment') return 'Cobro';
  if (pending.operation === 'cancel') return 'Anulación de venta';
  if (pending.operation === 'receipt') return 'Recepción de mercadería';
  return CASH_LABELS.find(([pattern]) => pattern.test(pending.path))?.[1] ?? 'Operación de caja';
}
/** Suma exacta de importes decimales (sin float). null si alguno no es un importe válido. */
function sumAmounts(values: unknown[]): string | null {
  let total = 0n;
  for (const value of values) {
    const match = typeof value === 'string' ? /^(-?)([0-9]{1,15})(?:\.([0-9]{1,6}))?$/.exec(value) : null;
    if (!match) return null;
    const units = BigInt(match[2]!) * 1_000_000n + BigInt((match[3] ?? '').padEnd(6, '0'));
    total += match[1] ? -units : units;
  }
  const negative = total < 0n, abs = negative ? -total : total;
  const fraction = String(abs % 1_000_000n).padStart(6, '0').replace(/0{1,4}$/, '');
  // Para mostrar: 2 decimales, como los importes de la API (si viniera alguno con más, no se muestran centésimos de más).
  return `${negative ? '-' : ''}${abs / 1_000_000n}.${fraction.padEnd(2, '0').slice(0, 2)}`;
}
/** Mismo formato de dinero que el resto de la app ($ 1.234,56). */
function money(value: string): string {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value);
  return match ? `$ ${match[1]}${match[2]!.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${(match[3] ?? '').padEnd(2, '0')}` : 'Sin dato';
}
/** dd/mm hh:mm en la hora del local (Córdoba). */
function localTime(at: string): string | null {
  const date = new Date(at); if (Number.isNaN(date.getTime())) return null;
  const parts = Object.fromEntries(new Intl.DateTimeFormat('es-AR', { timeZone: 'America/Argentina/Cordoba', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date).map(part => [part.type, part.value]));
  const pad = (value: string | undefined) => (value ?? '').padStart(2, '0');
  return `${pad(parts.day)}/${pad(parts.month)} ${pad(parts.hour)}:${pad(parts.minute)}`;
}
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const items = (value: unknown): Record<string, unknown>[] => Array.isArray(value) ? value.filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null) : [];

/** Importe cargado de una operación, a partir de su cuerpo: pagos de la venta, aplicaciones del cobro, contado o transferido. */
function loadedAmount(operation: PendingKind, body: Record<string, unknown>): string | null {
  if (operation === 'sale') { const payments = items(body.payments); return payments.length && payments.every(payment => payment.amount !== undefined) ? sumAmounts(payments.map(payment => payment.amount)) : null; }
  if (operation === 'payment') { const allocations = items(body.allocations); return allocations.length ? sumAmounts(allocations.map(allocation => allocation.amount)) : null; }
  if (operation === 'cash') { const value = body.countedCash ?? body.openingCash ?? body.amount; return typeof value === 'string' ? sumAmounts([value]) : null; }
  return null;
}
/** Cómo se nombra el importe en el resumen según la operación. */
function amountText(pending: Pick<PendingOperation, 'operation' | 'path'>, value: string): string {
  if (pending.operation === 'sale') return `pagos cargados ${money(value)}`;
  if (pending.operation === 'cash' && !/^\/cash\/transfers$/.test(pending.path)) return `contado ${money(value)}`;
  return `importe ${money(value)}`;
}
const AMOUNT = /^-?[0-9]{1,15}\.[0-9]{2}$/;
const RECEIVED_ON = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/;

/**
 * Qué se va a reintentar: operación, importe cargado, cantidad de productos o comprobantes y hora. Es solo para que la
 * persona reconozca la operación; el total real lo calcula y lo devuelve el servidor.
 */
export function pendingSummary(pending: Pick<PendingOperation, 'operation' | 'path' | 'body' | 'at' | 'amount' | 'receivedOn'>): string {
  const parts = [operationLabel(pending)];
  // El cuerpo solo se usa si pasa la lista de permitidos; si no, vale el importe suelto (un decimal) o nada.
  const body = pending.body && bodyAllowed(pending.operation, pending.path, pending.body) ? pending.body : undefined;
  if (!body) {
    if (typeof pending.amount === 'string' && AMOUNT.test(pending.amount)) parts.push(amountText(pending, pending.amount));
  } else if (pending.operation === 'sale') {
    const lines = items(body.lines), total = loadedAmount('sale', body);
    // Sin pagos, la venta va entera a cuenta corriente; con algún efectivo sin importe, lo aplicado lo completa el sistema.
    parts.push(total ? amountText(pending, total) : items(body.payments).length ? 'pagos cargados: los completa el sistema' : 'sin pagos cargados', count(lines.length, 'producto', 'productos'));
  } else if (body && pending.operation === 'payment') {
    const allocations = items(body.allocations);
    const total = sumAmounts(allocations.map(allocation => allocation.amount));
    if (total) parts.push(`importe ${money(total)}`);
    parts.push(count(allocations.length, 'comprobante', 'comprobantes'));
  } else if (body && pending.operation === 'cash') {
    const counted = typeof body.countedCash === 'string' ? body.countedCash : typeof body.openingCash === 'string' ? body.openingCash : null;
    const amount = counted ? sumAmounts([counted]) : null;
    if (amount) parts.push(`contado ${money(amount)}`);
    if (body.transferToAccountId !== undefined) parts.push('con retiro a otra cuenta');
  } else if (body && pending.operation === 'receipt') {
    // Solo cuántos productos: nunca el costo (la vendedora no lo ve) ni el remito o el proveedor.
    parts.push(count(items(body.lines).length, 'producto', 'productos'));
  }
  // D-101: la fecha de recepción ayuda a reconocerla, haya o no cuerpo guardado.
  if (pending.operation === 'receipt') {
    const received = typeof body?.receivedOn === 'string' ? body.receivedOn : pending.receivedOn;
    const match = typeof received === 'string' ? RECEIVED_ON.exec(received) : null;
    if (match) parts.push(`recibida el ${match[3]}/${match[2]}/${match[1]}`);
  }
  const time = localTime(pending.at); if (time) parts.push(time);
  return parts.join(' · ');
}

/** true = conservar el reintento (no se sabe si llegó); false = la respuesta fue definitiva. */
export function retryKeyAfter(failure: unknown): boolean {
  if (!(failure instanceof ApiError)) return true;
  return failure.status === 0 || failure.status >= 500 || failure.status === 401;
}

function storage(): Storage | null {
  try { return globalThis.sessionStorage ?? null; } catch { return null; }
}

/** Guarda el pendiente. Devuelve false si no se pudo (sin almacenamiento, ruta no permitida o datos inválidos): queda solo en memoria. */
export function savePending(input: { operation: PendingKind; method: PendingMethod; path: string; body: Record<string, unknown>; userId: string }, now = new Date()): boolean {
  const key = input.body.idempotencyKey;
  if (typeof key !== 'string' || !KEY.test(key) || !USER_ID.test(input.userId) || !routeAllowed(input.operation, input.method, input.path)) return false;
  const replayable = bodyAllowed(input.operation, input.path, input.body);
  // Sin cuerpo (lleva motivo u otro texto): se guarda solo el importe cargado, si se puede leer, para el aviso de revisar.
  const amount = replayable ? null : loadedAmount(input.operation, input.body);
  const receivedOn = input.operation === 'receipt' && typeof input.body.receivedOn === 'string' && RECEIVED_ON.test(input.body.receivedOn) ? input.body.receivedOn : null;
  const record: PendingOperation = { operation: input.operation, method: input.method, path: input.path, ...(replayable ? { body: input.body } : {}), ...(amount && AMOUNT.test(amount) ? { amount } : {}), ...(receivedOn ? { receivedOn } : {}), key, userId: input.userId, at: now.toISOString(), replayable };
  const store = storage(); if (!store) return false;
  try { store.setItem(STORAGE_PREFIX + input.operation, JSON.stringify(record)); return true; } catch { return false; }
}

export function clearPending(operation: PendingKind): void {
  const store = storage(); if (!store) return;
  try { store.removeItem(STORAGE_PREFIX + operation); } catch { /* Sin almacenamiento: no hay nada que borrar. */ }
}

/** S-03: al cerrar sesión a propósito se borran todos (en el 401 no: el mismo usuario puede reintentar). */
export function clearAllPending(): void {
  for (const operation of ['sale', 'payment', 'cancel', 'cash', 'receipt'] as const) clearPending(operation);
}

/**
 * D-100 (Agus, 16/11): al iniciar sesión otra persona, el reintento de recepción de otro usuario se BORRA del
 * almacenamiento (no basta con no mostrarlo): si era de administración, podía llevar costos de compra. Solo la recepción;
 * los demás tipos siguen mostrando "es de otro usuario" hasta que se abre su pantalla.
 */
export function clearOtherUsersPending(currentUserId: string, operations: readonly PendingKind[] = ['receipt']): void {
  for (const operation of operations) {
    const pending = readPending(operation);
    if (pending && pending.userId !== currentUserId) clearPending(operation);
  }
}

/** Lee sin modificar lo válido. Un registro ilegible o con método/ruta ajenos a su tipo se descarta. */
export function readPending(operation: PendingKind): PendingOperation | null {
  const store = storage(); if (!store) return null;
  let raw: string | null;
  try { raw = store.getItem(STORAGE_PREFIX + operation); } catch { return null; }
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<PendingOperation>;
    const valid = value.operation === operation && routeAllowed(operation, value.method, value.path)
      && typeof value.key === 'string' && KEY.test(value.key) && typeof value.userId === 'string' && USER_ID.test(value.userId)
      && typeof value.at === 'string' && typeof value.replayable === 'boolean'
      && (value.body === undefined || (typeof value.body === 'object' && value.body !== null && !Array.isArray(value.body)))
      && (value.amount === undefined || (typeof value.amount === 'string' && AMOUNT.test(value.amount)))
      && (value.receivedOn === undefined || (operation === 'receipt' && typeof value.receivedOn === 'string' && RECEIVED_ON.test(value.receivedOn)));
    if (valid) return value as PendingOperation;
  } catch { /* Registro corrupto: se descarta abajo. */ }
  clearPending(operation);
  return null;
}

/** Se puede reenviar: ruta y cuerpo permitidos y la clave del cuerpo coincide con la guardada. */
function replayable(pending: PendingOperation): pending is PendingOperation & { body: Record<string, unknown> } {
  return pending.replayable && !!pending.body && routeAllowed(pending.operation, pending.method, pending.path)
    && bodyAllowed(pending.operation, pending.path, pending.body) && pending.body.idempotencyKey === pending.key;
}

/** Clasifica sin efectos secundarios (la pantalla borra el de otro usuario en un efecto). */
export function classifyPending(pending: PendingOperation | null, currentUserId: string): PendingLookup | null {
  if (!pending || !routeAllowed(pending.operation, pending.method, pending.path)) return null;
  if (pending.userId !== currentUserId) return { kind: 'otherUser' };
  // Se vuelve a validar al leer: nunca se reenvía algo fuera de la lista aunque se haya escrito a mano.
  if (replayable(pending)) return { kind: 'retry', pending };
  return { kind: 'check', pending };
}

/** La pantalla abre directo el formulario con el aviso solo si el pendiente es del usuario actual. */
export function resumesOnMount(lookup: PendingLookup | null): boolean {
  return lookup?.kind === 'retry' || lookup?.kind === 'check';
}

/** Si es de otro usuario, lo borra: no se puede reintentar con otra sesión (la clave es por usuario y duplicaría). */
export function pendingFor(operation: PendingKind, currentUserId: string): PendingLookup | null {
  const lookup = classifyPending(readPending(operation), currentUserId);
  if (lookup?.kind === 'otherUser') clearPending(operation);
  return lookup;
}

/**
 * Envía una confirmación y deja el pendiente al día: lo borra ante una respuesta definitiva y lo guarda (con el usuario
 * de la sesión) ante 0/5xx/401 o un error desconocido. Solo envuelve el pedido: los errores de validación previos no
 * llegan acá y no dejan pendientes.
 */
export async function sendTracked<T>(operation: PendingKind, input: { method: PendingMethod; path: string; body: Record<string, unknown>; csrfToken: string; userId: string }): Promise<T> {
  try {
    const result = await request<T>(input.path, { method: input.method, body: input.body, csrfToken: input.csrfToken });
    clearPending(operation);
    return result;
  } catch (failure) {
    if (retryKeyAfter(failure)) savePending({ operation, method: input.method, path: input.path, body: input.body, userId: input.userId });
    else clearPending(operation);
    throw failure;
  }
}

/**
 * Reenvía el pendiente tal cual (misma clave, mismo cuerpo) con el csrfToken de la sesión actual. Antes de llamar a
 * fetch vuelve a validar ruta y cuerpo (S-01/S-02) y que sea del usuario de la sesión (S-04); si no, lo descarta.
 */
export async function replayPending<T>(pending: PendingOperation, csrfToken: string, currentUserId: string): Promise<T> {
  if (pending.userId !== currentUserId || !replayable(pending)) { clearPending(pending.operation); throw new ApiError(400); }
  return sendTracked<T>(pending.operation, { method: pending.method, path: pending.path, body: pending.body, csrfToken, userId: currentUserId });
}
