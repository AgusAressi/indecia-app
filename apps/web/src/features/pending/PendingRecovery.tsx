import { useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { errorMessage, type Session } from '../../api';
import { Alert, Button } from '../../ui';
import { classifyPending, clearPending, pendingSummary, readPending, replayPending, retryKeyAfter, type PendingKind, type PendingLookup, type PendingOperation } from '../../pendingOperation';

/** Dónde se ve si la confirmación se registró: el cobro se lista en Cobros; la venta y la anulación, en Ventas; la recepción, en lo registrado hoy. */
const CHECK_PLACE: Record<PendingKind, string> = { sale: 'Ventas', payment: 'Cobros', cancel: 'Ventas', cash: 'Caja y turnos', receipt: '"Lo que registraste hoy"' };
const CHECK_TEXT: Record<PendingKind, string> = {
  sale: 'Revisá en Ventas si se registró antes de cargarla de nuevo.',
  payment: 'Revisá en Cobros si se registró antes de cargarlo de nuevo.',
  cancel: 'Revisá en Ventas si se registró antes de cargarla de nuevo.',
  cash: 'Revisá en Caja y turnos si se registró antes de cargarla de nuevo.',
  // "Lo que registraste hoy" muestra solo el día de hoy: si el pendiente es de ayer, lo revisa administración en Compras.
  receipt: 'Revisá en "Lo que registraste hoy", más abajo, si se registró antes de cargarla de nuevo. Si era de ayer, pedile a administración que la busque en Compras.',
};

type Notice = { tone: 'warning' | 'error'; text: string } | null;

/**
 * Al montar la pantalla, recupera la confirmación que quedó sin respuesta (por ejemplo, después de volver a ingresar).
 * `blocking` es true mientras haya algo para reintentar o revisar: la pantalla no deja armar otra operación.
 */
export function usePendingRecovery<T>(operation: PendingKind, session: Session, onExpired: (error: unknown) => void, onDone: (result: T, pending: PendingOperation) => void) {
  // Se lee una sola vez al montar y sin efectos (StrictMode puede llamar dos veces al inicializador).
  const [lookup, setLookup] = useState<PendingLookup | null>(() => classifyPending(readPending(operation), session.user.id));
  const [busy, setBusy] = useState(false), [notice, setNotice] = useState<Notice>(null);
  const done = useRef(onDone); done.current = onDone;
  useEffect(() => { if (lookup?.kind === 'otherUser') clearPending(operation); }, [lookup, operation]);
  async function retry() {
    if (busy || lookup?.kind !== 'retry') return;
    setBusy(true); setNotice(null);
    try {
      const result = await replayPending<T>(lookup.pending, session.csrfToken, session.user.id);
      setLookup(null); done.current(result, lookup.pending);
    } catch (failure) {
      onExpired(failure);
      if (retryKeyAfter(failure)) setNotice({ tone: 'error', text: 'Seguimos sin recibir la confirmación. Reintentá la misma confirmación en unos minutos; no la cargues de nuevo.' });
      else { setLookup(null); setNotice({ tone: 'error', text: errorMessage(failure) }); }
    } finally { setBusy(false); }
  }
  function discard() {
    if (busy) return;
    clearPending(operation); setLookup(null);
    setNotice({ tone: 'warning', text: `Descartaste la confirmación sin respuesta. ${CHECK_TEXT[operation]}` });
  }
  function acknowledge() { if (busy) return; clearPending(operation); setLookup(null); setNotice(null); }
  return { operation, lookup, busy, notice, place: CHECK_PLACE[operation], blocking: lookup?.kind === 'retry' || lookup?.kind === 'check', retry, discard, acknowledge, dismissNotice: () => setNotice(null) };
}

/** Advertencia que no bloquea: el pendiente era de otro usuario y ya se borró (no se puede reintentar). */
export function OtherUserPendingNotice({ place, onClose }: { place: string; onClose: () => void }) {
  return <Alert tone="warning" blocking={false} title="Confirmación de otro usuario" actions={<Button onClick={onClose}>Entendido</Button>}>
    <p>Quedó una confirmación de otro usuario sin respuesta. Revisá en {place} si se registró antes de cargarla de nuevo.</p>
  </Alert>;
}

/** Aviso con ícono y texto (nunca solo color). Bloquea (`role="alert"`) mientras haya algo para reintentar o revisar. */
export type PendingRecovery = ReturnType<typeof usePendingRecovery<unknown>>;
export function PendingRecoveryNotice({ recovery }: { recovery: PendingRecovery }) {
  const { lookup, busy, notice, place, operation } = recovery;
  return <>
    {lookup?.kind === 'retry' && <Alert tone="danger" blocking aria-busy={busy} title="Quedó una confirmación sin respuesta" actions={<><Button variant="primary" disabled={busy} onClick={() => void recovery.retry()}><RotateCcw size={16} aria-hidden="true" />{busy ? 'Reintentando…' : 'Reintentar la misma confirmación'}</Button><Button disabled={busy} onClick={recovery.discard}>Descartar</Button></>}>
      {/* S-06: qué se va a reintentar, tomado de lo guardado en esta pestaña. */}
      <p><strong>{pendingSummary(lookup.pending)}</strong></p>
      <p>No sabemos si se registró. Reintentá la misma confirmación: si ya estaba registrada, recuperás su resultado sin duplicarla.</p>
    </Alert>}
    {lookup?.kind === 'check' && <Alert tone="danger" blocking title="Confirmación sin respuesta" actions={<Button variant="primary" onClick={recovery.acknowledge}>Entendido</Button>}>
      {/* Decisión de Agus: operación, importe (si se puede leer) y hora, para encontrarla en Ventas, Cobros o Caja. */}
      <p><strong>{pendingSummary(lookup.pending)}</strong></p>
      <p>Quedó una confirmación sin respuesta. {CHECK_TEXT[operation]}</p>
    </Alert>}
    {lookup?.kind === 'otherUser' && <OtherUserPendingNotice place={place} onClose={recovery.acknowledge} />}
    {notice && <Alert tone={notice.tone === 'error' ? 'danger' : 'warning'} blocking={notice.tone === 'error'} actions={lookup === null ? <Button onClick={recovery.dismissNotice}>Cerrar aviso</Button> : undefined}>
      <p>{notice.text}</p>
    </Alert>}
  </>;
}
