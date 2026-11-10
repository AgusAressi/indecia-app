import { useEffect, useRef, useState } from 'react';
import { Info, RotateCcw, TriangleAlert } from 'lucide-react';
import { errorMessage, type Session } from '../../api';
import { Button } from '../../ui';
import { classifyPending, clearPending, readPending, replayPending, retryKeyAfter, type PendingKind, type PendingLookup, type PendingOperation } from '../../pendingOperation';
import './pending.css';

/** Dónde revisar si la confirmación se registró. */
const CHECK_PLACE: Record<PendingKind, string> = { sale: 'Ventas', payment: 'Ventas', cancel: 'Ventas', cash: 'Caja y turnos' };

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
  const place = CHECK_PLACE[operation];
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
    setNotice({ tone: 'warning', text: `Descartaste la confirmación sin respuesta. Revisá en ${place} si se registró antes de cargarla de nuevo.` });
  }
  function acknowledge() { if (busy) return; clearPending(operation); setLookup(null); setNotice(null); }
  return { lookup, busy, notice, place, blocking: lookup?.kind === 'retry' || lookup?.kind === 'check', retry, discard, acknowledge, dismissNotice: () => setNotice(null) };
}

/** Advertencia que no bloquea: el pendiente era de otro usuario y ya se borró (no se puede reintentar). */
export function OtherUserPendingNotice({ place, onClose }: { place: string; onClose: () => void }) {
  return <div className="pending-notice pending-notice-warning" role="status">
    <Info size={18} aria-hidden="true" />
    <div><strong>Confirmación de otro usuario</strong>
      <p>Quedó una confirmación de otro usuario sin respuesta. Revisá en {place} si se registró antes de cargarla de nuevo.</p>
      <div className="pending-notice-actions"><Button onClick={onClose}>Entendido</Button></div>
    </div>
  </div>;
}

/** Aviso con ícono y texto (nunca solo color). Bloquea (`role="alert"`) mientras haya algo para reintentar o revisar. */
export type PendingRecovery = ReturnType<typeof usePendingRecovery<unknown>>;
export function PendingRecoveryNotice({ recovery }: { recovery: PendingRecovery }) {
  const { lookup, busy, notice, place } = recovery;
  return <>
    {lookup?.kind === 'retry' && <div className="pending-notice pending-notice-blocking" role="alert" aria-busy={busy}>
      <TriangleAlert size={18} aria-hidden="true" />
      <div><strong>Quedó una confirmación sin respuesta</strong>
        <p>No sabemos si se registró. Reintentá la misma confirmación: si ya estaba registrada, recuperás su resultado sin duplicarla.</p>
        <div className="pending-notice-actions"><Button variant="primary" disabled={busy} onClick={() => void recovery.retry()}><RotateCcw size={16} aria-hidden="true" />{busy ? 'Reintentando…' : 'Reintentar la misma confirmación'}</Button><Button disabled={busy} onClick={recovery.discard}>Descartar</Button></div>
      </div>
    </div>}
    {lookup?.kind === 'check' && <div className="pending-notice pending-notice-blocking" role="alert">
      <TriangleAlert size={18} aria-hidden="true" />
      <div><strong>Confirmación sin respuesta</strong>
        <p>Quedó una confirmación sin respuesta. Revisá en {place} si se registró antes de cargarla de nuevo.</p>
        <div className="pending-notice-actions"><Button variant="primary" onClick={recovery.acknowledge}>Entendido</Button></div>
      </div>
    </div>}
    {lookup?.kind === 'otherUser' && <OtherUserPendingNotice place={place} onClose={recovery.acknowledge} />}
    {notice && <div className={notice.tone === 'error' ? 'pending-notice pending-notice-blocking' : 'pending-notice pending-notice-warning'} role={notice.tone === 'error' ? 'alert' : 'status'}>
      {notice.tone === 'error' ? <TriangleAlert size={18} aria-hidden="true" /> : <Info size={18} aria-hidden="true" />}
      <div><p>{notice.text}</p>{lookup === null && <div className="pending-notice-actions"><Button onClick={recovery.dismissNotice}>Cerrar aviso</Button></div>}</div>
    </div>}
  </>;
}
