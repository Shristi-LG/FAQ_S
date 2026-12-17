import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../lib/axiosP2';
import useAuthStore from '../store/authStore';

/** "Getting started" progress card; hidden once done or dismissed. */
export default function OnboardingCard() {
  const user = useAuthStore((s) => s.user);
  const [data, setData] = useState(null);
  useEffect(() => { api.get('/onboarding').then((r) => setData(r.data)).catch(() => {}); }, [user]);
  if (!data || data.dismissed || data.progress.total === 0 || data.progress.done === data.progress.total) return null;
  const dismiss = async () => { setData({ ...data, dismissed: true }); if (user) await api.post('/onboarding/dismiss').catch(() => {}); };
  return (
    <div className="mb-8 bg-primary/5 border border-primary/20 rounded-xl p-4 flex items-center gap-4">
      <span className="material-symbols-outlined text-primary text-3xl">rocket_launch</span>
      <div className="flex-1 min-w-0">
        <p className="font-body-md text-body-md font-medium text-ink-900">New here? Start with the welcome checklist.</p>
        <p className="font-body-sm text-body-sm text-ink-700">{data.progress.done} of {data.progress.total} steps done.</p>
      </div>
      <Link to="/welcome" className="px-3 py-1.5 bg-primary text-white rounded-lg font-body-sm text-body-sm">Open</Link>
      {user && <button onClick={dismiss} aria-label="Dismiss" className="material-symbols-outlined text-ink-400">close</button>}
    </div>
  );
}
