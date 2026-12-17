import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatDistanceToNow } from 'date-fns';
import StudentLayout from '../components/StudentLayout';
import api from '../lib/axiosP2';

export default function Notifications() {
  const [data, setData] = useState(null);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(1);

  const load = useCallback(() => {
    api.get('/notifications', { params: { page, unread: unreadOnly ? 1 : undefined } }).then((r) => setData(r.data)).catch(() => {});
  }, [page, unreadOnly]);
  useEffect(load, [load]);

  const markRead = (n) => { if (!n.read) api.post(`/notifications/${n._id}/read`).catch(() => {}); };
  const remove = async (n) => { await api.delete(`/notifications/${n._id}`); load(); };
  const readAll = async () => { await api.post('/notifications/read-all'); load(); };

  return (
    <StudentLayout active="notifications" title="Notifications" actions={
      <div className="flex gap-3 items-center">
        <label className="flex items-center gap-2 font-body-sm text-body-sm text-ink-700">
          <input type="checkbox" checked={unreadOnly} onChange={(e) => { setUnreadOnly(e.target.checked); setPage(1); }} /> Unread only
        </label>
        <button onClick={readAll} className="font-body-sm text-body-sm text-primary">Mark all read</button>
        <Link to="/account#notifications" className="font-body-sm text-body-sm text-ink-400 hover:text-primary">Settings</Link>
      </div>
    }>
      {!data ? <div className="h-32 bg-ink-50 rounded-xl animate-pulse" /> : data.items.length === 0 ? (
        <p className="text-center py-16 font-body-sm text-body-sm text-ink-400">No notifications.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {data.items.map((n) => (
            <li key={n._id} className={`flex items-start gap-3 p-4 border rounded-xl ${n.read ? 'bg-surface border-ink-100' : 'bg-blue-100/40 border-primary/30'}`}>
              <div className="flex-1 min-w-0" onClick={() => markRead(n)}>
                {n.link ? <Link to={n.link} className="font-body-md text-body-md text-ink-900 hover:text-primary">{n.message}</Link> : <p className="font-body-md text-body-md text-ink-900">{n.message}</p>}
                <p className="font-label-mono text-label-mono text-ink-400 mt-1">{n.type.replace(/_/g, ' ')} · {formatDistanceToNow(new Date(n.createdAt), { addSuffix: true })}</p>
              </div>
              <button onClick={() => remove(n)} className="material-symbols-outlined text-ink-400 hover:text-error text-lg" title="Delete">close</button>
            </li>
          ))}
        </ul>
      )}
      {data?.pages > 1 && (
        <div className="flex justify-between mt-4">
          <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="text-primary disabled:opacity-30">← Newer</button>
          <button disabled={page >= data.pages} onClick={() => setPage((p) => p + 1)} className="text-primary disabled:opacity-30">Older →</button>
        </div>
      )}
    </StudentLayout>
  );
}
