import { useCallback, useEffect, useState } from 'react';
import { formatDistanceToNow } from 'date-fns';
import api from '../../lib/axiosP2';
import { Card, Btn, Empty, Pill, errMsg } from './ui';

export default function Reports() {
  const [status, setStatus] = useState('open');
  const [groups, setGroups] = useState([]);
  const [msg, setMsg] = useState('');
  const load = useCallback(() => {
    api.get('/admin/reports', { params: { status } }).then((r) => setGroups(r.data)).catch((e) => setMsg(errMsg(e)));
  }, [status]);
  useEffect(load, [load]);

  const resolve = async (g, action) => {
    try {
      const r = await api.post('/admin/reports/resolve', { targetType: g.targetType, targetId: g.target, action });
      setMsg(r.data.message);
      load();
    } catch (e) { setMsg(errMsg(e)); }
  };

  return (
    <Card title="User reports" actions={
      <div className="flex gap-1">{['open', 'resolved', 'dismissed'].map((s) => <Btn key={s} variant={status === s ? 'primary' : 'ghost'} onClick={() => setStatus(s)} className="capitalize">{s}</Btn>)}</div>
    }>
      {msg && <p className="font-body-sm text-body-sm text-conf-high mb-3">{msg}</p>}
      {groups.length === 0 ? <Empty>No {status} reports.</Empty> : (
        <ul className="flex flex-col divide-y divide-admin-border">
          {groups.map((g) => (
            <li key={`${g.targetType}-${g.target}`} className="py-3 flex gap-3 items-start">
              <div className="flex-1 min-w-0">
                <div className="flex gap-2 items-center mb-1">
                  <Pill tone="info">{g.targetType}</Pill>
                  <Pill tone={g.count >= 3 ? 'bad' : 'warn'}>{g.count} report{g.count > 1 ? 's' : ''}</Pill>
                  {[...new Set(g.reports.map((r) => r.reason))].map((r) => <Pill key={r}>{r}</Pill>)}
                </div>
                <p className="font-body-sm text-body-sm text-ink-50 line-clamp-2">{g.preview}</p>
                {g.reports.filter((r) => r.details).slice(0, 3).map((r) => (
                  <p key={r._id} className="font-label-mono text-label-mono text-ink-400 mt-1">"{r.details}" — {r.reporter}, {formatDistanceToNow(new Date(r.at), { addSuffix: true })}</p>
                ))}
                {g.queryId && <a href={`/forum/q/${g.queryId}`} target="_blank" rel="noreferrer" className="font-label-mono text-label-mono text-primary">open thread ↗</a>}
              </div>
              {status === 'open' && (
                <div className="flex gap-1 shrink-0">
                  {g.targetType === 'faq'
                    ? <Btn variant="primary" onClick={() => resolve(g, 'review')}>Send to review</Btn>
                    : <Btn variant="danger" onClick={() => resolve(g, 'hide')}>Hide</Btn>}
                  <Btn onClick={() => resolve(g, 'dismiss')}>Dismiss</Btn>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
