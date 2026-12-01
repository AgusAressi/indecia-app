import { recordApiResponse } from './features/session/idle';
export type Role = 'SUPERADMIN' | 'ADMIN' | 'SELLER';
export type User = { id: string; login: string; role: Role; mustChangePassword: boolean };
export type Session = { user: User; permissions: string[]; csrfToken: string };
export type ManagedUser = User & { active: boolean };

export class ApiError extends Error {
  constructor(public status: number, public code?: string, public detail?: string, /** F2.6: código del producto del renglón que falló (conteo). */ public product?: string) { super('Request failed'); }
}

/**
 * F1.4/F1.5: para estos códigos el servidor pone en el mensaje un dato que la pantalla necesita (el tope, el cobro a
 * revertir, el mes). Solo se extrae ese dato con un patrón cerrado; el texto del servidor nunca se muestra tal cual.
 */
const DETAIL_PATTERNS: Record<string, RegExp> = {
  MANUAL_DISCOUNT_ABOVE_LIMIT: /tope de descuento manual es (\d{1,3}(?:\.\d{1,6})?) %/,
  PAYMENT_SHARED_WITH_OTHER_SALES: /El cobro (\d{1,20}) /,
  SALE_MONTH_EXPORTED: /Las ventas de (\d{2}\/\d{4}) /,
  // F2.2: solo el número de renglón de la recepción ("Renglón 2 (Yogur …): falta la fecha…"); el nombre no se toma.
  EXPIRY_REQUIRED: /^Renglón (\d{1,3}) \(/,
  EXPIRY_PAST: /^Renglón (\d{1,3}) \(/,
  // F2.6: solo el saldo del lote ("El lote tiene 6. No se puede…").
  WRITE_OFF_EXCEEDS_BALANCE: /^El lote tiene (\d{1,15}(?:\.\d{1,3})?)\. /,
};
/**
 * F2.6: el conteo antepone al error de un renglón "Producto <código>: ". Solo se toma el código, con un patrón cerrado; el
 * resto del mensaje sigue siendo el texto fijo de cada código.
 */
export function errorProduct(message: unknown): string | undefined {
  if (typeof message !== 'string' || message.length > 500) return undefined;
  return /^Producto ([A-Za-z0-9._-]{1,100}): /.exec(message)?.[1];
}
export function errorDetail(code: string | undefined, message: unknown): string | undefined {
  const pattern = code ? DETAIL_PATTERNS[code] : undefined;
  if (!pattern || typeof message !== 'string' || message.length > 500) return undefined;
  return pattern.exec(message)?.[1];
}

export async function request<T>(path: string, options: { method?: string; body?: unknown; csrfToken?: string; signal?: AbortSignal } = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) headers['content-type'] = 'application/json';
  if (options.csrfToken) headers['x-csrf-token'] = options.csrfToken;
  let response: Response;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  const abort = () => controller.abort();
  options.signal?.addEventListener('abort', abort, { once: true });
  if (options.signal?.aborted) controller.abort();
  try {
    response = await fetch(`/api${path}`, { method: options.method ?? 'GET', headers, credentials: 'same-origin', cache: 'no-store', body: options.body === undefined ? undefined : JSON.stringify(options.body), signal: controller.signal });
  } catch { throw new ApiError(0); }
  finally { clearTimeout(timeout); options.signal?.removeEventListener('abort', abort); }
  // F3.8: único punto donde se registra la actividad para el temporizador de inactividad (también para los reintentos
  // de `pendingOperation.ts`, que pasan por acá).
  recordApiResponse(response.status);
  if (!response.ok) {
    let code: string | undefined, detail: string | undefined, product: string | undefined;
    try { const body = await response.json() as { code?: unknown; message?: unknown }; if (typeof body.code === 'string' && /^[A-Z][A-Z0-9_]{1,60}$/.test(body.code)) { code = body.code; detail = errorDetail(code, body.message); product = errorProduct(body.message); } } catch { /* No untrusted response text is exposed. */ }
    throw new ApiError(response.status, code, detail, product);
  }
  if (response.status === 204) return undefined as T;
  try { return await response.json() as T; } catch { throw new ApiError(0); }
}

export function errorMessage(error: unknown, login = false): string {
  const status = error instanceof ApiError ? error.status : 0;
  const messages: Record<string, string> = {
    TICKET_NOT_FOUND: 'Este comprobante no tiene un ticket disponible para tu sesión.',
    TENDERED_INSUFFICIENT: 'Lo que entregó el cliente no alcanza para el total. Corregí "Entregó" o agregá otro medio de pago.',
    EMAIL_RECIPIENT_REQUIRED: 'Ingresá un correo válido para enviar este ticket.',
    EMAIL_UNCERTAIN: 'Revisá si llegó el correo antes de reintentar el envío.',
    TICKET_EMAIL_DISABLED: 'El envío por email todavía no está activo.',
    TICKET_SEQUENCE_EXHAUSTED: 'No se pudo asignar el número de comprobante. Contactá a administración.',
    SALE_ALREADY_CANCELLED: 'La venta ya está anulada. Actualizá el historial.',
    PAYMENT_ALREADY_REVERSED: 'El cobro ya está revertido. Actualizá el historial.',
    PAYMENT_ALREADY_SETTLED: 'El cobro ya tiene acreditaciones; requiere conciliación compensatoria.',
    CLOSED_SHIFT_REQUIRED: 'Seleccioná un turno cerrado para registrar esta corrección.',
    ZERO_CORRECTION: 'El importe de la corrección debe ser distinto de cero.',
    DOCUMENT_REFERENCE_USED: 'Ya existe un documento con esa referencia para el proveedor.',
    DOCUMENT_HAS_RECEIPTS: 'Desvinculá o anulá las recepciones antes de anular este documento.',
    DOCUMENT_HAS_PAYMENTS: 'Revertí los pagos vinculados antes de anular este documento.',
    DOCUMENT_UNAVAILABLE: 'Elegí un documento vigente del mismo proveedor.',
    EXPENSE_REFERENCE_USED: 'Ya existe un gasto con esa referencia.',
    EXPENSE_HAS_PAYMENTS: 'Revertí los pagos vinculados antes de anular este gasto.',
    CATEGORY_NAME_USED: 'Ya existe un rubro con ese nombre en el mismo nivel.',
    CATEGORY_HAS_ACTIVE_CHILDREN: 'Deshabilitá primero los subrubros activos.',
    CATEGORY_UNAVAILABLE: 'Seleccioná un rubro activo y verificá que su rubro principal también esté activo.',
    SUPPLIER_UNAVAILABLE: 'El proveedor debe estar activo para registrar compras, gastos o recepciones nuevos.',
    SUPPLIER_MISMATCH: 'Las obligaciones seleccionadas deben pertenecer al mismo proveedor.',
    PAYABLE_UNAVAILABLE: 'Una obligación fue anulada o cambió. Actualizá los pendientes antes de pagar.',
    OUTGOING_ALREADY_REVERSED: 'Este pago ya está revertido. Actualizá el historial.',
    RECEIPT_REFERENCE_USED: 'Ese remito ya está registrado para el proveedor. Fijate en lo que registraste hoy antes de volver a cargarlo.',
    RECEIPT_CHANGED: 'Cambió el vínculo de la recepción. Actualizá antes de volver a corregirlo.',
    INVALID_DUE_DATE: 'El vencimiento no puede ser anterior a la fecha del documento o gasto.',
    FUTURE_RECEIPT: 'La recepción física no puede tener fecha futura.',
    RECEIPT_DATE_NOT_ALLOWED: 'Solo podés registrar recepciones de hoy o de ayer. Para otra fecha, pedíselo a administración.',
    RECEIPT_DATE_REASON_REQUIRED: 'Ingresá el motivo de la fecha anterior (entre 3 y 255 caracteres).',
    INVALID_COST: 'Ingresá un costo válido con hasta seis decimales.',
    OPENING_REQUIRED: 'Primero registrá el saldo inicial de esa cuenta.',
    SHIFT_ALREADY_OPEN: 'La caja ya tiene un turno abierto. Vendé en ese turno o pedí que lo cierren.',
    OPENING_EXPECTED_CHANGED: 'El efectivo esperado cambió mientras contabas. Volvé a contar.',
    SALES_PERIOD_REQUIRED: 'Elegí el período de consulta (desde y hasta).',
    SALES_PERIOD_TOO_LONG: 'El período de consulta puede ser de hasta un año.',
    INVALID_SALES_PERIOD: 'Revisá el período de consulta.',
    OPENING_COUNT_NOT_DECLARED: 'Primero cargá lo contado y mirá la diferencia; después abrí el turno con ese conteo.',
    SHIFT_CLOSING: 'La caja está cerrando: cobrá con otro medio o esperá a que se confirme o se cancele el cierre.',
    SHIFT_NOT_CLOSING: 'Primero empezá el cierre de la caja y después confirmalo.',
    SHIFT_ALREADY_CLOSING: 'La caja ya está en cierre. Actualizá la pantalla.',
    CLOSING_NOT_OWNED: 'Solo quien empezó el cierre o administración puede cancelarlo o confirmarlo.',
    SHIFT_ACCOUNT_MISMATCH: 'El turno de la caja cambió. Actualizá la pantalla y volvé a intentar.',
    OPEN_SHIFT_REQUIRED: 'No hay un turno abierto en la caja. Abrilo en Caja y turnos antes de registrar esta operación.',
    SHIFT_CLOSED: 'Ese turno ya está cerrado. Abrí un nuevo turno para continuar.',
    INSUFFICIENT_FUNDS: 'El saldo disponible no alcanza para esta operación.',
    QUOTE_CHANGED: 'Cambió el precio o descuento. Volvé a calcular y revisá el total antes de confirmar.',
    OVERPAYMENT: 'El cobro supera el saldo. Ajustá los importes; todavía no se admiten anticipos ni sobrantes.',
    PAYMENT_NOT_ALLOCATED: 'El total de los medios de pago debe coincidir con lo aplicado a las ventas.',
    COLLECTIBLE_UNAVAILABLE: 'Una venta ya fue cobrada o su saldo cambió. Actualizá los pendientes.',
    CREDIT_NOT_ENABLED: 'Ese cliente no tiene cuenta corriente habilitada; completá el pago.',
    CUSTOMER_REQUIRED: 'Seleccioná un cliente habilitado para dejar un saldo pendiente.',
    PRODUCT_UNIT_PENDING: 'El producto tiene pendiente la clasificación unidad/granel.',
    STOCK_NOT_INITIALIZED: 'Falta registrar una base de inventario para ese producto.',
    ZERO_PRICE: 'Revisá el precio del producto antes de venderlo.',
    INVALID_QUANTITY: 'Usá cantidades enteras para unidades y hasta tres decimales para kg.',
    IDEMPOTENCY_CONFLICT: 'Ese intento ya se usó con otros datos. Revisá la operación antes de generar una nueva.',
    REASON_REQUIRED: 'Ingresá un motivo de al menos tres caracteres.',
    INVALID_RETAINED_CASH: 'Revisá el fondo que queda: no puede superar el efectivo contado.',
    TRANSFER_DESTINATION_REQUIRED: 'Elegí la caja mayor para registrar el retiro explícitamente.',
    ACCOUNT_HAS_LIVE_PAYMENTS: 'La cuenta tiene cobros o pagos vigentes. Deshabilitala temporalmente o revertí las operaciones antes de borrarla.',
    ACCOUNT_KIND_HAS_OPERATIONS: 'La cuenta ya tiene operaciones vinculadas y no puede cambiar de tipo. La apertura se conserva.',
    ACCOUNT_HAS_OPEN_SHIFT: 'Cerrá el turno abierto antes de deshabilitar o borrar esta cuenta.',
    ACCOUNT_CODE_USED: 'Ya existe una cuenta con ese código.',
    ACCOUNT_ALREADY_STARTED: 'La cuenta ya tiene saldo inicial o movimientos registrados.',
    FUTURE_CUTOFF: 'La fecha de saldo inicial no puede estar en el futuro.',
    CASH_ACCOUNT_MISMATCH: 'El efectivo debe corresponder a la misma caja de tu turno abierto.',
    PROCESSOR_ACCOUNT_MISMATCH: 'Débito, crédito y QR deben registrarse en pendientes del procesador.',
    TRANSFER_ACCOUNT_MISMATCH: 'Seleccioná una cuenta bancaria para la transferencia.',
    DISCOUNT_REASON_REQUIRED: 'Ingresá el motivo del descuento (entre 3 y 255 caracteres).',
    MANUAL_DISCOUNT_ABOVE_LIMIT: 'Tu descuento manual supera el tope permitido. Para un descuento mayor, pedíselo a administración.',
    SALE_DATE_NOT_ALLOWED: 'Solo podés cargar ventas de hoy o de ayer. Para otra fecha, pedíselo a administración.',
    SALE_DATE_REASON_REQUIRED: 'Ingresá el motivo de la fecha anterior (entre 3 y 255 caracteres).',
    INVALID_SALE_DATE: 'La fecha del comprobante no puede ser futura.',
    SALE_MONTH_EXPORTED: 'Las ventas de ese mes ya se pasaron al contador: elegí otra fecha.',
    PAYMENT_SHARED_WITH_OTHER_SALES: 'Un cobro de esta venta también pagó otras ventas o saldos iniciales. Revertilo desde Cobros y después anulá esta venta.',
    CONSUMER_PAYMENT_NEEDS_CANCEL: 'Este cobro es de un consumidor final o de un cliente sin cuenta corriente: anulá la venta, que revierte el cobro en el mismo paso.',
    PAYMENT_METHOD_DISCOUNT_NEEDS_CANCEL: 'Este cobro pagó una venta con descuento por medio de pago: anulá la venta, que revierte el cobro en el mismo paso.',
    SALE_PAYMENTS_CHANGED: 'Los cobros de la venta cambiaron mientras se anulaba. Revisá la venta y volvé a intentar.',
    INVALID_WEEKDAYS: 'Elegí al menos un día de la semana.',
    INVALID_PERCENT: 'Revisá el porcentaje: entre 0 y 100, con hasta seis decimales (en una regla de descuento, mayor que cero).',
    INVALID_AMOUNT: 'Ingresá un monto mínimo válido, con hasta dos decimales (0 = sin mínimo).',
    INVALID_CHANGE_WARNING: 'Ingresá cuántas veces lo aplicado puede ser el vuelto antes de advertir (mayor que cero).',
    INVALID_PARAMETER: 'Revisá el valor del parámetro.',
    NOTHING_TO_UPDATE: 'No hay cambios para guardar en la regla.',
    RULE_NOT_FOUND: 'La regla ya no existe. Actualizá la pantalla.',
    PARAMETER_NOT_FOUND: 'Ese parámetro no existe. Actualizá la pantalla.',
    INVALID_EXPIRY_TYPE: 'Elegí vencimiento corto, normal o no vence.',
    INVALID_NEAR_DAYS: 'Ingresá una cantidad de días entera, de 1 a 365.',
    EXPIRY_TYPE_REQUIRED: 'El rubro necesita un tipo de vencimiento: elegí corto, normal o no vence.',
    CATEGORY_NOT_FOUND: 'Ese rubro o subrubro ya no existe. Actualizá la pantalla.',
    PRODUCT_NOT_FOUND: 'Ese producto ya no existe. Actualizá la lista.',
    EXPIRY_REQUIRED: 'Falta la fecha de vencimiento de un producto que vence. Completala para confirmar.',
    EXPIRY_PAST: 'Una fecha de vencimiento ya pasó. Revisala: no se puede recibir mercadería vencida.',
    COST_NOT_ALLOWED: 'El costo lo carga la administración. Recargá la pantalla y volvé a confirmar.',
    DOCUMENT_NOT_ALLOWED: 'El vínculo con la factura lo hace la administración. Recargá la pantalla y volvé a confirmar.',
    REFERENCE_CONFLICT: 'Si vino sin remito, dejá vacío el número de remito.',
    INVALID_RECEIPT: 'Ingresá el remito (o marcá "Vino sin remito") y entre uno y cien productos.',
    INVALID_LOT: 'Revisá el código de lote.',
    PRODUCT_UNAVAILABLE: 'Ese producto no está vigente o no lleva stock.',
    SUPPLIER_NOT_FOUND: 'Ese proveedor ya no existe. Actualizá la lista de proveedores.',
    COST_ALREADY_SET: 'Ese renglón ya tiene costo. Actualizá el listado.',
    RECEIPT_UNAVAILABLE: 'La recepción está anulada: ya no se le puede cargar el costo.',
    RECEIPT_LINE_NOT_FOUND: 'Ese renglón ya no está en la recepción. Actualizá el listado.',
    RECEIPT_NOT_FOUND: 'Esa recepción ya no existe. Actualizá el listado.',
    // F2.4 · Tareas.
    INVALID_TITLE: 'Escribí la tarea con 3 a 160 caracteres.',
    INVALID_DATE: 'Revisá la fecha de la tarea.',
    INVALID_ASSIGNEE: 'Elegí una persona activa para asignar la tarea.',
    ASSIGN_NOT_ALLOWED: 'Asignar tareas a otra persona lo hace la administración.',
    TASK_ALREADY_DONE: 'Esa tarea ya la marcó otra persona. Actualizá la lista.',
    TASK_NOT_FOUND: 'Esa tarea ya no está. Actualizá la lista.',
    // F2.6 · Bajas por merma y ajuste por conteo.
    WRITE_OFF_EXCEEDS_BALANCE: 'La cantidad supera el saldo del lote. Actualizá los lotes y revisá la cantidad.',
    LOT_WRITTEN_OFF: 'Ese lote ya está dado de baja. Actualizá la lista.',
    LOT_UNAVAILABLE: 'La recepción de ese lote está anulada: no se puede usar ese lote. Contá el producto entero.',
    LOT_NOT_FOUND: 'Ese lote ya no existe. Actualizá la lista.',
    LOT_NOT_IN_PRODUCT: 'Ese lote no es de ese producto. Actualizá la pantalla.',
    INVALID_REASON: 'Elegí el motivo: vencido o roto.',
    WRITE_OFF_COST_SET: 'Esa baja ya tiene costo. Actualizá el informe.',
    WRITE_OFF_COST_FROM_RECEIPT: 'El costo de esta baja se completa al cargar el costo de su recepción, en Compras y proveedores.',
    WRITE_OFF_ALREADY_CANCELLED: 'Esa baja ya está anulada. Actualizá el informe.',
    WRITE_OFF_NOT_FOUND: 'Esa baja ya no existe. Actualizá el informe.',
    STOCK_NOT_OPENED: 'Todavía no se cargó la apertura de stock (el conteo inicial). El ajuste por conteo se usa después.',
    INVALID_COUNT: 'Lo contado tiene que ser un número de 0 en adelante: unidades enteras o hasta tres decimales en granel.',
    DUPLICATE_PRODUCT: 'Cada producto va una sola vez en el conteo.',
    INVALID_LINES: 'Cargá entre 1 y 100 productos contados.',
    STOCK_INCONSISTENT: 'El stock de un producto no cierra entre lotes y faltantes. Avisale a Agus antes de contarlo.',
    INVALID_MONTH: 'Elegí un mes válido.',
    // F3.1 · Clientes.
    DOCUMENT_TAKEN: 'Ya hay una persona con ese documento.',
    INVALID_DEBT_LIMIT: 'Ingresá un límite en pesos, mayor o igual a cero y con hasta dos decimales.',
    CREDIT_SUSPENDED: 'La cuenta corriente de este cliente está suspendida: puede comprar al contado y pagar lo que debe, pero no sumar deuda.',
    PERSON_ANONYMIZED: 'Este cliente está anonimizado: ya no se puede usar en una venta o un cobro ni cambiar su ficha. Actualizá la pantalla y, si estás vendiendo, elegí otro cliente o vendé sin cliente.',
    SURCHARGE_NOT_CONFIGURED: 'Esta lista tiene un recargo que aún necesita configuración. Revisalo con administración.',
  };
  if (error instanceof ApiError && error.detail) {
    if (error.code === 'MANUAL_DISCOUNT_ABOVE_LIMIT') return `Tu tope de descuento manual es ${error.detail.replace('.', ',')} %. Para un descuento mayor, pedíselo a administración.`;
    if (error.code === 'PAYMENT_SHARED_WITH_OTHER_SALES') return `El cobro ${error.detail} también pagó otras ventas o saldos iniciales. Revertilo desde Cobros y después anulá esta venta.`;
    if (error.code === 'SALE_MONTH_EXPORTED') return `Las ventas de ${error.detail} ya se pasaron al contador: elegí otra fecha.`;
    if (error.code === 'EXPIRY_REQUIRED') return `Renglón ${error.detail}: falta la fecha de vencimiento. Completala para confirmar.`;
    if (error.code === 'WRITE_OFF_EXCEEDS_BALANCE') return `El lote tiene ${error.detail.replace('.', ',')}. No se puede dar de baja más que eso: actualizá los lotes y revisá la cantidad.`;
    if (error.code === 'EXPIRY_PAST') return `Renglón ${error.detail}: la fecha de vencimiento ya pasó. Revisala: no se puede recibir mercadería vencida.`;
  }
  if (error instanceof ApiError && error.code && messages[error.code]) return error.product ? `Producto ${error.product}: ${messages[error.code]!}` : messages[error.code]!;
  if (status === 401) return login ? 'El usuario o la contraseña no son correctos.' : 'Tu sesión terminó. Volvé a ingresar.';
  if (status === 403) return 'No tenés permiso para esta acción. Actualizá tu sesión e intentá nuevamente.';
  if (status === 409) return 'La operación no pudo confirmarse. Actualizá los datos y revisá que el cambio esté permitido.';
  if (status === 429) return 'Hubo demasiados intentos. Esperá unos minutos antes de volver a probar.';
  if (status === 400) return 'Revisá los datos ingresados y volvé a intentar.';
  return 'No pudimos comunicarnos con Indecia. Revisá tu conexión y volvé a intentar.';
}
