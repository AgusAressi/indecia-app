import assert from 'node:assert/strict';
import test from 'node:test';
import {
  accountChanges, accountFormValues, CONSENT_LEGEND, consentDate, consentLegendView, createPersonBody, creditStatus, emptyPersonForm,
  parseDebtLimit, personFormFields, personFormValues, updatePersonBody, validReason,
} from '../src/features/people/customers.ts';
import { setMessagingConsent, updateCustomerAccount, type PersonSummary } from '../src/features/people/peopleApi.ts';
import { ApiError, errorMessage } from '../src/api.ts';

// F3.1 PR A · Ficha del cliente: lo que ve y manda cada rol. La API controla igual (permisos y datos por rol en el servidor).

const adminCustomer: PersonSummary = {
  id: '7', name: 'Laura Ficticia', document: '20.123.456', email: 'laura@example.com', phone: '351 555 0111', active: true,
  isCustomer: true, isSupplier: false, creditEnabled: true, messagingConsent: true, creditSuspended: false, debtLimit: '30000.00',
  messagingConsentAt: '2026-11-05T13:00:00.000Z',
};
const sellerCustomer: PersonSummary = {
  id: '7', name: 'Laura Ficticia', document: null, email: null, phone: null, active: true, isCustomer: true, isSupplier: false,
  creditEnabled: true, messagingConsent: false, documentHint: '•••456', emailHint: 'l•••@example.com', phoneHint: '•••111',
};

test('Vendedora: el alta es solo de un cliente, sin proveedor ni cuenta corriente (`08` 4.2, decisión 2)', () => {
  const fields = personFormFields({ seller: true, creating: true, isCustomer: true });
  assert.equal(fields.profiles, false, 'sin las casillas Cliente y Proveedor');
  assert.deepEqual([fields.name, fields.document, fields.phone, fields.email, fields.consent], [true, true, true, true, true]);
  // Aunque el estado del formulario dijera proveedor, el cuerpo va como cliente y sin proveedor.
  const body = createPersonBody({ ...emptyPersonForm, name: 'Ana', isCustomer: false, isSupplier: true, messagingConsent: true }, true);
  assert.equal(body.isCustomer, true);
  assert.equal(body.isSupplier, false);
  assert.equal(body.messagingConsent, true);
  // El alta no tiene ningún campo de cuenta corriente.
  assert.deepEqual(Object.keys(body).sort(), ['document', 'email', 'isCustomer', 'isSupplier', 'messagingConsent', 'name', 'phone']);
});

test('Vendedora al editar: no ve nombre ni DNI, y los contactos arrancan vacíos; vacío = no cambiar', () => {
  const fields = personFormFields({ seller: true, creating: false, isCustomer: true });
  assert.deepEqual([fields.name, fields.document, fields.profiles, fields.consent], [false, false, false, false]);
  assert.equal(fields.blankKeepsContact, true);
  const values = personFormValues(sellerCustomer);
  assert.equal(values.phone, '');
  assert.equal(values.email, '');
  assert.equal(updatePersonBody(values, true), null, 'sin nada escrito no se manda nada');
  assert.deepEqual(updatePersonBody({ ...values, email: ' nuevo@example.com ' }, true), { email: 'nuevo@example.com' });
  assert.deepEqual(updatePersonBody({ ...values, phone: '351 444', email: '' }, true), { phone: '351 444' });
});

test('Administración: Cliente y Proveedor en el alta, el consentimiento solo si es cliente, y al editar vacío quita el dato', () => {
  assert.equal(personFormFields({ seller: false, creating: true, isCustomer: true }).profiles, true);
  assert.equal(personFormFields({ seller: false, creating: true, isCustomer: true }).consent, true);
  assert.equal(personFormFields({ seller: false, creating: true, isCustomer: false }).consent, false);
  assert.equal(personFormFields({ seller: false, creating: false, isCustomer: true }).consent, false, 'al editar va el interruptor, no la casilla del alta');
  const supplier = createPersonBody({ ...emptyPersonForm, name: 'Distribuidora', isCustomer: false, isSupplier: true, messagingConsent: true }, false);
  assert.equal('messagingConsent' in supplier, false, 'un proveedor no lleva consentimiento (la API daría 400)');
  assert.deepEqual(updatePersonBody({ ...personFormValues(adminCustomer), phone: '  ' }, false), { name: 'Laura Ficticia', document: '20.123.456', phone: null, email: 'laura@example.com' });
});

test('La casilla del consentimiento muestra la leyenda del art. 6, destacada al marcarla', () => {
  assert.ok(CONSENT_LEGEND.startsWith('Indecia (Calle Ficticia 123, local 1 y 2, Morteros, Córdoba) es responsable'), 'domicilio del responsable (inc. b)');
  assert.equal(consentLegendView(false), 'plain');
  assert.equal(consentLegendView(true), 'highlighted');
  for (const piece of ['es responsable de estos datos', 'servicio de envío de correo', 'Sin correo no podés recibir el ticket', 'identificarte en tus compras', 'optativo', 'solo el nombre es necesario', 'ver, corregir o borrar', 'dejar de recibir mensajes', 'copias de respaldo cifradas']) {
    assert.ok(CONSENT_LEGEND.includes(piece), piece);
  }
});

