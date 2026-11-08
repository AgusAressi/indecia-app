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
  globalThis.fetch = async () => new Response(JSON.stringify({ code: 'SHIFT_CLOSING', message: 'internal database details' }), { status: 409 });
  try { await assert.rejects(request('/cash/shifts', { method: 'POST', body: {} }), (error: unknown) => error instanceof ApiError && error.code === 'SHIFT_CLOSING' && /caja está cerrando/.test(errorMessage(error)) && !errorMessage(error).includes('database')); }
  finally { globalThis.fetch = original; }
});

test('F1.4/F1.5: solo se toma un dato puntual del mensaje (tope, cobro, mes) con un patrón cerrado, nunca el texto del servidor', async () => {
  const original = globalThis.fetch;
  const reply = (code: string, message: string, status = 409) => { globalThis.fetch = async () => new Response(JSON.stringify({ code, message }), { status }); };
  try {
    reply('MANUAL_DISCOUNT_ABOVE_LIMIT', 'Tu tope de descuento manual es 15 %. Para un descuento mayor, pedíselo a administración.', 403);
    await assert.rejects(request('/sales/quote', { method: 'POST', body: {} }), (error: unknown) => error instanceof ApiError && error.detail === '15' && errorMessage(error) === 'Tu tope de descuento manual es 15 %. Para un descuento mayor, pedíselo a administración.');
    reply('PAYMENT_SHARED_WITH_OTHER_SALES', 'El cobro 42 también pagó otras ventas o saldos iniciales. Revertilo desde Cobros y después anulá esta venta.');
    await assert.rejects(request('/sales/1/cancel', { method: 'POST', body: {} }), (error: unknown) => error instanceof ApiError && /^El cobro 42 también pagó otras ventas/.test(errorMessage(error)) && errorMessage(error) === 'El cobro 42 también pagó otras ventas o saldos iniciales. Revertilo desde Cobros y después anulá esta venta.');
    reply('SALE_MONTH_EXPORTED', 'Las ventas de 10/2026 ya se pasaron al contador: elegí otra fecha.');
    await assert.rejects(request('/sales', { method: 'POST', body: {} }), (error: unknown) => error instanceof ApiError && errorMessage(error) === 'Las ventas de 10/2026 ya se pasaron al contador: elegí otra fecha.');
    // Un mensaje que no respeta el patrón no pasa: se usa el texto local, sin el dato.
    reply('PAYMENT_SHARED_WITH_OTHER_SALES', 'El cobro <script>alert(1)</script> también pagó otras ventas.');
    await assert.rejects(request('/sales/1/cancel', { method: 'POST', body: {} }), (error: unknown) => error instanceof ApiError && error.detail === undefined && !errorMessage(error).includes('script') && /^Un cobro de esta venta/.test(errorMessage(error)));
    reply('CONSUMER_PAYMENT_NEEDS_CANCEL', 'internal details 123');
    await assert.rejects(request('/payments/1/reverse', { method: 'POST', body: {} }), (error: unknown) => error instanceof ApiError && error.detail === undefined && /consumidor final o de un cliente sin cuenta corriente: anulá la venta/.test(errorMessage(error)));
    reply('PAYMENT_METHOD_DISCOUNT_NEEDS_CANCEL', 'internal details 456');
    await assert.rejects(request('/payments/1/reverse', { method: 'POST', body: {} }), (error: unknown) => error instanceof ApiError && error.detail === undefined && /descuento por medio de pago: anulá la venta/.test(errorMessage(error)));
  } finally { globalThis.fetch = original; }
});
