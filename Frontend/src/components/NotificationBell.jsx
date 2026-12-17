import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { formatDistanceToNow } from 'date-fns';
import api from '../lib/axiosP2';
import { getSocket } from '../lib/socket';

export default function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);
  const ref = useRef(null);
  const navigate = useNavigate();

  const load = () => api.get('/notifications').then((r) => { setItems(r.data.items.slice(0, 8)); setUnread(r.data.unread); }).catch(() => {});

  useEffect(() => {
    load();
    const socket = getSocket();
    const onNew = (n) => { setItems((list) => [n, ...list].slice(0, 8)); setUnread((u) => u + 1); };
    socket.on('notification', onNew);
    const poll = setInterval(load, 120000); // fallback if the socket is down
    return () => { socket.off('notification', onNew); clearInterval(poll); };
  }, []);

  useEffect(() => {
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const openItem = async (n) => {
    if (!n.read) {
      setItems((list) => list.map((x) => (x._id === n._id ? { ...x, read: true } : x)));
      setUnread((u) => Math.max(0, u - 1));
      api.post(`/notifications/${n._id}/read`).catch(() => {});
    }
    setOpen(false);
    if (n.link) navigate(n.link);
  };
  const readAll = async () => {
    await api.post('/notifications/read-all').catch(() => {});
    setItems((list) => list.map((x) => ({ ...x, read: true })));
    setUnread(0);
  };

  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen((o) => !o)} aria-label="Notifications" className="relative w-9 h-9 flex items-center justify-center rounded-full hover:bg-ink-50">
        <span className="material-symbols-outlined text-ink-700">notifications</span>
        {unread > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-error text-white text-[11px] leading-[18px] text-center">{unread > 99 ? '99+' : unread}</span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-80 bg-surface border border-ink-100 rounded-xl shadow-lg z-50 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-2 border-b border-ink-100">
            <span className="font-body-sm text-body-sm font-medium text-ink-900">Notifications</span>
            {unread > 0 && <button onClick={readAll} className="font-label-mono text-label-mono text-primary">Mark all read</button>}
          </div>
          {items.length === 0 ? (
            <p className="px-4 py-6 text-center font-body-sm text-body-sm text-ink-400">You're all caught up.</p>
          ) : (
            <ul className="max-h-96 overflow-y-auto divide-y divide-ink-100">
              {items.map((n) => (
                <li key={n._id}>
                  <button onClick={() => openItem(n)} className={`w-full text-left px-4 py-3 hover:bg-ink-50 ${n.read ? '' : 'bg-blue-100/40'}`}>
                    <p className="font-body-sm text-body-sm text-ink-900">{n.message}</p>
                    <p className="font-label-mono text-label-mono text-ink-400 mt-1">{formatDistanceToNow(new Date(n.createdAt), { addSuffix: true })}</p>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <Link to="/notifications" onClick={() => setOpen(false)} className="block text-center px-4 py-2 border-t border-ink-100 font-body-sm text-body-sm text-primary hover:bg-ink-50">See all</Link>
        </div>
      )}
    </div>
  );
}
