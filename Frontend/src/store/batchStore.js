import { create } from 'zustand';
import api from '../lib/axiosP2';

const KEY = 'yaksha.batch';

/** Selected cohort: user.batch when signed in, else localStorage for guests. */
const useBatch = create((set, get) => ({
  batches: null,
  current: localStorage.getItem(KEY) || '',
  async load() {
    if (get().batches) return;
    try {
      const { data } = await api.get('/batches');
      set({ batches: data });
      if (!get().current) {
        const def = data.find((b) => b.isDefault);
        if (def) { localStorage.setItem(KEY, def._id); set({ current: def._id }); }
      } else if (!data.some((b) => b._id === get().current)) {
        localStorage.removeItem(KEY); set({ current: '' });
      }
    } catch { set({ batches: [] }); }
  },
  syncFromUser(user) {
    if (user?.batch && user.batch !== get().current) { localStorage.setItem(KEY, user.batch); set({ current: user.batch }); }
  },
  async choose(id, signedIn) {
    if (id) localStorage.setItem(KEY, id); else localStorage.removeItem(KEY);
    set({ current: id });
    if (signedIn) await api.put('/me/batch', { batch: id || null }).catch(() => {});
  },
}));

export default useBatch;
