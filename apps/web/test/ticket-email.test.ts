import test from 'node:test';
import assert from 'node:assert/strict';
import { EMAIL_DISABLED_TEXT, EMAIL_NOT_REQUESTED_TEXT, offerTicketEmail, saleConfirmBody, ticketEmailBody, ticketEmailView } from '../src/features/sales/ticketEmail.ts';

test('F1.6: la casilla aparece solo con correo enmascarado del cliente y envío activo', () => {
  assert.equal(offerTicketEmail({ emailHint: 'a•••@gmail.com' }, true), true);
  assert.equal(offerTicketEmail({ emailHint: 'a•••@gmail.com' }, false), false, 'envío apagado (D-29)');
  assert.equal(offerTicketEmail({ emailHint: null }, true), false, 'cliente sin correo válido');
  assert.equal(offerTicketEmail({ emailHint: '' }, true), false);
  assert.equal(offerTicketEmail({}, true), false, 'respuesta sin el campo');
  assert.equal(offerTicketEmail(null, true), false, 'consumidor final');
});

test('F1.6: el cuerpo de la venta lleva sendTicketEmail solo si se ofreció y está marcada', () => {
  const input = { businessDate: '2026-11-10', customerId: '12', lines: [{ skuId: '1', quantity: '1' }], payments: [] };
  const base = { quoteHash: 'abc123', shiftId: '41', idempotencyKey: 'k-1' };
  assert.deepEqual(saleConfirmBody(input, { ...base, offerEmail: true, sendTicketEmail: true }), { ...input, ...base, sendTicketEmail: true });
  for (const [offerEmail, sendTicketEmail] of [[true, false], [false, true], [false, false]] as const) {
    const body = saleConfirmBody(input, { ...base, offerEmail, sendTicketEmail });
    assert.equal('sendTicketEmail' in body, false, JSON.stringify({ offerEmail, sendTicketEmail }));
    assert.deepEqual(body, { ...input, ...base });
  }
});

test('F1.6: con el envío apagado solo se informa, sin controles (salvo un envío ya hecho)', () => {
  for (const status of ['NOT_REQUESTED', 'NO_RECIPIENT', 'PENDING', 'FAILED', 'UNKNOWN']) {
    assert.deepEqual(ticketEmailView({ status, configured: false }), { kind: 'disabled', text: EMAIL_DISABLED_TEXT }, status);
  }
  assert.equal(EMAIL_DISABLED_TEXT, 'El envío por email todavía no está activo.');
  assert.deepEqual(ticketEmailView({ status: 'SENT', configured: false }), { kind: 'sent' });
});

test('F1.6: activo y sin pedido: avisa y ofrece enviar o escribir otro correo', () => {
  assert.deepEqual(ticketEmailView({ status: 'NOT_REQUESTED', configured: true }), { kind: 'notRequested', text: EMAIL_NOT_REQUESTED_TEXT, form: true });
  assert.equal(EMAIL_NOT_REQUESTED_TEXT, 'No se pidió el envío del ticket.');
  assert.equal(ticketEmailView({ status: 'NO_RECIPIENT', configured: true }).kind, 'noRecipient');
  assert.equal(ticketEmailView({ status: 'PENDING', configured: true }).kind, 'pending');
  assert.equal(ticketEmailView({ status: 'SENDING', configured: true }).kind, 'pending');
  assert.equal(ticketEmailView({ status: 'FAILED', configured: true }).kind, 'failed');
  assert.equal(ticketEmailView({ status: 'UNKNOWN', configured: true }).kind, 'unknown');
});

test('F1.6: pedir el envío sin recipient usa el correo del cliente; con otro correo lo manda solo para este ticket', () => {
  assert.deepEqual(ticketEmailBody('NOT_REQUESTED', ''), {});
  assert.deepEqual(ticketEmailBody('NOT_REQUESTED', '  otro@correo.com '), { recipient: 'otro@correo.com' });
  assert.deepEqual(ticketEmailBody('UNKNOWN', ''), { retry: true });
});
