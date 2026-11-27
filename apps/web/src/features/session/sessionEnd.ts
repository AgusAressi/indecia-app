/**
 * F3.8 (D-24, CP-SEG-05): por qué se cerró la sesión, para el mensaje del ingreso. La API manda el `code` en el 401
 * (`SESSION_IDLE`: 30 min sin uso; `SESSION_EXPIRED`: 12 h desde el ingreso; `SESSION_REVOKED`: la cerró otra
 * acción, por ejemplo el cierre de caja que confirmó otra persona). El cierre de caja no da 401: responde
 * `sessionClosed: true`, y la web lo pasa como `CASH_CLOSE_SESSION` (código solo de la web).
 */
export const CASH_CLOSE_SESSION = 'CASH_CLOSE_SESSION';

export function sessionEndedMessage(code?: string): string {
  switch (code) {
    case 'SESSION_IDLE': return 'Tu sesión se cerró por inactividad (30 minutos sin uso). Volvé a ingresar.';
    case 'SESSION_EXPIRED': return 'Tu sesión venció: dura hasta 12 horas. Volvé a ingresar.';
    case CASH_CLOSE_SESSION: return 'Cerraste la caja: tu sesión se cerró. Volvé a ingresar.';
    case 'SESSION_REVOKED': return 'Tu sesión se cerró (por ejemplo, porque se cerró la caja). Volvé a ingresar.';
    default: return 'Tu sesión terminó. Volvé a ingresar.';
  }
}

/** La respuesta del cierre de caja avisa si cerró la sesión de quien confirmó. */
export function closedSession(response: unknown): boolean {
  return typeof response === 'object' && response !== null && (response as { sessionClosed?: unknown }).sessionClosed === true;
}
