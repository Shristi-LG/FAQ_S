import { useEffect, useState } from 'react';
import { formatDistanceToNow } from 'date-fns';
import api from '../../lib/axiosP2';
import { Card, Empty, Pill, inputCls } from './ui';

export default function AuditLog() {
  const [audit, setAudit] = useState({ items: [], total: 0 });
  const [mod, setMod] = useState([]);
  const [action, setAction] = useState('');

  useEffect(() => {
    const t = setTimeout(() => {
      api.get('/admin/audit-log', { params: { action: action || undefined } }).then((r) => setAudit(r.data)).catch(() => {});
    }, 250);
    return () => clearTimeout(t);
  }, [action]);
  useEffect(() => { api.get('/admin/moderation-log').then((r) => setMod(r.data)).catch(() => {}); }, []);

  return (
    <div className="grid lg:grid-cols-2 gap-6">
      <Card title={`Admin audit log (${audit.total})`} actions={
        <input className={`${inputCls} max-w-[200px]`} placeholder="Filter action…" value={action} onChange={(e) => setAction(e.target.value)} />
      }>
        {audit.items.length === 0 ? <Empty>No admin actions recorded.</Empty> : (
          <ul className="flex flex-col divide-y divide-admin-border">
            {audit.items.map((i) => (
              <li key={i._id} className="py-2">
                <p className="font-label-mono text-label-mono text-ink-50">{i.action}</p>
                <p className="font-label-mono text-label-mono text-ink-400 mt-1">
                  {i.adminEmail || 'system'} · {i.targetId ? `target ${i.targetId} · ` : ''}{formatDistanceToNow(new Date(i.createdAt), { addSuffix: true })}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card title="Moderation log">
        {mod.length === 0 ? <Empty>No moderation actions yet.</Empty> : (
          <ul className="flex flex-col divide-y divide-admin-border">
            {mod.map((m) => (
              <li key={m._id} className="py-2 flex items-start justify-between gap-3">
                <div>
                  <p className="font-body-sm text-body-sm text-ink-50">{m.user?.name || 'Unknown user'}</p>
                  <p className="font-label-mono text-label-mono text-ink-400 mt-1">
                    {m.reason || 'No reason given'} · {m.admin?.email} · {formatDistanceToNow(new Date(m.createdAt), { addSuffix: true })}
                  </p>
                </div>
                <Pill tone={['ban', 'delete'].includes(m.action) ? 'bad' : m.action === 'warn' || m.action === 'suspend' ? 'warn' : 'good'}>{m.action}</Pill>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
