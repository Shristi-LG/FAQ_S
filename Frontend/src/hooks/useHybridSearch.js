import { useEffect, useState } from 'react';
import useBatch from '../store/batchStore';
import api from '../lib/axiosP2';

/**
 * Debounced server-side hybrid search (keyword + semantic).
 * Returns { results, loading, error, semantic, searchId }.
 */
export default function useHybridSearch(query, { delay = 300, limit = 10 } = {}) {
  const batch = useBatch((st) => st.current);
  const [state, setState] = useState({ results: [], loading: false, error: null, semantic: false, searchId: null });

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setState({ results: [], loading: false, error: null, semantic: false, searchId: null });
      return undefined;
    }
    let cancelled = false;
    setState((s) => ({ ...s, loading: true }));
    const t = setTimeout(async () => {
      try {
        const r = await api.get('/search', { params: { q, limit, batch: batch || undefined } });
        if (!cancelled) setState({ results: r.data.results, loading: false, error: null, semantic: r.data.semantic, searchId: r.data.searchId });
      } catch (err) {
        if (!cancelled) setState({ results: [], loading: false, error: err, semantic: false, searchId: null });
      }
    }, delay);
    return () => { cancelled = true; clearTimeout(t); };
  }, [query, delay, limit, batch]);

  return state;
}
