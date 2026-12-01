import assert from 'node:assert/strict';
import test from 'node:test';
import { CREDIT_LIMIT_EXCEEDED_TEXT, creditLabel, creditLimitNotice, creditSuspended, creditUsable } from '../src/features/sales/customerCredit.ts';
import { onAccountMode, paymentComponents, type PaymentRow } from '../src/features/sales/paymentRows.ts';
import { CONSENT_TICKET_TEXT, CONSENT_UNKNOWN_TEXT, saleConfirmBody, ticketEmailChoice } from '../src/features/sales/ticketEmail.ts';

// F3.1 PR A · Vender: cuenta suspendida (RF-CLI-11), aviso del límite (RF-CLI-09, CA-CLI-09) y ticket con consentimiento (RF-CLI-10).

test('RF-CLI-11: con la cuenta suspendida no se ofrece dejar a cuenta corriente', () => {
  assert.equal(creditUsable({ creditEnabled: true }), true);
  assert.equal(creditUsable({ creditEnabled: true, creditSuspended: false }), true);
  assert.equal(creditUsable({ creditEnabled: true, creditSuspended: true }), false);
  assert.equal(creditUsable({ creditEnabled: false, creditSuspended: true }), false);
  assert.equal(creditUsable(null), false);
  assert.equal(creditSuspended({ creditEnabled: true, creditSuspended: true }), true);
  assert.equal(creditSuspended({ creditEnabled: false, creditSuspended: true }), false, 'sin cuenta habilitada no hay nada suspendido que avisar');
  assert.equal(creditLabel({ creditEnabled: true, creditSuspended: true }), 'Cuenta corriente suspendida');
  assert.equal(creditLabel({ creditEnabled: false }), 'Contado');
  // Un efectivo marcado "a cuenta" con la cuenta suspendida se manda como pago completo (aplica lo que falta).
  const row: PaymentRow = { key: 'a', method: 'CASH', accountId: '1', amount: '0', tendered: '', reference: '', installments: '', onAccount: true };
  const usable = creditUsable({ creditEnabled: true, creditSuspended: true });
  assert.equal(onAccountMode([row], usable), false);
  assert.deepEqual(paymentComponents([row], usable), [{ method: 'CASH', accountId: '1' }]);
  assert.deepEqual(paymentComponents([row], creditUsable({ creditEnabled: true })), [], 'habilitada y sin suspender: va entera a cuenta');
});

test('CA-CLI-09: límite $30.000, deuda $25.000, venta $10.000 a cuenta: aviso con importes para A y S, sin bloquear', () => {
  const notice = creditLimitNotice({ creditLimitExceeded: true, creditLimit: { limit: '30000.00', currentDebt: '25000.00', after: '35000.00' } });
  assert.deepEqual(notice, { text: 'Este cliente supera su límite de cuenta corriente', amounts: { limit: '30000.00', currentDebt: '25000.00', after: '35000.00' } });
});

test('RF-CLI-07: la vendedora ve solo el aviso, sin importes (la API no le manda creditLimit)', () => {
  assert.deepEqual(creditLimitNotice({ creditLimitExceeded: true }), { text: CREDIT_LIMIT_EXCEEDED_TEXT, amounts: null });
  assert.deepEqual(creditLimitNotice({ creditLimitExceeded: true, creditLimit: null }), { text: CREDIT_LIMIT_EXCEEDED_TEXT, amounts: null });
});

test('Sin superar el límite no hay aviso, aunque A y S reciban los importes', () => {
  assert.equal(creditLimitNotice({ creditLimitExceeded: false, creditLimit: { limit: '30000.00', currentDebt: '10000.00', after: '20000.00' } }), null);
  assert.equal(creditLimitNotice({}), null);
  assert.equal(creditLimitNotice(null), null);
});

test('Importes con formato inesperado: se muestra el aviso sin importes', () => {
  assert.deepEqual(creditLimitNotice({ creditLimitExceeded: true, creditLimit: { limit: '30000.00', currentDebt: '<b>', after: '1' } }), { text: CREDIT_LIMIT_EXCEEDED_TEXT, amounts: null });
});

test('Ticket por email: con consentimiento conocido la casilla queda marcada y deshabilitada; con el envío apagado no se ofrece', () => {
  const customer = { emailHint: 'l•••@example.com' };
  assert.equal(ticketEmailChoice({ ...customer, messagingConsent: true }, false, false), null);
  assert.deepEqual(ticketEmailChoice({ ...customer, messagingConsent: true }, true, false), { checked: true, disabled: true, byConsent: true, consentNote: CONSENT_TICKET_TEXT });
  assert.deepEqual(ticketEmailChoice({ ...customer, messagingConsent: false }, true, true), { checked: true, disabled: false, byConsent: false, consentNote: null });
  assert.deepEqual(ticketEmailChoice(customer, true, false), { checked: false, disabled: false, byConsent: false, consentNote: CONSENT_UNKNOWN_TEXT });
  assert.equal(ticketEmailChoice({ emailHint: null, messagingConsent: true }, true, false), null, 'sin correo válido no hay a quién mandarlo');
  // Con consentimiento la casilla no agrega nada al cuerpo: el servidor encola solo (D-18).
  const body = saleConfirmBody({ lines: [] }, { quoteHash: 'h', shiftId: '1', idempotencyKey: 'k', offerEmail: true, sendTicketEmail: false });
  assert.equal('sendTicketEmail' in body, false);
});
