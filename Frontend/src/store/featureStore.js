import { useEffect } from 'react';
import { create } from 'zustand';
import api from '../lib/axiosP2';

/** Feature flags from /api/features (loaded once per page load). */
const useFeatures = create((set, get) => ({
  flags: null,
  load: async () => {
    if (get().flags) return;
    try {
      const r = await api.get('/features');
      set({ flags: r.data });
    } catch {
      set({ flags: {} });
    }
  },
}));

/** true/false once loaded; `fallback` until then. */
export function useFeature(key, fallback = false) {
  const flags = useFeatures((s) => s.flags);
  const load = useFeatures((s) => s.load);
  useEffect(() => { load(); }, [load]);
  return flags ? !!flags[key] : fallback;
}

export default useFeatures;
