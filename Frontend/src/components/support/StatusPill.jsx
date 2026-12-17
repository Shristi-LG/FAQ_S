const STYLE = {
  open: 'bg-primary/10 text-primary border-primary/30',
  in_progress: 'bg-status-discuss/10 text-status-discuss border-status-discuss/30',
  waiting_user: 'bg-error/10 text-error border-error/30',
  resolved: 'bg-conf-high/10 text-conf-high border-conf-high/30',
  closed: 'bg-ink-50 text-ink-400 border-ink-200',
};
const LABEL = { open: 'Open', in_progress: 'In progress', waiting_user: 'Needs your reply', resolved: 'Resolved', closed: 'Closed' };

export default function StatusPill({ status }) {
  return <span className={`font-label-mono text-label-mono px-2 py-0.5 rounded-full border ${STYLE[status] || STYLE.closed}`}>{LABEL[status] || status}</span>;
}
