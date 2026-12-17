import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatDistanceToNow } from 'date-fns';
import StudentLayout from '../components/StudentLayout';
import StatusPill from '../components/support/StatusPill';
import api from '../lib/axiosP2';

export default function Support() {
  const [cats, setCats] = useState([]);
  const [mine, setMine] = useState(null);
  useEffect(() => {
    api.get('/support/categories').then((r) => setCats(r.data)).catch(() => {});
    api.get('/support/mine').then((r) => setMine(r.data)).catch(() => setMine([]));
  }, []);

  return (
    <StudentLayout active="support" title="Support" subtitle="Can't find it in the FAQ? Raise a ticket and the team will get back to you.">
      <section className="mb-8">
        <h2 className="font-label-mono text-label-mono text-ink-400 uppercase mb-3">What do you need help with?</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {cats.map((c) => (
            <Link key={c._id} to={`/support/new?category=${c.key}`}
              className="bg-surface border border-ink-100 rounded-xl p-4 hover:border-primary transition-colors flex gap-3">
              <span className="material-symbols-outlined text-primary">{c.icon}</span>
              <span>
                <span className="block font-body-md text-body-md font-medium text-ink-900">{c.name}</span>
                <span className="block font-body-sm text-body-sm text-ink-400">{c.description}</span>
              </span>
            </Link>
          ))}
        </div>
      </section>
      <section>
        <h2 className="font-label-mono text-label-mono text-ink-400 uppercase mb-3">Your tickets</h2>
        {!mine ? <div className="h-20 bg-ink-50 rounded-xl animate-pulse" /> : mine.length === 0 ? (
          <p className="font-body-sm text-body-sm text-ink-400">No tickets yet.</p>
        ) : (
          <ul className="bg-surface border border-ink-100 rounded-xl divide-y divide-ink-100">
            {mine.map((t) => (
              <li key={t._id}>
                <Link to={`/support/${t._id}`} className="flex items-center justify-between gap-3 p-4 hover:bg-ink-50">
                  <span className="min-w-0">
                    <span className="block font-body-md text-body-md text-ink-900 truncate">#{t.number} · {t.subject}</span>
                    <span className="block font-label-mono text-label-mono text-ink-400">{t.category?.name} · updated {formatDistanceToNow(new Date(t.lastActivityAt), { addSuffix: true })}</span>
                  </span>
                  <StatusPill status={t.status} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </StudentLayout>
  );
}
