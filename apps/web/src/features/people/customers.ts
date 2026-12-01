// F3.1 · Reglas de pantalla de la ficha del cliente, separadas de React para poder probarlas.
// La seguridad la pone el servidor: estas funciones solo deciden qué se muestra y qué se manda.
import type { CreatePersonInput, CustomerAccountInput, PersonSummary, UpdatePersonInput } from './peopleApi';

/**
 * Leyenda informativa de la Ley 25.326, art. 6, que se ve en el alta (ajuste de Agus a la decisión 2 de F3.1).
 * Completada el 01/12 con lo que pidió el `revisor` (responsable, destinatarios y consecuencias), con el ok de Agus. Se
 * confirma en la consulta legal (CA-SEG-07). Con el consentimiento de etiquetas (F3.2) hay que sumarlo (CA-SEG-06).
 */
export const CONSENT_LEGEND_TITLE = 'Leyenda informativa (Ley 25.326, art. 6)';
/**
 * Domicilio del responsable (inc. b del art. 6). Lo completa Agus antes de instalar (lista de salida de F3.1); vacío, la
 * leyenda lo omite.
 */
export const CONSENT_LEGEND_ADDRESS = '';
export const CONSENT_LEGEND = `Indecia${CONSENT_LEGEND_ADDRESS ? ` (${CONSENT_LEGEND_ADDRESS})` : ''} es responsable de estos datos. Los usa para identificarte en tus compras y, si lo aceptás, para enviarte el ticket y mensajes por correo: para eso, tu correo pasa por el servicio de envío de correo. Dar el DNI y el contacto es optativo: solo el nombre es necesario. Sin correo no podés recibir el ticket por email, y sin DNI puede costar más encontrarte. Podés pedir en cualquier momento ver, corregir o borrar tus datos, o dejar de recibir mensajes. Las copias de respaldo cifradas conservan los datos por un tiempo.`;
export const CONSENT_LABEL = 'Acepta recibir el ticket y mensajes por correo';

export type PersonFormValues = {
  name: string;
  document: string;
  phone: string;
  email: string;
  isCustomer: boolean;
  isSupplier: boolean;
  /** Solo en el alta de un cliente. */
  messagingConsent: boolean;
};
export const emptyPersonForm: PersonFormValues = { name: '', document: '', phone: '', email: '', isCustomer: true, isSupplier: false, messagingConsent: false };

/** Qué campos lleva el formulario de la ficha según el rol y el modo. */
export type PersonFormFields = {
  name: boolean;
  document: boolean;
  phone: boolean;
  email: boolean;
  /** Casillas Cliente y Proveedor. */
  profiles: boolean;
  /** Casilla del consentimiento con la leyenda del art. 6 (solo en el alta). */
  consent: boolean;
  /** Vendedora al editar: no ve los contactos y un campo vacío significa "no cambiar". */
  blankKeepsContact: boolean;
};

/**
 * `08` 4.2 y decisión 2 de F3.1: la vendedora da de alta solo la ficha básica de un cliente (nombre, DNI, teléfono, correo
 * y consentimiento), sin proveedor ni cuenta corriente. Al editar no toca el nombre ni el documento, y escribe el
 * teléfono o el correo nuevos sin ver los actuales.
 */
export function personFormFields({ seller, creating, isCustomer }: { seller: boolean; creating: boolean; isCustomer: boolean }): PersonFormFields {
  if (seller) {
    return creating
      ? { name: true, document: true, phone: true, email: true, profiles: false, consent: true, blankKeepsContact: false }
      : { name: false, document: false, phone: true, email: true, profiles: false, consent: false, blankKeepsContact: true };
  }
  return { name: true, document: true, phone: true, email: true, profiles: creating, consent: creating && isCustomer, blankKeepsContact: false };
}

/**
 * La leyenda se ve siempre en el alta y se destaca (aviso con título) al marcar la casilla. Lo mínimo pedido por Agus es
 * que se vea al marcarla.
 */
export function consentLegendView(checked: boolean): 'plain' | 'highlighted' {
  return checked ? 'highlighted' : 'plain';
}

/** Cuerpo de `POST /people`. La vendedora manda siempre un cliente, sin proveedor; el consentimiento, solo si es cliente. */
export function createPersonBody(values: PersonFormValues, seller: boolean): CreatePersonInput {
  const isCustomer = seller ? true : values.isCustomer, isSupplier = seller ? false : values.isSupplier;
  return {
    name: values.name, document: values.document.trim() || null, phone: values.phone.trim() || null, email: values.email.trim() || null,
    isCustomer, isSupplier, ...(isCustomer ? { messagingConsent: values.messagingConsent } : {}),
  };
}

/**
 * Cuerpo de `PATCH /people/:id`. Administración manda la ficha entera (vacío = quitar el dato, como antes). La vendedora
 * manda solo lo que escribió: vacío = no cambiar, porque no ve el valor actual. `null` si no escribió nada.
 */
