import { useEffect, useRef, useState } from 'react';
import { errorMessage, request } from '../../api';
import type { Quote, SaleInput } from './newSale';

/** Cotización de lectura: no habilita confirmación ni genera clave de operación. */
export function useSalePreview(input: SaleInput | null, paused: boolean, csrfToken: string, onExpired: (error: unknown) => void) {
  const key = input ? JSON.stringify(input) : '';
  const [result, setResult] = useState<{ key: string; data?: Quote; error?: string } | null>(null);
  const [loadingKey, setLoadingKey] = useState('');
  const expired = useRef(onExpired); expired.current = onExpired;
  useEffect(() => {
    if (!key || paused) { setLoadingKey(''); return; }
    const controller = new AbortController();
    setLoadingKey(key);
    const timer = window.setTimeout(() => {
      void request<Quote>('/sales/quote', { method: 'POST', csrfToken, body: JSON.parse(key) as SaleInput, signal: controller.signal }).then(data => {
        if (!controller.signal.aborted) setResult({ key, data });
      }).catch(failure => {
        if (!controller.signal.aborted) { expired.current(failure); setResult({ key, error: errorMessage(failure) }); }
      }).finally(() => { if (!controller.signal.aborted) setLoadingKey(''); });
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [key, paused, csrfToken]);
  return { data: !paused && result?.key === key ? result.data ?? null : null, error: !paused && result?.key === key ? result.error ?? '' : '', loading: !paused && !!key && (loadingKey === key || result?.key !== key) };
}
