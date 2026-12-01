import assert from 'node:assert/strict';
import test from 'node:test';
import { anonymizeBody, anonymizeErrorMessage, anonymizeNotice, anonymizeOffer, isAnonymized } from '../src/features/people/customers.ts';
import { anonymizePerson, type PersonSummary } from '../src/features/people/peopleApi.ts';
import { ApiError, errorMessage } from '../src/api.ts';

// F3.1 PR B · Anonimización de clientes (`06` 4.8, `08` 2.2, CP-SEG-12 y 13). La pantalla solo decide qué ofrece y qué
// manda: el permiso (403 a la vendedora) y los rechazos los pone el servidor.

const customer: PersonSummary = {
  id: '7', name: 'Laura Ficticia', document: '20.123.456', email: 'laura@example.com', phone: '351 555 0111', active: true,
  isCustomer: true, isSupplier: false, creditEnabled: false, messagingConsent: false, anonymized: false,
};

test('Solo Administración y Superadmin ven "Anonimizar cliente"; la vendedora nunca', () => {
  assert.equal(anonymizeOffer(customer, false), 'available');
  assert.equal(anonymizeOffer(customer, true), 'hidden');
  assert.equal(anonymizeOffer({ ...customer, isSupplier: true }, true), 'hidden');
});

test('No se ofrece a un proveedor (se avisa), a quien no es cliente ni a quien ya está anonimizado', () => {
  assert.equal(anonymizeOffer({ ...customer, isSupplier: true }, false), 'supplier');
  assert.equal(anonymizeOffer({ ...customer, isCustomer: false, isSupplier: true }, false), 'hidden');
  assert.equal(anonymizeOffer({ ...customer, anonymized: true }, false), 'hidden');
  // Un DTO sin el campo (API anterior) se trata como no anonimizado.
  const { anonymized: _omit, ...legacy } = customer;
  assert.equal(isAnonymized(legacy), false);
  assert.equal(isAnonymized({ anonymized: true }), true);
});

test('El cuerpo lleva solo el motivo, recortado', () => {
  assert.deepEqual(anonymizeBody('  Pedido del titular  '), { reason: 'Pedido del titular' });
  assert.deepEqual(Object.keys(anonymizeBody('abc')), ['reason']);
});

test('Cada rechazo se explica en lenguaje del mostrador y dice qué hacer', () => {
  const debt = anonymizeErrorMessage(new ApiError(409, 'CUSTOMER_HAS_DEBT'));
  assert.match(debt, /deuda en cuenta corriente/);
  assert.match(debt, /primero se tiene que cobrar/);
  assert.match(anonymizeErrorMessage(new ApiError(409, 'CUSTOMER_HAS_CREDIT')), /saldo a favor\. Antes de anonimizarlo hay que devolverlo o aplicarlo: avisale al administrador del sistema\./);
  assert.match(anonymizeErrorMessage(new ApiError(409, 'PERSON_IS_SUPPLIER')), /también es proveedor/);
  assert.match(anonymizeErrorMessage(new ApiError(409, 'PERSON_HAS_USER')), /usuario del sistema/);
  assert.match(anonymizeErrorMessage(new ApiError(409, 'GENERIC_CUSTOMER')), /Consumidor final/);
  for (const code of ['CUSTOMER_HAS_CREDIT', 'PERSON_HAS_USER', 'PERSON_IS_SUPPLIER']) assert.doesNotMatch(anonymizeErrorMessage(new ApiError(409, code)), /Agus/);
  assert.match(anonymizeErrorMessage(new ApiError(409, 'PERSON_ANONYMIZED')), /ya está anonimizado/);
  assert.equal(anonymizeErrorMessage(new ApiError(403)), 'Solo la administración puede anonimizar clientes.');
  assert.match(anonymizeErrorMessage(new ApiError(404)), /no es cliente/);
  // Lo que no es propio de la anonimización sigue con el mapa general.
  assert.equal(anonymizeErrorMessage(new ApiError(429)), errorMessage(new ApiError(429)));
  // Cualquier otra ruta de la ficha que reciba PERSON_ANONYMIZED también lo explica.
  assert.match(errorMessage(new ApiError(409, 'PERSON_ANONYMIZED')), /anonimizado/);
});

test('El aviso distingue el pedido repetido', () => {
  assert.equal(anonymizeNotice({}), 'Cliente anonimizado. Sus ventas y cobros se conservan.');
  assert.equal(anonymizeNotice({ alreadyAnonymized: true }), 'Este cliente ya estaba anonimizado. No cambió nada.');
});

test('Anonimizar usa POST /people/:id/anonymize, con CSRF, el ID escapado y el motivo', async () => {
  const original = globalThis.fetch;
  const calls: { url: string; method?: string; body: unknown }[] = [];
  globalThis.fetch = async (url, options) => {
    assert.equal((options?.headers as Record<string, string>)['x-csrf-token'], 'csrf-memory');
    calls.push({ url: String(url), method: options?.method, body: JSON.parse(String(options?.body)) });
    return new Response(JSON.stringify({ alreadyAnonymized: true }), { status: 200 });
  };
  try {
    assert.deepEqual(await anonymizePerson('7/x', anonymizeBody(' Pedido del titular '), 'csrf-memory'), { alreadyAnonymized: true });
    assert.deepEqual(calls, [{ url: '/api/people/7%2Fx/anonymize', method: 'POST', body: { reason: 'Pedido del titular' } }]);
    assert.throws(() => anonymizePerson('', { reason: 'abc' }, 'csrf-memory'), (error: unknown) => error instanceof ApiError && error.status === 400);
  } finally { globalThis.fetch = original; }
});
