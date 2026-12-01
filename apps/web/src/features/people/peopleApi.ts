import { ApiError, request } from '../../api';

/**
 * F3.1 (D-19 (dudas), RN-COM-04): lo que llega depende del rol, y lo decide el servidor.
 * - Vendedora: `document`, `email` y `phone` en null, con las pistas enmascaradas (`documentHint`, `emailHint`,
 *   `phoneHint`); nunca la suspensión, el límite ni la fecha del consentimiento.
 * - Administración y Superadmin: todos los datos, más `creditSuspended`, `debtLimit` y `messagingConsentAt`.
 */
export type PersonSummary = {
  id: string;
  name: string;
  document: string | null;
  email: string | null;
  phone: string | null;
  active: boolean;
  isCustomer: boolean;
  isSupplier: boolean;
  creditEnabled?: boolean;
  messagingConsent?: boolean;
  documentHint?: string | null;
  emailHint?: string | null;
  phoneHint?: string | null;
  creditSuspended?: boolean;
  /** Texto con 2 decimales, o null sin límite. */
  debtLimit?: string | null;
  /** ISO, fecha del servidor. */
  messagingConsentAt?: string | null;
  /** F3.1 PR B (`06` 4.8): ya anonimizada. Irreversible: la ficha queda en solo lectura. */
  anonymized?: boolean;
};
export type PeopleResult = { people: PersonSummary[]; total: number; page: number; pageSize: number };
export type PeopleQuery = { q: string; page: number; pageSize: number; kind?: 'customer' | 'supplier' };
export type CreatePersonInput = {
  name: string;
  document: string | null;
  phone: string | null;
  email: string | null;
  isCustomer: boolean;
  isSupplier: boolean;
  /** F3.1: solo si es cliente. */
  messagingConsent?: boolean;
};
export type UpdatePersonInput = Partial<Pick<CreatePersonInput, 'name' | 'document' | 'phone' | 'email'>>;
/** F3.1 (RF-CLI-08/09/11): solo los campos que cambian; `debtLimit` como texto decimal o null. */
export type CustomerAccountInput = { creditEnabled?: boolean; creditSuspended?: boolean; debtLimit?: string | null; reason: string };
/** F3.1 PR B (`06` 4.8): motivo de 3 a 255 caracteres. */
export type AnonymizeInput = { reason: string };
/** 200; `alreadyAnonymized: true` si ya lo estaba (sin cambios ni auditoría nueva). */
export type AnonymizeResult = { alreadyAnonymized?: boolean };

/** El contenedor omite kind para SELLER antes de construir esta consulta. */
export function listPeople(query: PeopleQuery, signal?: AbortSignal): Promise<PeopleResult> {
  const params = new URLSearchParams({ q: query.q, page: String(query.page), pageSize: String(query.pageSize) });
  if (query.kind !== undefined) params.set('kind', query.kind);
  return request<PeopleResult>(`/people?${params}`, { signal });
}

export function createPerson(input: CreatePersonInput, csrfToken: string): Promise<void> {
  return request<void>('/people', { method: 'POST', csrfToken, body: input });
}

export function updatePerson(id: string, input: UpdatePersonInput, csrfToken: string): Promise<void> {
  if (!id) throw new ApiError(400);
  return request<void>(`/people/${encodeURIComponent(id)}`, { method: 'PATCH', csrfToken, body: input });
}

export function setPersonStatus(id: string, active: boolean, reason: string, csrfToken: string): Promise<void> {
  if (!id) throw new ApiError(400);
  return request<void>(`/people/${encodeURIComponent(id)}/status`, { method: 'PATCH', csrfToken, body: { reason, active } });
}

export function deletePerson(id: string, reason: string, csrfToken: string): Promise<void> {
  if (!id) throw new ApiError(400);
  return request<void>(`/people/${encodeURIComponent(id)}`, { method: 'DELETE', csrfToken, body: { reason } });
}

/** F3.1: cuenta corriente (A y S, `customers.manage`). */
export function updateCustomerAccount(id: string, input: CustomerAccountInput, csrfToken: string): Promise<{ person: PersonSummary }> {
  if (!id) throw new ApiError(400);
  return request<{ person: PersonSummary }>(`/people/${encodeURIComponent(id)}/customer-account`, { method: 'PATCH', csrfToken, body: input });
}

/** F3.1 (RF-CLI-10): consentimiento de mensajes (A, S y V). La fecha la pone el servidor. */
export function setMessagingConsent(id: string, granted: boolean, csrfToken: string): Promise<{ person: PersonSummary }> {
  if (!id) throw new ApiError(400);
  return request<{ person: PersonSummary }>(`/people/${encodeURIComponent(id)}/consent`, { method: 'PATCH', csrfToken, body: { granted } });
}

/** F3.1 PR B (`06` 4.8): anonimizar un cliente (A y S, `customers.manage`). Irreversible; los rechazos los decide el servidor. */
export function anonymizePerson(id: string, input: AnonymizeInput, csrfToken: string): Promise<AnonymizeResult> {
  if (!id) throw new ApiError(400);
  return request<AnonymizeResult>(`/people/${encodeURIComponent(id)}/anonymize`, { method: 'POST', csrfToken, body: input });
}
