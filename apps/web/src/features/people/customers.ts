// F3.1 · Reglas de pantalla de la ficha del cliente, separadas de React para poder probarlas.
// La seguridad la pone el servidor: estas funciones solo deciden qué se muestra y qué se manda.
import { ApiError, errorMessage } from '../../api';
import type { AnonymizeInput, AnonymizeResult, CreatePersonInput, CustomerAccountInput, PersonSummary, UpdatePersonInput } from './peopleApi';

/**
 * Leyenda informativa de la Ley 25.326, art. 6, que se ve en el alta (ajuste de Agus a la decisión 2 de F3.1).
 * Completada el 01/12 con lo que pidió el `revisor` (responsable, destinatarios y consecuencias), con el ok de Agus. Se
 * confirma en la consulta legal (CA-SEG-07). Con el consentimiento de etiquetas (F3.2) hay que sumarlo (CA-SEG-06).
 */
export const CONSENT_LEGEND_TITLE = 'Leyenda informativa (Ley 25.326, art. 6)';
/** Domicilio del responsable (inc. b del art. 6), el del local. Lo pasó Agus el 01/12; la localidad, el 02/12. */
export const CONSENT_LEGEND_ADDRESS = 'Calle Ficticia 123, local 1 y 2, Morteros, Córdoba';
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

// ── Anonimización (F3.1 PR B, `06` 4.8, `08` 2.2, D-32) ─────────────────────────────────────────────────────────────

/** Ya anonimizada: la ficha queda en solo lectura y la lista no ofrece edición, estado, consentimiento ni cuenta corriente. */
export function isAnonymized(person: Pick<PersonSummary, 'anonymized'>): boolean {
  return person.anonymized === true;
}

/**
 * Qué muestra la ficha. La vendedora nunca la ve (`customers.manage` es de A y S; la API igual le da 403). Si también es
 * proveedor se avisa en vez de ofrecer el botón (409 `PERSON_IS_SUPPLIER`). Si tiene usuario no se sabe desde el DTO: lo
 * rechaza el servidor (409 `PERSON_HAS_USER`) y se muestra el error.
 */
export type AnonymizeOffer = 'hidden' | 'available' | 'supplier';
export function anonymizeOffer(person: Pick<PersonSummary, 'isCustomer' | 'isSupplier' | 'anonymized'>, seller: boolean): AnonymizeOffer {
  if (seller || !person.isCustomer || isAnonymized(person)) return 'hidden';
  return person.isSupplier ? 'supplier' : 'available';
}

/** Cuerpo de `POST /people/:id/anonymize`: el motivo recortado (la API pide de 3 a 255). */
export function anonymizeBody(reason: string): AnonymizeInput {
  return { reason: reason.trim() };
}

export const ANONYMIZE_EXPLANATION = 'Se borran el nombre, el DNI, el teléfono, el correo, el domicilio, las notas y los demás datos personales. El cliente queda como "Cliente anonimizado" con un número. Sus ventas y cobros se conservan y siguen sumando en los informes.';
export const ANONYMIZE_IRREVERSIBLE = 'No se puede deshacer: los datos borrados no se pueden recuperar desde el sistema.';
export const ANONYMIZED_VIEW = 'Sus datos personales se borraron. Las ventas y los cobros se conservan con su número. La ficha no se puede editar, reactivar ni cambiar su cuenta corriente o sus mensajes.';
export const ANONYMIZE_SUPPLIER_NOTE = 'Esta persona también es proveedor: no se puede anonimizar. Consultalo con el administrador del sistema.';

/** Aviso al terminar: si ya estaba anonimizada (pedido repetido), se dice sin alarmar. */
export function anonymizeNotice(result: AnonymizeResult | undefined): string {
  return result?.alreadyAnonymized ? 'Este cliente ya estaba anonimizado. No cambió nada.' : 'Cliente anonimizado. Sus ventas y cobros se conservan.';
}

/** Rechazos de la anonimización, en lenguaje del mostrador y con qué hacer. El resto, con el mapa general de errores. */
export function anonymizeErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    switch (error.code) {
      case 'CUSTOMER_HAS_DEBT': return 'Este cliente tiene deuda en cuenta corriente: primero se tiene que cobrar lo que debe, y después se puede anonimizar.';
      case 'CUSTOMER_HAS_CREDIT': return 'Este cliente tiene saldo a favor. Antes de anonimizarlo hay que devolverlo o aplicarlo: avisale al administrador del sistema.';
      case 'PERSON_IS_SUPPLIER': return ANONYMIZE_SUPPLIER_NOTE;
      case 'PERSON_HAS_USER': return 'Esta persona tiene un usuario del sistema: no se puede anonimizar mientras lo tenga. Consultalo con el administrador del sistema.';
      case 'GENERIC_CUSTOMER': return 'Es el cliente genérico "Consumidor final", no una persona: no se anonimiza.';
      case 'PERSON_ANONYMIZED': return 'Este cliente ya está anonimizado. Actualizá la lista.';
    }
    if (error.status === 403) return 'Solo la administración puede anonimizar clientes.';
    if (error.status === 404) return 'Esta persona ya no está o no es cliente. Actualizá la lista.';
  }
  return errorMessage(error);
}
