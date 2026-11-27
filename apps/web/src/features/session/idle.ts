/**
 * F3.8 (D-24, agregado de Agus del 27/11): temporizador de inactividad de la web.
 *
 * La actividad es la última respuesta correcta de la API, igual que mide el servidor con `lastSeenAt`. El teclado y el
 * mouse no cuentan: si contaran, la pantalla podría seguir mostrando datos con la sesión ya vencida en el servidor.
 * El temporizador es local y nunca llama a la API, así que no mantiene viva la sesión.
 */
/** El límite del servidor: 30 min sin uso (D-24). */
export const SERVER_IDLE_MS = 30 * 60_000;
/** El servidor escribe `lastSeenAt` como máximo una vez por minuto (`SESSION_TOUCH_MS` de la API). */
export const SERVER_TOUCH_MS = 60_000;
/** Cada cuánto la web compara la hora. Corto para que la salida llegue a tiempo; no hace pedidos. */
export const IDLE_CHECK_MS = 15_000;
/**
 * Límite de la web (`revisor`, 27/11): el servidor puede contar desde una respuesta hasta 1 min anterior a la última
 * que vio la web, y la web compara cada 15 s. Para salir antes que el servidor y nunca después, corta a los 28 min 45 s.
 */
export const IDLE_LIMIT_MS = SERVER_IDLE_MS - SERVER_TOUCH_MS - IDLE_CHECK_MS;

let lastActivity: number | null = null;

/**
 * Registra la respuesta de la API. Solo cuentan las correctas (2xx): esas pasaron con seguridad por la sesión.
 * Un 401 es la sesión terminada; un 403 de CSRF, un 429 o un 5xx del proxy pueden no haber tocado `lastSeenAt`, y
 * contarlos podría dejar la pantalla abierta más que el servidor. Ante la duda, la web sale antes, nunca después.
 */
export function recordApiResponse(status: number, now = Date.now()): void {
  if (status >= 200 && status < 300 && Number.isFinite(now)) lastActivity = now;
}

export function lastApiActivity(): number | null {
  return lastActivity;
}

/** Solo para los tests. */
export function resetApiActivity(): void {
  lastActivity = null;
}

/** true a partir de `IDLE_LIMIT_MS` sin actividad (28 min 45 s), antes que el vencimiento del servidor. */
export function idleExpired(lastActivityAt: number | null, now: number): boolean {
  if (lastActivityAt === null || !Number.isFinite(lastActivityAt) || !Number.isFinite(now)) return false;
  return now - lastActivityAt >= IDLE_LIMIT_MS;
}
