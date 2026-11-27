import test, { afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { ApiError, request } from '../src/api.ts';
import { IDLE_CHECK_MS, IDLE_LIMIT_MS, idleExpired, lastApiActivity, recordApiResponse, resetApiActivity, SERVER_IDLE_MS, SERVER_TOUCH_MS } from '../src/features/session/idle.ts';
import { sendTracked } from '../src/pendingOperation.ts';

// F3.8 (D-24, agregado de Agus del 27/11): la web vuelve sola al ingreso antes de los 30 min del servidor (28 min 45 s sin respuestas de la API).
const globals = globalThis as unknown as { fetch: typeof fetch; sessionStorage?: Storage };
const originalFetch = globals.fetch;
beforeEach(() => resetApiActivity());
afterEach(() => { globals.fetch = originalFetch; delete globals.sessionStorage; resetApiActivity(); });

function answer(status: number, body: unknown = {}) {
  globals.fetch = (async () => new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })) as typeof fetch;
}

test('idleExpired: la web sale a los 28 min 45 s, antes que el servidor (30 min contra un lastSeenAt de hasta 1 min antes)', () => {
  const start = Date.UTC(2026, 10, 27, 13, 0, 0);
  assert.equal(IDLE_LIMIT_MS, 28 * 60_000 + 45_000);
  // Peor caso: el servidor contó desde 1 min antes de la última respuesta que vio la web, y la web compara cada 15 s.
  // Aun así la web sale antes de que venza el servidor.
  assert.ok(IDLE_LIMIT_MS + IDLE_CHECK_MS <= SERVER_IDLE_MS - SERVER_TOUCH_MS);
  assert.equal(idleExpired(start, start), false);
  assert.equal(idleExpired(start, start + 28 * 60_000), false);
  assert.equal(idleExpired(start, start + IDLE_LIMIT_MS - 1), false);
  assert.equal(idleExpired(start, start + IDLE_LIMIT_MS), true);
  assert.equal(idleExpired(start, start + 31 * 60_000), true);
  // La PC suspendida toda la noche: al volver, vencida.
  assert.equal(idleExpired(start, start + 12 * 60 * 60_000), true);
});

test('idleExpired: sin actividad registrada o con horas inválidas no decide nada', () => {
  assert.equal(idleExpired(null, Date.now()), false);
  assert.equal(idleExpired(Number.NaN, Date.now()), false);
  assert.equal(idleExpired(Date.now(), Number.NaN), false);
});

test('recordApiResponse: solo las respuestas correctas cuentan como actividad', () => {
  recordApiResponse(200, 1000); assert.equal(lastApiActivity(), 1000);
  recordApiResponse(204, 2000); assert.equal(lastApiActivity(), 2000);
  for (const status of [401, 403, 409, 429, 500, 502]) recordApiResponse(status, 9000);
  assert.equal(lastApiActivity(), 2000);
});

test('request registra la actividad con una respuesta correcta, aunque sea 204', async () => {
  answer(200, { ok: true });
  const before = Date.now();
  await request('/auth/me');
  const first = lastApiActivity();
  assert.ok(first !== null && first >= before);
  answer(204);
  await request('/auth/logout', { method: 'POST', csrfToken: 'csrf' });
  assert.ok((lastApiActivity() ?? 0) >= first!);
});

test('request no cuenta el 401 (sesión terminada), los errores ni la red caída', async () => {
  answer(401, { code: 'SESSION_IDLE' });
  await assert.rejects(request('/auth/me'), (error: unknown) => error instanceof ApiError && error.status === 401 && error.code === 'SESSION_IDLE');
  assert.equal(lastApiActivity(), null);
  answer(500);
  await assert.rejects(request('/sales'));
  assert.equal(lastApiActivity(), null);
  globals.fetch = (async () => { throw new TypeError('network'); }) as typeof fetch;
  await assert.rejects(request('/sales'), (error: unknown) => error instanceof ApiError && error.status === 0);
  assert.equal(lastApiActivity(), null);
});

test('Los reintentos de pendingOperation pasan por el mismo registro, y el 401 conserva el pendiente', async () => {
  const data = new Map<string, string>();
  globals.sessionStorage = { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value); }, removeItem: (key: string) => { data.delete(key); }, key: (index: number) => [...data.keys()][index] ?? null, get length() { return data.size; }, clear: () => data.clear() } as Storage;
  const input = { method: 'POST' as const, path: '/sales', body: { idempotencyKey: '0f8f3b8e-1c2d-4e5f-8a9b-0c1d2e3f4a5b' }, csrfToken: 'csrf', userId: '5' };
  answer(401, { code: 'SESSION_IDLE' });
  await assert.rejects(sendTracked('sale', input));
  assert.equal(lastApiActivity(), null);
  assert.equal(data.size, 1, 'el 401 (también el de la inactividad) no borra el reintento');
  answer(201, { id: '1' });
  await sendTracked('sale', input);
  assert.notEqual(lastApiActivity(), null);
});
