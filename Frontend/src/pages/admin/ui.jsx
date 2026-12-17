// Shared building blocks for the dark admin dashboard.
export const inputCls = 'w-full px-3 py-2 bg-admin-bg border border-admin-border rounded-lg font-body-sm text-body-sm text-ink-50 placeholder:text-ink-400 focus:outline-none focus:ring-2 focus:ring-primary/40';

export function Card({ title, actions, children, className = '' }) {
  return (
    <section className={`bg-admin-surface border border-admin-border rounded-xl p-5 ${className}`}>
      {(title || actions) && (
        <div className="flex items-center justify-between gap-3 mb-4">
          {title && <h2 className="font-headline-md text-headline-md text-ink-50">{title}</h2>}
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

export function Btn({ children, variant = 'ghost', className = '', ...props }) {
  const styles = {
    primary: 'bg-primary text-on-primary border-primary hover:bg-blue-600',
    ghost: 'bg-admin-bg border-admin-border text-ink-200 hover:border-primary hover:text-primary',
    danger: 'bg-admin-bg border-error/40 text-error hover:bg-error-container',
    success: 'bg-admin-bg border-conf-high/40 text-conf-high hover:bg-conf-high/10',
  };
  return (
    <button {...props} className={`px-3 py-1.5 rounded-lg border font-body-sm text-body-sm transition-colors disabled:opacity-40 ${styles[variant]} ${className}`}>
      {children}
    </button>
  );
}

export function Stat({ label, value, hint }) {
  return (
    <div className="bg-admin-surface border border-admin-border rounded-xl p-4">
      <p className="font-label-mono text-label-mono text-ink-400 uppercase">{label}</p>
      <p className="font-headline-md text-headline-md text-ink-50 mt-2">{value ?? '—'}</p>
      {hint && <p className="font-label-mono text-label-mono text-ink-400 mt-1">{hint}</p>}
    </div>
  );
}

export function Empty({ children }) {
  return <p className="text-center py-10 font-body-sm text-body-sm text-ink-400">{children}</p>;
}

export function Pill({ children, tone = 'muted' }) {
  const tones = {
    muted: 'text-ink-400 border-admin-border',
    good: 'text-conf-high border-conf-high/30',
    warn: 'text-status-discuss border-status-discuss/30',
    bad: 'text-error border-error/30',
    info: 'text-status-verifying border-status-verifying/30',
  };
  return <span className={`font-label-mono text-label-mono px-2 py-0.5 rounded-full border ${tones[tone]}`}>{children}</span>;
}

export function errMsg(err, fallback = 'Something went wrong.') {
  return err?.response?.data?.error || fallback;
}