test('Límite de deuda: coma o punto, hasta dos decimales, vacío = sin límite; sin separador de miles', () => {
  assert.deepEqual(parseDebtLimit(''), { ok: true, value: null });
  assert.deepEqual(parseDebtLimit(' 30000 '), { ok: true, value: '30000.00' });
  assert.deepEqual(parseDebtLimit('30000,5'), { ok: true, value: '30000.50' });
  assert.deepEqual(parseDebtLimit('0'), { ok: true, value: '0.00' });
  assert.deepEqual(parseDebtLimit('007.25'), { ok: true, value: '7.25' });
  for (const wrong of ['-1', '30.000', '1,234', 'abc', '1e5', '12345678901234567']) assert.equal(parseDebtLimit(wrong).ok, false, wrong);
  const invalid = parseDebtLimit('30.000');
  assert.equal(!invalid.ok && invalid.error, 'Ingresá un límite en pesos, mayor o igual a cero y con hasta dos decimales.');
});

test('Cuenta corriente: manda solo lo que cambió, con el motivo; sin cambios no hay pedido', () => {
  const values = accountFormValues(adminCustomer);
  assert.deepEqual(values, { creditEnabled: true, creditSuspended: false, debtLimit: '30000,00', reason: '' });
  assert.deepEqual(accountChanges(adminCustomer, values), { ok: true, changed: false });
  assert.deepEqual(accountChanges(adminCustomer, { ...values, debtLimit: '30000' }), { ok: true, changed: false }, 'mismo importe escrito distinto');
  assert.deepEqual(accountChanges(adminCustomer, { ...values, creditSuspended: true, reason: ' Mora ' }), { ok: true, changed: true, body: { creditSuspended: true, reason: 'Mora' } });
  assert.deepEqual(accountChanges(adminCustomer, { ...values, debtLimit: '', reason: 'Sin tope' }), { ok: true, changed: true, body: { debtLimit: null, reason: 'Sin tope' } });
  assert.equal(accountChanges(adminCustomer, { ...values, debtLimit: '-5' }).ok, false);
  assert.equal(validReason('ab'), false);
  assert.equal(validReason(' abc '), true);
});

test('Estado de la cuenta en la lista: la vendedora no recibe la suspensión y ve solo si tiene cuenta', () => {
  assert.equal(creditStatus(adminCustomer), 'enabled');
  assert.equal(creditStatus({ ...adminCustomer, creditSuspended: true }), 'suspended');
  assert.equal(creditStatus({ ...adminCustomer, creditEnabled: false, creditSuspended: true }), 'none');
  assert.equal(creditStatus(sellerCustomer), 'enabled');
  assert.equal(creditStatus({ ...adminCustomer, isCustomer: false }), 'none');
});

test('La fecha del consentimiento se muestra en la zona del local', () => {
  assert.equal(consentDate('2026-11-05T13:00:00.000Z'), '05/11/2026');
  assert.equal(consentDate('2026-11-06T02:30:00.000Z'), '05/11/2026', 'a las 23:30 del 05/11 en Córdoba');
  assert.equal(consentDate(null), null);
  assert.equal(consentDate('no es fecha'), null);
});

test('Cuenta corriente y consentimiento usan sus rutas, con CSRF y el ID escapado', async () => {
  const original = globalThis.fetch;
  const calls: { url: string; method?: string; body: unknown }[] = [];
  globalThis.fetch = async (url, options) => {
    assert.equal((options?.headers as Record<string, string>)['x-csrf-token'], 'csrf-memory');
    calls.push({ url: String(url), method: options?.method, body: JSON.parse(String(options?.body)) });
    return new Response(JSON.stringify({ person: adminCustomer }), { status: 200 });
  };
  try {
    assert.deepEqual(await updateCustomerAccount('7/x', { creditSuspended: true, reason: 'Mora' }, 'csrf-memory'), { person: adminCustomer });
    await setMessagingConsent('7', false, 'csrf-memory');
    assert.deepEqual(calls, [
      { url: '/api/people/7%2Fx/customer-account', method: 'PATCH', body: { creditSuspended: true, reason: 'Mora' } },
      { url: '/api/people/7/consent', method: 'PATCH', body: { granted: false } },
    ]);
    assert.throws(() => setMessagingConsent('', true, 'csrf-memory'), (error: unknown) => error instanceof ApiError && error.status === 400);
  } finally { globalThis.fetch = original; }
});

test('Los errores de F3.1 se muestran con el texto del servidor', () => {
  assert.equal(errorMessage(new ApiError(409, 'DOCUMENT_TAKEN')), 'Ya hay una persona con ese documento.');
  assert.equal(errorMessage(new ApiError(400, 'INVALID_DEBT_LIMIT')), 'Ingresá un límite en pesos, mayor o igual a cero y con hasta dos decimales.');
  assert.equal(errorMessage(new ApiError(409, 'CREDIT_SUSPENDED')), 'La cuenta corriente de este cliente está suspendida: puede comprar al contado y pagar lo que debe, pero no sumar deuda.');
});
