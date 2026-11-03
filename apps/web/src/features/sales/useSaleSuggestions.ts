import { useEffect, useRef, useState } from 'react';
import { errorMessage, request } from '../../api';

/** Resultados cancelables: nunca muestra una respuesta de una búsqueda anterior. */
export function useSaleSuggestions<T>(query: string, enabled: boolean, path: string, property: string, onExpired: (error: unknown) => void) {
  const term = query.trim();
  const key = enabled && term.length >= 3 ? `${path}?${new URLSearchParams({ q: term, ...(path === '/products' ? { page: '1', pageSize: '20' } : {}) })}` : '';
  const [result, setResult] = useState<{ key: string; rows: T[]; error: string } | null>(null);
  const expired = useRef(onExpired); expired.current = onExpired;
  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void request<Record<string, T[]>>(key, { signal: controller.signal }).then(data => {
        if (!controller.signal.aborted) setResult({ key, rows: data[property] ?? [], error: '' });
      }).catch(error => {
        if (!controller.signal.aborted) { expired.current(error); setResult({ key, rows: [], error: errorMessage(error) }); }
      });
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [key, property]);
  return { rows: key && result?.key === key ? result.rows : [], error: key && result?.key === key ? result.error : '', loading: !!key && result?.key !== key, searched: !!key && result?.key === key };
}
