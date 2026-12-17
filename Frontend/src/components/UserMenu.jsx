import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import useAuthStore from '../store/authStore';
import { closeSocket } from '../lib/socket';

export default function UserMenu({ user }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const logout = useAuthStore((s) => s.logout);
  const navigate = useNavigate();

  useEffect(() => {
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const initials = user.name.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen((o) => !o)} className="w-8 h-8 rounded-full bg-primary text-on-primary font-label-mono text-label-mono flex items-center justify-center hover:ring-2 hover:ring-primary/40">
        {initials}
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-56 bg-surface border border-ink-100 rounded-xl shadow-lg z-50 py-1">
          <div className="px-4 py-2 border-b border-ink-100">
            <p className="font-body-sm text-body-sm font-medium text-ink-900 truncate">{user.name}</p>
            <p className="font-label-mono text-label-mono text-ink-400">{user.reputation || 0} rep{user.spurtiPoints != null ? ` · ${user.spurtiPoints} SP` : ''}</p>
          </div>
          {[['/account', 'person', 'Account'], [`/u/${user._id}`, 'badge', 'Public profile'], ['/saved', 'bookmark', 'Saved'], ['/notifications', 'notifications', 'Notifications']].map(([to, icon, label]) => (
            <Link key={to} to={to} onClick={() => setOpen(false)} className="flex items-center gap-2 px-4 py-2 font-body-sm text-body-sm text-ink-700 hover:bg-ink-50">
              <span className="material-symbols-outlined text-base">{icon}</span>{label}
            </Link>
          ))}
          <button onClick={async () => { await logout(); closeSocket(); navigate('/login'); }}
            className="w-full flex items-center gap-2 px-4 py-2 font-body-sm text-body-sm text-error hover:bg-ink-50">
            <span className="material-symbols-outlined text-base">logout</span>Sign out
          </button>
        </div>
      )}
    </div>
  );
}
