import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, errorMessage } from '../../api';
import { clearPending, retryKeyAfter, savePending } from '../../pendingOperation';
import { cancelSale, listSales, type CancelSaleResult, type SaleRow, type SalesQuery, type SalesResult } from './salesApi';

export function useSales(query: SalesQuery, onExpired: (error: unknown) => void, refreshKey = 0) {
  const [data, setData] = useState<SalesResult | null>(null);
  const [loading, setLoading] = useState(true), [error, setError] = useState(''), [refresh, setRefresh] = useState(0);
  const expired = useRef(onExpired); expired.current = onExpired;
  const { source, from, to, state, customer, seller, number, page, pageSize } = query;
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError(''); setData(null);
    void listSales({ source, from, to, state, customer, seller, number, page, pageSize }, controller.signal).then(result => {
      if (!controller.signal.aborted) setData(result);
    }).catch(failure => {
      if (!controller.signal.aborted) { expired.current(failure); setError(errorMessage(failure)); }
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [source, from, to, state, customer, seller, number, page, pageSize, refresh, refreshKey]);
  return { data, loading, error, reload: useCallback(() => setRefresh(value => value + 1), []) };
}

/** `userId`: dueño del pendiente que se guarda si la anulación queda sin respuesta (lleva motivo: se guarda sin cuerpo). */
export function useSaleCancellation(csrfToken: string, onExpired: (error: unknown) => void, onPendingChange?: (pending: boolean) => void, userId?: string) {
  const [busy, setBusy] = useState(false), [uncertain, setUncertain] = useState(false), [error, setError] = useState('');
  const retry = useRef<{ id: string; body: { reason: string; idempotencyKey: string } } | null>(null);
  const pending = busy || uncertain;
  useEffect(() => { onPendingChange?.(pending); return () => onPendingChange?.(false); }, [pending, onPendingChange]);
  async function apply(row: SaleRow, reason: string): Promise<CancelSaleResult | null> {
    if (busy || row.source !== 'system' || row.readOnly || row.cancelled || reason.trim().length < 3 || reason.trim().length > 255) return null;
    setBusy(true); setError('');
    try {
      if (!retry.current) retry.current = { id: row.id, body: { reason: reason.trim(), idempotencyKey: crypto.randomUUID() } };
      const result = await cancelSale(retry.current.id, retry.current.body, csrfToken);
      clearPending('cancel'); retry.current = null; setUncertain(false); return result;
    } catch (failure) {
      const attempt = retry.current;
      if (attempt && userId && retryKeyAfter(failure)) savePending({ operation: 'cancel', method: 'POST', path: `/sales/${encodeURIComponent(attempt.id)}/cancel`, body: attempt.body, userId });
      else if (!retryKeyAfter(failure)) clearPending('cancel');
      onExpired(failure);
      if (failure instanceof ApiError && (failure.status === 0 || failure.status >= 500)) {
        setUncertain(true); setError('No recibimos la confirmación. Reintentá la misma anulación para recuperar su resultado sin duplicarla.');
      } else { retry.current = null; setUncertain(false); setError(errorMessage(failure)); }
      return null;
    } finally { setBusy(false); }
  }
  function clear() { if (!pending) { retry.current = null; setError(''); } }
  return { busy, uncertain, pending, error, apply, clear };
}
