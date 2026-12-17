import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import TopNavBar from './TopNavBar';
import Sidebar from './Sidebar';
import useAuthStore from '../store/authStore';

/**
 * Page shell for signed-in student pages: checks the session, redirects to
 * /login when signed out, and renders the nav + sidebar.
 * children may be a function receiving the user.
 */
export default function StudentLayout({ active, title, subtitle, actions, wide = false, requireAuth = true, children }) {
  const navigate = useNavigate();
  const { user, loading, checkAuth } = useAuthStore();

  useEffect(() => { checkAuth(); }, [checkAuth]);
  useEffect(() => {
    if (requireAuth && !loading && !user) navigate(`/login?next=${encodeURIComponent(window.location.pathname)}`);
  }, [requireAuth, loading, user, navigate]);

  if (requireAuth && (loading || !user)) {
    return (
      <div className="min-h-screen bg-surface-bright flex items-center justify-center">
        <span className="material-symbols-outlined text-4xl text-ink-200 animate-spin">refresh</span>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-surface-bright flex flex-col">
      <TopNavBar active={active} />
      <div className="flex flex-1">
        <Sidebar active={active} />
        <main className="flex-1 overflow-y-auto">
          <div className={`${wide ? 'max-w-5xl' : 'max-w-content-max-width'} mx-auto px-4 md:px-8 py-8 pb-24`}>
            {(title || actions) && (
              <div className="mb-6 flex items-start justify-between gap-4">
                <div>
                  {title && <h1 className="font-display-lg text-display-lg text-ink-900">{title}</h1>}
                  {subtitle && <p className="font-body-sm text-body-sm text-ink-400 mt-1">{subtitle}</p>}
                </div>
                {actions}
              </div>
            )}
            {typeof children === 'function' ? children(user) : children}
          </div>
        </main>
      </div>
    </div>
  );
}