export function updatePersonBody(values: PersonFormValues, seller: boolean): UpdatePersonInput | null {
  if (!seller) return { name: values.name, document: values.document.trim() || null, phone: values.phone.trim() || null, email: values.email.trim() || null };
  const phone = values.phone.trim(), email = values.email.trim();
  if (!phone && !email) return null;
  return { ...(phone ? { phone } : {}), ...(email ? { email } : {}) };
}
export const SELLER_NOTHING_TO_SAVE = 'Escribí el teléfono o el correo nuevo. Los campos vacíos no cambian nada.';

/** Valores del formulario al abrir la ficha: la vendedora nunca ve los contactos (llegan en null). */
export function personFormValues(person: PersonSummary): PersonFormValues {
  return { name: person.name, document: person.document ?? '', phone: person.phone ?? '', email: person.email ?? '', isCustomer: person.isCustomer, isSupplier: person.isSupplier, messagingConsent: person.messagingConsent === true };
}

// ── Cuenta corriente (A y S) ──────────────────────────────────────────────────────────────────────────────────────

export type AccountFormValues = { creditEnabled: boolean; creditSuspended: boolean; debtLimit: string; reason: string };
export const INVALID_DEBT_LIMIT_TEXT = 'Ingresá un límite en pesos, mayor o igual a cero y con hasta dos decimales.';

export function accountFormValues(person: PersonSummary): AccountFormValues {
  return { creditEnabled: person.creditEnabled === true, creditSuspended: person.creditSuspended === true, debtLimit: person.debtLimit ? person.debtLimit.replace('.', ',') : '', reason: '' };
}

/**
 * Límite de deuda escrito en pantalla → texto que acepta la API (`^\d{1,16}(\.\d{1,2})?$`), siempre con 2 decimales.
 * Vacío = sin límite (null). Admite coma o punto decimal; sin separador de miles, para no confundir "30.000" con 30.
 */
export function parseDebtLimit(value: string): { ok: true; value: string | null } | { ok: false; error: string } {
  const text = value.trim();
  if (!text) return { ok: true, value: null };
  const match = /^(\d{1,16})(?:[.,](\d{1,2}))?$/.exec(text);
  if (!match) return { ok: false, error: INVALID_DEBT_LIMIT_TEXT };
  const integer = match[1]!.replace(/^0+(?=\d)/, '');
  return { ok: true, value: `${integer}.${(match[2] ?? '').padEnd(2, '0')}` };
}

export function validReason(value: string): boolean {
  const length = value.trim().length;
  return length >= 3 && length <= 255;
}

/**
 * Cuerpo de `PATCH /people/:id/customer-account` con solo lo que cambió (la API da 400 `NOTHING_TO_UPDATE` sin cambios).
 * `changed: false` deja el botón deshabilitado en vez de mandar un pedido vacío.
 */
export function accountChanges(person: PersonSummary, values: AccountFormValues):
  | { ok: true; changed: false }
  | { ok: true; changed: true; body: CustomerAccountInput }
  | { ok: false; error: string } {
  const limit = parseDebtLimit(values.debtLimit);
  if (!limit.ok) return limit;
  const body: Omit<CustomerAccountInput, 'reason'> = {
    ...(values.creditEnabled !== (person.creditEnabled === true) ? { creditEnabled: values.creditEnabled } : {}),
    ...(values.creditSuspended !== (person.creditSuspended === true) ? { creditSuspended: values.creditSuspended } : {}),
    ...(limit.value !== (person.debtLimit ?? null) ? { debtLimit: limit.value } : {}),
  };
  if (!Object.keys(body).length) return { ok: true, changed: false };
  return { ok: true, changed: true, body: { ...body, reason: values.reason.trim() } };
}

/** Errores propios de la cuenta corriente: el mapa general dice "regla" para NOTHING_TO_UPDATE (descuentos). */
export const ACCOUNT_NOTHING_TO_UPDATE = 'No hay cambios para guardar en la cuenta corriente.';

/** Estado de la cuenta para la lista y la ficha. La vendedora no recibe `creditSuspended`: solo ve si tiene cuenta. */
export function creditStatus(person: Pick<PersonSummary, 'isCustomer' | 'creditEnabled' | 'creditSuspended'>): 'none' | 'enabled' | 'suspended' {
  if (!person.isCustomer || !person.creditEnabled) return 'none';
  return person.creditSuspended ? 'suspended' : 'enabled';
}

/** Fecha del consentimiento (instante del servidor) en la zona del local: "05/11/2026". */
export function consentDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('es-AR', { timeZone: 'America/Argentina/Cordoba', day: '2-digit', month: '2-digit', year: 'numeric' }).format(date);
}
