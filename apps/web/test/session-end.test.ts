import assert from 'node:assert/strict';
import test from 'node:test';
import { CASH_CLOSE_SESSION, closedSession, sessionEndedMessage } from '../src/features/session/sessionEnd.ts';

// F3.8 (CP-SEG-05): el ingreso dice por qué se cerró la sesión.
test('El mensaje del ingreso distingue inactividad, 12 horas y cierre de caja', () => {
  assert.equal(sessionEndedMessage('SESSION_IDLE'), 'Tu sesión se cerró por inactividad (30 minutos sin uso). Volvé a ingresar.');
  assert.equal(sessionEndedMessage('SESSION_EXPIRED'), 'Tu sesión venció: dura hasta 12 horas. Volvé a ingresar.');
  assert.equal(sessionEndedMessage(CASH_CLOSE_SESSION), 'Cerraste la caja: tu sesión se cerró. Volvé a ingresar.');
  assert.equal(sessionEndedMessage('SESSION_REVOKED'), 'Tu sesión se cerró (por ejemplo, porque se cerró la caja). Volvé a ingresar.');
  assert.equal(sessionEndedMessage(undefined), 'Tu sesión terminó. Volvé a ingresar.');
  assert.equal(sessionEndedMessage('OTRO'), 'Tu sesión terminó. Volvé a ingresar.');
});

test('Solo un sessionClosed true en la respuesta del cierre cierra la sesión en la web', () => {
  assert.equal(closedSession({ shift: {}, sessionClosed: true }), true);
  assert.equal(closedSession({ shift: {} }), false);
  assert.equal(closedSession({ sessionClosed: 'true' }), false);
  assert.equal(closedSession(null), false);
});
