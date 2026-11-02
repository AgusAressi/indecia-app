import { ApiError, request } from '../../api';

export type PersonSummary = {
  id: string;
  name: string;
  document: string | null;
  email: string | null;
  phone: string | null;
  active: boolean;
  isCustomer: boolean;
  isSupplier: boolean;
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
};
export type UpdatePersonInput = { email: string | null } | Pick<CreatePersonInput, 'name' | 'document' | 'phone' | 'email'>;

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
