import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import StudentLayout from '../components/StudentLayout';
import BatchPicker from '../components/BatchPicker';
import api from '../lib/axiosP2';
import useBatch from '../store/batchStore';
import useAuthStore from '../store/authStore';

const isExternal = (u) => /^https:\/\//.test(u);
function Action({ url, label }) {
  if (!url) return null;
  const cls = 'font-body-sm text-body-sm text-primary hover:underline';
  return isExternal(url)
    ? <a href={url} target="_blank" rel="noreferrer noopener" className={cls}>{label || 'Open'} ↗</a>
    : <Link to={url} className={cls}>{label || 'Open'} →</Link>;
}

export default function Welcome() {
  const batch = useBatch((s) => s.current);
  const user = useAuthStore((s) => s.user);
  const [data, setData] = useState(null);
  const load = () => api.get('/onboarding', { params: { batch: batch || undefined } }).then((r) => setData(r.data)).catch(() => {});
  useEffect(() => { load(); }, [batch]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = async (s) => {
    if (!user) { window.location.href = '/login?next=/welcome'; return; }
    setData((d) => ({ ...d, steps: d.steps.map((x) => (x._id === s._id ? { ...x, done: !x.done } : x)), progress: { ...d.progress, done: d.progress.done + (s.done ? -1 : 1) } }));
    await api.post(`/onboarding/steps/${s._id}/complete`, s.done ? { undo: true } : {}).catch(load);
  };
  const pct = data?.progress.total ? Math.round((data.progress.done / data.progress.total) * 100) : 0;

  return (
    <StudentLayout active="welcome" requireAuth={false} title="Welcome aboard 👋" subtitle="Everything you need for your first days, in order." actions={<BatchPicker />}>
      {!data ? <div className="h-40 bg-ink-50 rounded-xl animate-pulse" /> : (
        <div className="flex flex-col gap-8">
          {data.steps.length > 0 && (
            <section>
              <div className="flex items-center justify-between mb-2">
                <h2 className="font-label-mono text-label-mono text-ink-400 uppercase">Getting started</h2>
                <span className="font-label-mono text-label-mono text-ink-400">{data.progress.done}/{data.progress.total} done</span>
              </div>
              <div className="h-2 bg-ink-100 rounded-full overflow-hidden mb-4"><div className="h-full bg-conf-high transition-all" style={{ width: `${pct}%` }} /></div>
              <ol className="flex flex-col gap-2">
                {data.steps.map((s, i) => (
                  <li key={s._id} className={`bg-surface border rounded-xl p-4 flex gap-3 ${s.done ? 'border-conf-high/30' : 'border-ink-100'}`}>
                    <button onClick={() => toggle(s)} aria-label={s.done ? 'Mark not done' : 'Mark done'}
                      className={`material-symbols-outlined shrink-0 ${s.done ? 'text-conf-high' : 'text-ink-200 hover:text-primary'}`}
                      style={{ fontVariationSettings: s.done ? "'FILL' 1" : undefined }}>
                      {s.done ? 'check_circle' : 'radio_button_unchecked'}
                    </button>
                    <div className="min-w-0">
                      <p className={`font-body-md text-body-md font-medium ${s.done ? 'text-ink-400 line-through' : 'text-ink-900'}`}>{i + 1}. {s.title}</p>
                      {s.description && <p className="font-body-sm text-body-sm text-ink-700 mt-1 whitespace-pre-line">{s.description}</p>}
                      <div className="mt-1"><Action url={s.actionUrl} label={s.actionLabel} /></div>
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          )}
          {data.resources.length > 0 && (
            <section>
              <h2 className="font-label-mono text-label-mono text-ink-400 uppercase mb-3">Resources</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {data.resources.map((r) => (
                  <div key={r._id} className="bg-surface border border-ink-100 rounded-xl p-4 flex gap-3">
                    <span className="material-symbols-outlined text-primary">{r.icon || 'description'}</span>
                    <div className="min-w-0">
                      <p className="font-body-md text-body-md font-medium text-ink-900">{r.title}</p>
                      {r.description && <p className="font-body-sm text-body-sm text-ink-700">{r.description}</p>}
                      <Action url={r.actionUrl} label={r.actionLabel} />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
          {data.steps.length === 0 && data.resources.length === 0 && <p className="font-body-sm text-body-sm text-ink-400">Nothing here yet — check the <Link to="/faq" className="text-primary">FAQ</Link>.</p>}
        </div>
      )}
    </StudentLayout>
  );
}
