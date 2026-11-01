export type Role = 'SUPERADMIN' | 'ADMIN' | 'SELLER';
export type User = { id: string; login: string; role: Role; mustChangePassword: boolean };
export type Session = { user: User; permissions: string[]; csrfToken: string };
export type ManagedUser = User & { active: boolean };

export class ApiError extends Error {
  constructor(public status: number) { super('Request failed'); }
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
  if (!response.ok) throw new ApiError(response.status);
  if (response.status === 204) return undefined as T;
  try { return await response.json() as T; } catch { throw new ApiError(0); }
}

export function errorMessage(error: unknown, login = false): string {
  const status = error instanceof ApiError ? error.status : 0;
  if (status === 401) return login ? 'El usuario o la contraseña no son correctos.' : 'Tu sesión terminó. Volvé a ingresar.';
  if (status === 403) return 'No tenés permiso para esta acción. Actualizá tu sesión e intentá nuevamente.';
  if (status === 409) return 'No se pudo guardar: revisá que el usuario no exista y que el cambio esté permitido.';
  if (status === 429) return 'Hubo demasiados intentos. Esperá unos minutos antes de volver a probar.';
  if (status === 400) return 'Revisá los datos ingresados y volvé a intentar.';
  return 'No pudimos comunicarnos con Indecia. Revisá tu conexión y volvé a intentar.';
}
