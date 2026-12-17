import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatDistanceToNow } from 'date-fns';
import api from '../../lib/axiosP2';

const SORTS = [['new', 'Newest'], ['top', 'Top'], ['unanswered', 'Unanswered'], ['active', 'Active']];

export default function CommunityBrowse() {
  const [sort, setSort] = useState('new');
  const [q, setQ] = useState('');
  const [tag, setTag] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ items: [], total: 0, pages: 1 });
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => { api.get('/community/stats').then((r) => setStats(r.data)).catch(() => {}); }, []);
  useEffect(() => {
    setLoading(true);
    const t = setTimeout(() => {
      api.get('/community/queries', { params: { sort, q: q || undefined, tag: tag || undefined, page } })
        .then((r) => setData(r.data)).catch(() => {}).finally(() => setLoading(false));
    }, 200);
    return () => clearTimeout(t);
  }, [sort, q, tag, page]);

  return (
    <div className="flex flex-col gap-4">
      {stats && (
        <div className="grid grid-cols-3 gap-3">
          {[['Questions', stats.questions], ['Answered', `${Math.round(stats.answerRate * 100)}%`], ['Replies', stats.comments]].map(([l, v]) => (
            <div key={l} className="bg-surface border border-ink-100 rounded-xl p-3">
              <p className="font-label-mono text-label-mono text-ink-400 uppercase">{l}</p>
              <p className="font-headline-md text-headline-md text-ink-900">{v}</p>
            </div>
          ))}
        </div>
      )}
      <div className="flex gap-2 flex-wrap items-center">
        <div className="flex gap-1 bg-surface-container rounded-lg p-1">
          {SORTS.map(([k, l]) => (
            <button key={k} onClick={() => { setSort(k); setPage(1); }}
              className={`px-3 py-1 rounded-md font-body-sm text-body-sm ${sort === k ? 'bg-surface text-primary shadow-sm' : 'text-ink-400 hover:text-ink-700'}`}>{l}</button>
          ))}
        </div>
        <input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Filter questions…"
          className="flex-1 min-w-[160px] px-3 py-1.5 border border-ink-200 rounded-lg font-body-sm text-body-sm" />
      </div>
      {stats?.topTags?.length > 0 && (
        <div className="flex gap-2 flex-wrap">
          {stats.topTags.map((t) => (
            <button key={t.tag} onClick={() => { setTag(tag === t.tag ? '' : t.tag); setPage(1); }}
              className={`font-label-mono text-label-mono px-2 py-0.5 rounded-full border ${tag === t.tag ? 'border-primary text-primary' : 'border-ink-100 text-ink-400 hover:text-primary'}`}>
              #{t.tag} <span className="opacity-60">{t.count}</span>
            </button>
          ))}
        </div>
      )}
      {loading ? (
        <div className="flex flex-col gap-2">{[1, 2, 3].map((i) => <div key={i} className="h-16 bg-ink-50 rounded-xl animate-pulse" />)}</div>
      ) : data.items.length === 0 ? (
        <p className="text-center py-10 font-body-sm text-body-sm text-ink-400">No questions match.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {data.items.map((item) => (
            <li key={item._id}>
              <Link to={`/forum/q/${item._id}`} className="flex gap-4 p-4 bg-surface border border-ink-100 rounded-xl hover:border-primary transition-colors">
                <div className="flex flex-col items-center min-w-[3rem] text-ink-400">
                  <span className="font-headline-md text-headline-md text-ink-900 leading-none">{item.voteCount}</span>
                  <span className="font-label-mono text-label-mono">votes</span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-body-md text-body-md text-ink-900 font-medium">{item.title}</p>
                  <p className="font-label-mono text-label-mono text-ink-400 mt-1">
                    {item.status === 'answered' ? <span className="text-conf-high">✓ answered</span> : item.status.replace('_', ' ')}
                    {' · '}{item.commentCount || 0} replies · {item.category?.name} · {formatDistanceToNow(new Date(item.createdAt), { addSuffix: true })}
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {data.pages > 1 && (
        <div className="flex justify-between items-center">
          <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="font-body-sm text-body-sm text-primary disabled:opacity-30">← Previous</button>
          <span className="font-label-mono text-label-mono text-ink-400">Page {page} of {data.pages}</span>
          <button disabled={page >= data.pages} onClick={() => setPage((p) => p + 1)} className="font-body-sm text-body-sm text-primary disabled:opacity-30">Next →</button>
        </div>
      )}
    </div>
  );
}
