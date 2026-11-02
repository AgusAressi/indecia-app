import assert from 'node:assert/strict';
import test from 'node:test';
import { ApiError } from '../src/api.ts';
import { createPerson, deletePerson, listPeople, setPersonStatus, updatePerson, type PeopleResult } from '../src/features/people/peopleApi.ts';

test('listPeople conserva query y paginación, y solo envía kind cuando se recibe', async () => {
  const original = globalThis.fetch;
  const urls: string[] = [];
  const result: PeopleResult = { people: [], total: 0, page: 2, pageSize: 25 };
  globalThis.fetch = async (url, options) => {
    urls.push(String(url));
    assert.equal(options?.method, 'GET');
    assert.equal(options?.credentials, 'same-origin');
    assert.equal(options?.body, undefined);
    assert.equal((options?.headers as Record<string, string>)['x-csrf-token'], undefined);
    return new Response(JSON.stringify(result), { status: 200 });
  };
  try {
    assert.deepEqual(await listPeople({ q: 'A & B', page: 2, pageSize: 25, kind: 'supplier' }), result);
    await listPeople({ q: '', page: 1, pageSize: 25 });
    assert.deepEqual(urls, ['/api/people?q=A+%26+B&page=2&pageSize=25&kind=supplier', '/api/people?q=&page=1&pageSize=25']);
  } finally { globalThis.fetch = original; }
});

test('las mutaciones mantienen métodos, cuerpos, IDs escapados, cookie y CSRF', async () => {
  const original = globalThis.fetch;
  const calls: { url: string; method: string | undefined; body: unknown }[] = [];
  globalThis.fetch = async (url, options) => {
    assert.equal(options?.credentials, 'same-origin');
    assert.equal((options?.headers as Record<string, string>)['x-csrf-token'], 'csrf-memory');
    assert.equal((options?.headers as Record<string, string>)['content-type'], 'application/json');
    calls.push({ url: String(url), method: options?.method, body: JSON.parse(String(options?.body)) });
    return new Response(null, { status: 204 });
  };
  try {
    const input = { name: 'Nombre sin modificar ', document: null, phone: '', email: null, isCustomer: false, isSupplier: true };
    assert.equal(await createPerson(input, 'csrf-memory'), undefined);
    await updatePerson('persona/ñ ?#', { name: 'Nombre ', document: '123', phone: null, email: 'contacto@example.com' }, 'csrf-memory');
    await updatePerson('0', { email: null }, 'csrf-memory');
    await setPersonStatus('persona/ñ ?#', false, ' Motivo original ', 'csrf-memory');
    await setPersonStatus('0', true, 'Reactivar', 'csrf-memory');
    await deletePerson('persona/ñ ?#', 'Borrar prueba', 'csrf-memory');
    assert.deepEqual(calls, [
      { url: '/api/people', method: 'POST', body: input },
      { url: '/api/people/persona%2F%C3%B1%20%3F%23', method: 'PATCH', body: { name: 'Nombre ', document: '123', phone: null, email: 'contacto@example.com' } },
      { url: '/api/people/0', method: 'PATCH', body: { email: null } },
      { url: '/api/people/persona%2F%C3%B1%20%3F%23/status', method: 'PATCH', body: { reason: ' Motivo original ', active: false } },
      { url: '/api/people/0/status', method: 'PATCH', body: { reason: 'Reactivar', active: true } },
      { url: '/api/people/persona%2F%C3%B1%20%3F%23', method: 'DELETE', body: { reason: 'Borrar prueba' } },
    ]);
  } finally { globalThis.fetch = original; }
});

test('un ID vacío se rechaza antes de tocar la red', () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; return new Response(null, { status: 204 }); };
  const invalid = (error: unknown) => error instanceof ApiError && error.status === 400;
  try {
    assert.throws(() => updatePerson('', { email: null }, 'csrf-memory'), invalid);
    assert.throws(() => setPersonStatus('', false, 'Motivo', 'csrf-memory'), invalid);
    assert.throws(() => deletePerson('', 'Motivo', 'csrf-memory'), invalid);
    assert.equal(calls, 0);
  } finally { globalThis.fetch = original; }
});

test('peopleApi conserva el 401 para que los hooks llamen a onExpired', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response(null, { status: 401 });
  const unauthorized = (error: unknown) => error instanceof ApiError && error.status === 401;
  try {
    await assert.rejects(listPeople({ q: '', page: 1, pageSize: 25 }), unauthorized);
    await assert.rejects(updatePerson('1', { email: null }, 'csrf-memory'), unauthorized);
    await assert.rejects(setPersonStatus('1', true, 'Motivo', 'csrf-memory'), unauthorized);
    await assert.rejects(deletePerson('1', 'Motivo', 'csrf-memory'), unauthorized);
  } finally { globalThis.fetch = original; }
});

test('listPeople propaga la cancelación al fetch del cliente común', async () => {
  const original = globalThis.fetch;
  const controller = new AbortController();
  let signal: AbortSignal | null | undefined;
  globalThis.fetch = async (_url, options) => {
    signal = options?.signal;
    return new Promise<Response>((_resolve, reject) => {
      signal?.addEventListener('abort', () => reject(new Error('Abortado')), { once: true });
    });
  };
  try {
    const pending = listPeople({ q: '', page: 1, pageSize: 25 }, controller.signal);
    controller.abort();
    assert.equal(signal?.aborted, true);
    await assert.rejects(pending, (error: unknown) => error instanceof ApiError && error.status === 0);
  } finally { globalThis.fetch = original; }
});
