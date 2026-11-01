import assert from 'node:assert/strict';
import test from 'node:test';
import { ApiError, errorMessage, request } from '../src/api.ts';

test('mutation uses session cookie and in-memory CSRF without sending credentials in URL', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async (input, options) => {
    assert.equal(input, '/api/auth/password');
    assert.equal(options?.credentials, 'same-origin');
    assert.equal((options?.headers as Record<string, string>)['x-csrf-token'], 'csrf-memory');
    assert.equal(JSON.parse(String(options?.body)).newPassword, 'long-new-password');
    return new Response(JSON.stringify({ done: true }), { status: 200 });
  };
  try { assert.deepEqual(await request('/auth/password', { method: 'POST', csrfToken: 'csrf-memory', body: { newPassword: 'long-new-password' } }), { done: true }); }
  finally { globalThis.fetch = original; }
});

test('login errors never expose backend body and distinguish rate limiting from invalid password', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response('internal secret detail', { status: 401 });
  try { await assert.rejects(request('/auth/login', { method: 'POST', body: {} }), (error: unknown) => error instanceof ApiError && error.status === 401 && !error.message.includes('secret')); }
  finally { globalThis.fetch = original; }
  assert.match(errorMessage(new ApiError(401), true), /usuario o la contraseña/);
  assert.match(errorMessage(new ApiError(429)), /demasiados intentos/);
  assert.match(errorMessage(new ApiError(0)), /conexión/);
});

test('financial errors use approved local codes and never expose arbitrary server messages', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ code: 'OPENING_CASH_MISMATCH', message: 'internal database details' }), { status: 409 });
  try { await assert.rejects(request('/cash/shifts', { method: 'POST', body: {} }), (error: unknown) => error instanceof ApiError && error.code === 'OPENING_CASH_MISMATCH' && /fondo contado/.test(errorMessage(error)) && !errorMessage(error).includes('database')); }
  finally { globalThis.fetch = original; }
});
