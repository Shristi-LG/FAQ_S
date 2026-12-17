import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatDistanceToNow } from 'date-fns';
import StudentLayout from '../components/StudentLayout';
import BadgeList from '../components/BadgeList';
import api from '../lib/axiosP2';

const PERIODS = [['all', 'All time'], ['month', 'This month'], ['week', 'This week']];
const REASONS = {
  comment_upvote: 'Answer upvoted', comment_downvote: 'Answer downvoted', query_upvote: 'Question upvoted',
  answer_accepted: 'Answer accepted', content_removed: 'Content removed by moderators', admin_adjustment: 'Adjusted by admin',
};

export default function Leaderboard() {
  const [period, setPeriod] = useState('all');
  const [rows, setRows] = useState(null);
  const [me, setMe] = useState(null);

  useEffect(() => { api.get('/reputation/me').then((r) => setMe(r.data)).catch(() => {}); }, []);
  useEffect(() => {
    setRows(null);
    api.get('/reputation/leaderboard', { params: { period } }).then((r) => setRows(r.data)).catch(() => setRows([]));
  }, [period]);

  return (
    <StudentLayout active="leaderboard" title="Leaderboard" subtitle="Reputation is earned by helping others: +2 per upvote, +5 per accepted answer." wide>
      <div className="grid lg:grid-cols-3 gap-6">
        <section className="lg:col-span-2">
          <div className="flex gap-1 bg-surface-container rounded-lg p-1 w-fit mb-4">
            {PERIODS.map(([k, l]) => (
              <button key={k} onClick={() => setPeriod(k)}
                className={`px-3 py-1 rounded-md font-body-sm text-body-sm ${period === k ? 'bg-surface text-primary shadow-sm' : 'text-ink-400 hover:text-ink-700'}`}>{l}</button>
            ))}
          </div>
          {!rows ? <div className="h-48 bg-ink-50 rounded-xl animate-pulse" /> : rows.length === 0 ? (
            <p className="text-center py-12 font-body-sm text-body-sm text-ink-400">No points earned in this period yet.</p>
          ) : (
            <ol className="flex flex-col gap-2">
              {rows.map((r) => (
                <li key={r._id}>
                  <Link to={`/u/${r._id}`} className={`flex items-center gap-4 p-3 bg-surface border rounded-xl hover:border-primary ${me && String(me._id) === String(r._id) ? 'border-primary' : 'border-ink-100'}`}>
                    <span className={`w-8 text-center font-headline-md text-headline-md ${r.rank <= 3 ? 'text-status-discuss' : 'text-ink-400'}`}>{r.rank}</span>
                    <div className="flex-1 min-w-0">
                      <p className="font-body-md text-body-md text-ink-900 font-medium">{r.name} {r.tier !== 'new' && <span className="font-label-mono text-label-mono text-conf-high ml-1">{r.tier}</span>}</p>
                      <BadgeList badges={r.badges.slice(-4)} size="sm" />
                    </div>
                    <span className="font-label-mono text-label-mono text-ink-700">{r.points} pts</span>
                  </Link>
                </li>
              ))}
            </ol>
          )}
        </section>
        <aside className="flex flex-col gap-4">
          {me && (
            <div className="bg-surface border border-ink-100 rounded-xl p-4">
              <p className="font-label-mono text-label-mono text-ink-400 uppercase">Your reputation</p>
              <p className="font-display-lg text-display-lg text-ink-900">{me.reputation}</p>
              <p className="font-body-sm text-body-sm text-ink-400 mb-3">Rank #{me.rank} · {me.accepted} accepted · {me.answers} replies</p>
              <BadgeList badges={me.badges} />
              <h3 className="font-label-mono text-label-mono text-ink-400 uppercase mt-4 mb-2">Recent points</h3>
              {me.history.length === 0 ? <p className="font-body-sm text-body-sm text-ink-400">Answer questions in the forum to earn points.</p> : (
                <ul className="flex flex-col gap-1">
                  {me.history.slice(0, 10).map((h) => (
                    <li key={h._id} className={`flex justify-between gap-2 font-body-sm text-body-sm ${h.reversed ? 'line-through text-ink-400' : 'text-ink-700'}`}>
                      <span className="truncate">{REASONS[h.reason] || h.reason}<span className="text-ink-400"> · {formatDistanceToNow(new Date(h.createdAt), { addSuffix: true })}</span></span>
                      <span className={h.delta > 0 ? 'text-conf-high' : 'text-error'}>{h.delta > 0 ? '+' : ''}{h.delta}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </aside>
      </div>
    </StudentLayout>
  );
}
