import { useEffect, useState } from 'react';
import { format } from 'date-fns';
import api from '../../lib/axiosP2';
import { Card, Empty, Pill, Stat, errMsg, inputCls } from './ui';

export default function AiLogs() {
  const [filter, setFilter] = useState({ pipeline: '', status: '' });
  const [data, setData] = useState({ logs: [], totals: [] });
  const [msg, setMsg] = useState('');
  useEffect(() => {
    const params = Object.fromEntries(Object.entries(filter).filter(([, v]) => v));
    api.get('/admin/ai/logs', { params }).then((r) => setData(r.data)).catch((e) => setMsg(errMsg(e)));
  }, [filter]);

  return (
    <Card title="AI calls (last 30 days)">
      {msg && <p className="text-error font-body-sm text-body-sm">{msg}</p>}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        {data.totals.map((t) => (
          <Stat key={t._id} label={t._id} value={t.calls} hint={`${t.errors} failed · ${Math.round((t.inputTokens + t.outputTokens) / 1000)}k tokens · ${Math.round(t.avgLatencyMs)}ms avg`} />
        ))}
      </div>
      <div className="flex gap-2 mb-3">
        <select className={`${inputCls} w-40`} value={filter.pipeline} onChange={(e) => setFilter((f) => ({ ...f, pipeline: e.target.value }))}>
          <option value="">All pipelines</option>
          {['ask', 'auto_answer', 'faq_audit', 'extract'].map((p) => <option key={p}>{p}</option>)}
        </select>
        <select className={`${inputCls} w-32`} value={filter.status} onChange={(e) => setFilter((f) => ({ ...f, status: e.target.value }))}>
          <option value="">Any status</option><option>ok</option><option>error</option><option>refused</option>
        </select>
      </div>
      {data.logs.length === 0 ? <Empty>No calls yet.</Empty> : (
        <div className="overflow-x-auto">
          <table className="w-full font-body-sm text-body-sm text-ink-200">
            <thead><tr className="text-left text-ink-400 font-label-mono text-label-mono"><th className="py-2">When</th><th>Pipeline</th><th>Model</th><th>Status</th><th>Tokens in/out</th><th>Latency</th></tr></thead>
            <tbody>
              {data.logs.map((l) => (
                <tr key={l._id} className="border-t border-admin-border align-top">
                  <td className="py-2 whitespace-nowrap">{format(new Date(l.createdAt), 'MMM d HH:mm')}</td>
                  <td>{l.pipeline}</td>
                  <td className="font-label-mono text-label-mono">{l.provider}/{l.model}</td>
                  <td><Pill tone={l.status === 'ok' ? 'good' : 'bad'}>{l.status}</Pill>{l.error && <p className="text-xs text-error max-w-xs break-words">{l.error}</p>}</td>
                  <td>{l.inputTokens}/{l.outputTokens}</td>
                  <td>{l.latencyMs}ms</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
