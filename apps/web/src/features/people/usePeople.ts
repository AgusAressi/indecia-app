import { useCallback, useEffect, useRef, useState } from 'react';
import { errorMessage } from '../../api';
import { listPeople, type PeopleQuery, type PeopleResult } from './peopleApi';

/** Lectura paginada: cancela la consulta anterior e ignora sus resultados. */
export function usePeople({ query, onExpired }: { query: PeopleQuery; onExpired: (error: unknown) => void }) {
  const [data, setData] = useState<PeopleResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const expired = useRef(onExpired);
  expired.current = onExpired;
  const { q, page, pageSize, kind } = query;

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError(''); setData(null);
    void listPeople({ q, page, pageSize, kind }, controller.signal).then(result => {
      if (!controller.signal.aborted) setData(result);
    }).catch(failure => {
      if (!controller.signal.aborted) { expired.current(failure); setError(errorMessage(failure)); }
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [q, page, pageSize, kind, refresh]);

  const reload = useCallback(() => setRefresh(value => value + 1), []);
  const clearError = useCallback(() => setError(''), []);
  const lastPage = data === null ? null : Math.max(1, Math.ceil(data.total / data.pageSize));
  return { data, loading, error, reload, lastPage, clearError };
}
