export default function BadgeList({ badges = [], size = 'md' }) {
  if (!badges.length) return null;
  return (
    <div className="flex gap-1.5 flex-wrap">
      {badges.map((b) => (
        <span key={b.key} title={b.description}
          className={`inline-flex items-center gap-1 rounded-full border border-status-discuss/30 bg-status-discuss/10 text-ink-700 ${size === 'sm' ? 'px-1.5 py-0 text-[11px]' : 'px-2 py-0.5 font-label-mono text-label-mono'}`}>
          <span className="material-symbols-outlined text-status-discuss" style={{ fontSize: size === 'sm' ? 12 : 14 }}>{b.icon}</span>
          {b.name}
        </span>
      ))}
    </div>
  );
}
