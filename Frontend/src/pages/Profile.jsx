import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { format } from 'date-fns';
import StudentLayout from '../components/StudentLayout';
import BadgeList from '../components/BadgeList';
import api from '../lib/axiosP2';

export default function Profile() {
  const { id } = useParams();
  const [p, setP] = useState(null);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  const load = useCallback(() => {
    api.get(`/reputation/users/${id}`).then((r) => setP(r.data)).catch(() => setError('User not found.'));
  }, [id]);
  useEffect(load, [load]);

  const nominate = async () => {
    try {
      const r = await api.post(`/reputation/users/${id}/nominate`);
      setMsg(r.data.promoted ? 'Promoted to Expert!' : r.data.nominated ? 'Nomination recorded.' : 'Nomination withdrawn.');
      load();
    } catch (err) {
      setMsg(err?.response?.data?.error || 'Could not nominate.');
    }
  };

  return (
    <StudentLayout active="leaderboard">
      {error && <p className="text-error">{error}</p>}
      {p && (
        <div className="bg-surface border border-ink-100 rounded-xl p-6">
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div>
              <h1 className="font-display-lg text-display-lg text-ink-900">{p.name}</h1>
              <p className="font-label-mono text-label-mono text-ink-400 mt-1 uppercase">
                {p.tier} · member since {format(new Date(p.memberSince), 'MMM yyyy')}
              </p>
            </div>
            <div className="text-right">
              <p className="font-display-lg text-display-lg text-ink-900">{p.reputation}</p>
              <p className="font-label-mono text-label-mono text-ink-400">reputation · rank #{p.rank}</p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 my-5">
            <div className="bg-surface-container-low rounded-lg p-3"><p className="font-headline-md text-headline-md">{p.accepted}</p><p className="font-label-mono text-label-mono text-ink-400">accepted answers</p></div>
            <div className="bg-surface-container-low rounded-lg p-3"><p className="font-headline-md text-headline-md">{p.answers}</p><p className="font-label-mono text-label-mono text-ink-400">replies</p></div>
          </div>
          <h2 className="font-label-mono text-label-mono text-ink-400 uppercase mb-2">Badges</h2>
          {p.badges.length ? <BadgeList badges={p.badges} /> : <p className="font-body-sm text-body-sm text-ink-400">No badges yet.</p>}
          {!p.expertPromoted && (
            <div className="mt-6 border-t border-ink-100 pt-4">
              <p className="font-body-sm text-body-sm text-ink-700">
                Expert nominations: <strong>{p.expertNominations.votes}/{p.expertNominations.required}</strong>
                <span className="text-ink-400"> (needs {p.expertNominations.minReputation}+ reputation; trusted members can nominate)</span>
              </p>
              <button onClick={nominate} className={`mt-2 px-3 py-1.5 rounded-lg border font-body-sm text-body-sm ${p.expertNominations.byMe ? 'border-primary text-primary' : 'border-ink-200 text-ink-700 hover:border-primary'}`}>
                {p.expertNominations.byMe ? 'Withdraw nomination' : 'Nominate as Expert'}
              </button>
              {msg && <p className="font-body-sm text-body-sm text-ink-400 mt-2">{msg}</p>}
            </div>
          )}
        </div>
      )}
    </StudentLayout>
  );
}
