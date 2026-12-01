// F1.6: ticket por email solo a pedido. Reglas de pantalla separadas para poder probarlas (sin React).

/** La casilla se ofrece solo si el envío está activo y el cliente tiene un correo válido (llega enmascarado). */
export function offerTicketEmail(customer: { emailHint?: string | null } | null, ticketEmailEnabled: boolean): boolean {
  return ticketEmailEnabled && !!customer?.emailHint;
}

/**
 * F3.1 (RF-CLI-10, D-18): con el envío activo, el servidor encola el ticket de un cliente con consentimiento de mensajes
 * aunque no se marque la casilla. Si la pantalla sabe que lo dio (`messagingConsent`), la casilla queda marcada y
 * deshabilitada; si no lo sabe (resguardo: `/commerce/customers` siempre lo manda), se avisa en la ayuda. Con el envío apagado
 * no se ofrece nada (`offerTicketEmail`).
 */
export type TicketEmailChoice = { checked: boolean; disabled: boolean; byConsent: boolean; consentNote: string | null };
export const CONSENT_TICKET_TEXT = 'El cliente aceptó recibir mensajes: el ticket se envía por email.';
export const CONSENT_UNKNOWN_TEXT = 'Si el cliente aceptó recibir mensajes, se envía aunque no la marques.';
export function ticketEmailChoice(customer: { emailHint?: string | null; messagingConsent?: boolean } | null, ticketEmailEnabled: boolean, checked: boolean): TicketEmailChoice | null {
  if (!offerTicketEmail(customer, ticketEmailEnabled)) return null;
  if (customer?.messagingConsent === true) return { checked: true, disabled: true, byConsent: true, consentNote: CONSENT_TICKET_TEXT };
  return { checked, disabled: false, byConsent: false, consentNote: customer?.messagingConsent === false ? null : CONSENT_UNKNOWN_TEXT };
}

/**
 * Cuerpo de `POST /sales`. `sendTicketEmail` va solo si se ofreció y está marcada; nunca en la vista previa ni en la
 * cotización (no entra en el quoteHash).
 */
export function saleConfirmBody<T extends object>(input: T, extra: { quoteHash: string; shiftId: string; idempotencyKey: string; offerEmail: boolean; sendTicketEmail: boolean }) {
  return { ...input, quoteHash: extra.quoteHash, shiftId: extra.shiftId, idempotencyKey: extra.idempotencyKey, ...(extra.offerEmail && extra.sendTicketEmail ? { sendTicketEmail: true as const } : {}) };
}

export type TicketEmailStatus = 'NOT_REQUESTED' | 'NO_RECIPIENT' | 'PENDING' | 'SENDING' | 'SENT' | 'FAILED' | 'UNKNOWN' | (string & {});
/**
 * Qué muestra la pantalla del ticket. Con el envío apagado no hay controles (solo se informa; un SENT anterior se
 * sigue mostrando porque es un hecho). `form`: se puede escribir otro correo solo para este ticket.
 */
export type TicketEmailView =
  | { kind: 'disabled'; text: string }
  | { kind: 'sent' }
  | { kind: 'notRequested'; text: string; form: true }
  | { kind: 'noRecipient'; text: string; form: true }
  | { kind: 'unknown' }
  | { kind: 'failed' }
  | { kind: 'pending' };
export const EMAIL_DISABLED_TEXT = 'El envío por email todavía no está activo.';
export const EMAIL_NOT_REQUESTED_TEXT = 'No se pidió el envío del ticket.';
export function ticketEmailView(email: { status: TicketEmailStatus; configured: boolean }): TicketEmailView {
  if (email.status === 'SENT') return { kind: 'sent' };
  if (!email.configured) return { kind: 'disabled', text: EMAIL_DISABLED_TEXT };
  if (email.status === 'NOT_REQUESTED') return { kind: 'notRequested', text: EMAIL_NOT_REQUESTED_TEXT, form: true };
  if (email.status === 'NO_RECIPIENT') return { kind: 'noRecipient', text: 'Ingresá un correo para recibir este ticket. Si no es el del cliente, sale sin sus datos (nombre ni saldo); no cambia su ficha.', form: true };
  if (email.status === 'UNKNOWN') return { kind: 'unknown' };
  if (email.status === 'FAILED') return { kind: 'failed' };
  return { kind: 'pending' };
}

/** Cuerpo de `POST /sales/:id/ticket/email`: sin `recipient` usa el correo del cliente. */
export function ticketEmailBody(status: TicketEmailStatus, recipient: string) {
  const trimmed = recipient.trim();
  return { ...(trimmed ? { recipient: trimmed } : {}), ...(status === 'UNKNOWN' ? { retry: true } : {}) };
}
