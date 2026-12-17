import { useEffect } from 'react';
import useBatch from '../store/batchStore';
import useAuthStore from '../store/authStore';
import { useFeature } from '../store/featureStore';

export default function BatchPicker({ className = '' }) {
  const enabled = useFeature('guest_batches', true);
  const { batches, current, load, choose, syncFromUser } = useBatch();
  const user = useAuthStore((s) => s.user);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { syncFromUser(user); }, [user, syncFromUser]);
  if (!enabled || !batches || batches.length < 2) return null;
  return (
    <label className={`inline-flex items-center gap-2 font-body-sm text-body-sm text-ink-700 ${className}`}>
      <span className="material-symbols-outlined text-base text-ink-400">groups</span>
      Your batch:
      <select value={current} onChange={(e) => choose(e.target.value, !!user)}
        className="px-2 py-1 border border-ink-200 rounded-lg bg-surface focus:outline-none focus:ring-2 focus:ring-primary/30">
        <option value="">All batches</option>
        {batches.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}
      </select>
    </label>
  );
}
