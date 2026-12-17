import { useEffect, useState } from 'react';
import { formatDistanceToNow } from 'date-fns';
import api from '../../lib/axiosP2';
import { Card, Btn, Empty, Pill, errMsg, inputCls } from './ui';

const every = (m) => (m % 1440 === 0 ? `${m / 1440}d` : m % 60 === 0 ? `${m / 60}h` : `${m}m`);

export default function Jobs() {
  const [jobs, setJobs] = useState([]);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState('');
  const load = () => api.get('/admin/jobs').then((r) => setJobs(r.data)).catch((e) => setMsg(errMsg(e)));
  useEffect(() => { load(); }, []);

  const runNow = async (j) => {
    setBusy(j.name); setMsg('');
    try {
      const r = await api.post(`/admin/jobs/${j.name}/run`);
      setMsg(`${j.label}: ${r.data.status}${r.data.result ? ` — ${JSON.stringify(r.data.result)}` : ''}${r.data.error ? ` — ${r.data.error}` : ''}`);
    } catch (e) { setMsg(errMsg(e)); }
    setBusy('');
    load();
  };
  const save = async (j, patch) => { await api.put(`/admin/jobs/${j.name}`, patch).catch((e) => setMsg(errMsg(e))); load(); };

  return (
    <Card title="Scheduled jobs">
      {msg && <p className="font-body-sm text-body-sm text-ink-200 mb-3 break-words">{msg}</p>}
      {jobs.length === 0 ? <Empty>No jobs registered.</Empty> : (
        <ul className="flex flex-col divide-y divide-admin-border">
          {jobs.map((j) => (
            <li key={j.name} className="py-4 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <p className="font-body-sm text-body-sm text-ink-50">{j.label}</p>
                  <p className="font-label-mono text-label-mono text-ink-400">{j.name} · every {every(j.everyMinutes)}{j.feature && !j.featureEnabled ? ' · feature off' : ''}</p>
                </div>
                <div className="flex gap-2 items-center">
                  <select className={`${inputCls} w-28`} value={j.everyMinutes} onChange={(e) => save(j, { everyMinutes: Number(e.target.value) })}>
                    {[...new Set([15, 60, 360, 720, 1440, 10080, j.everyMinutes])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>every {every(m)}</option>)}
                  </select>
                  <Btn variant={j.enabled ? 'success' : 'danger'} onClick={() => save(j, { enabled: !j.enabled })}>{j.enabled ? 'Enabled' : 'Paused'}</Btn>
                  <Btn variant="primary" disabled={busy === j.name || j.running} onClick={() => runNow(j)}>{busy === j.name || j.running ? 'Running…' : 'Run now'}</Btn>
                </div>
              </div>
              <div className="flex gap-2 flex-wrap">
                {j.lastRuns.map((r) => (
                  <Pill key={r._id} tone={r.status === 'success' ? 'good' : r.status === 'failed' ? 'bad' : 'info'}>
                    {r.trigger === 'manual' ? '▶ ' : ''}{r.status} · {formatDistanceToNow(new Date(r.startedAt), { addSuffix: true })}{r.durationMs != null ? ` · ${r.durationMs}ms` : ''}
                  </Pill>
                ))}
                {j.lastRuns.length === 0 && <span className="font-label-mono text-label-mono text-ink-400">never run</span>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
