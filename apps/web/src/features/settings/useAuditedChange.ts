import { useEffect, useRef, useState } from 'react';
import { ApiError, errorMessage } from '../../api';
import { sendChange, type AuditedChange } from './discountSettingsApi';

/**
 * Cambio auditado con el mismo patrón que el resto de la web: una clave nueva por intento lógico y, si la respuesta no
 * llega (red o 5xx), el reintento reenvía exactamente el mismo cuerpo con la misma clave.
 * Lo usan "Descuentos y parámetros" (F1.4), los vencimientos por categoría y por producto (F2.1) y la recepción (F2.2,
 * que necesita la respuesta del servidor: `onResult` la recibe solo cuando el cambio se confirmó). `send` permite
 * mandar por otro camino (la recepción usa `sendTracked`, D-96, para que el reintento sobreviva al 401 y a la recarga).
 */
export function useAuditedChange(csrfToken: string, onExpired: (error: unknown) => void, onPendingChange?: (pending: boolean) => void) {
  const [busy, setBusy] = useState(false), [uncertain, setUncertain] = useState(false), [error, setError] = useState('');
  const retry = useRef<AuditedChange | null>(null);
  const pending = busy || uncertain;
  useEffect(() => { onPendingChange?.(pending); return () => onPendingChange?.(false); }, [pending, onPendingChange]);
  async function apply(build: () => AuditedChange, onResult?: (result: unknown) => void, send?: (change: AuditedChange) => Promise<unknown>): Promise<boolean> {
    if (busy) return false;
    setBusy(true); setError('');
    try {
      if (!retry.current) retry.current = build();
      const result = await (send ? send(retry.current) : sendChange(retry.current, csrfToken));
      retry.current = null; setUncertain(false); onResult?.(result); return true;
    } catch (failure) {
      onExpired(failure);
      if (failure instanceof ApiError && (failure.status === 0 || failure.status >= 500)) { setUncertain(true); setError('No recibimos la confirmación. Reintentá el mismo cambio para recuperar su resultado sin duplicarlo.'); }
      else { retry.current = null; setUncertain(false); setError(errorMessage(failure)); }
      return false;
    } finally { setBusy(false); }
  }
  function clear() { if (!pending) { retry.current = null; setError(''); } }
  return { busy, uncertain, pending, error, setError, apply, clear };
}
