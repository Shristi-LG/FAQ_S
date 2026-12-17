import { useCallback, useEffect, useState } from 'react';
import { format, formatDistanceToNow } from 'date-fns';
import api from '../../lib/axiosP2';
import { fileUrl } from '../../components/ImageAttach';
import { Card, Btn, Empty, Pill, Stat, errMsg, inputCls } from './ui';

const STATUSES = ['open', 'in_progress', 'waiting_user', 'resolved', 'closed'];
const tone = { open: 'info', in_progress: 'warn', waiting_user: 'warn', resolved: 'good', closed: undefined };
const hours = (h) => (h == null ? '—' : h < 1 ? `${Math.round(h * 60)}m` : h < 48 ? `${h.toFixed(1)}h` : `${(h / 24).toFixed(1)}d`);

function Ticket({ id, onChanged }) {
  const [t, setT] = useState(null);
  const [body, setBody] = useState('');
  const [internal, setInternal] = useState(false);
  const [msg, setMsg] = useState('');
  const load = useCallback(() => api.get(`/admin/support/${id}`).then((r) => setT(r.data)).catch((e) => setMsg(errMsg(e))), [id]);
  useEffect(() => { load(); }, [load]);
  if (!t) return <Empty>{msg || 'Loading…'}</Empty>;

  const patch = async (p) => { try { await api.patch(`/admin/support/${id}`, p); load(); onChanged(); } catch (e) { setMsg(errMsg(e)); } };
  const reply = async (status) => {
    try {
      await api.post(`/admin/support/${id}/reply`, { body, internal, ...(status ? { status } : {}) });
      setBody(''); setInternal(false); load(); onChanged();
    } catch (e) { setMsg(errMsg(e)); }
  };

  return (
    <div className="flex flex-col gap-3">
      <div>
        <p className="font-label-mono text-label-mono text-ink-400">#{t.number} · {t.category?.name} · {t.user?.name} ({t.user?.email})</p>
        <p className="font-body-md text-body-md text-ink-50">{t.subject}</p>
      </div>
      <div className="flex gap-2 flex-wrap">
        <select className={`${inputCls} w-40`} value={t.status} onChange={(e) => patch({ status: e.target.value })}>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
        <select className={`${inputCls} w-32`} value={t.priority} onChange={(e) => patch({ priority: e.target.value })}>{['low', 'normal', 'high'].map((s) => <option key={s}>{s}</option>)}</select>
        <input className={`${inputCls} w-56`} placeholder="Assign to (admin email)" defaultValue={t.assignedTo || ''} onBlur={(e) => e.target.value !== (t.assignedTo || '') && patch({ assignedTo: e.target.value || null })} />
      </div>
      {Object.keys(t.values || {}).length > 0 && (
        <dl className="grid grid-cols-2 gap-2 bg-admin-bg rounded-lg p-3">
          {Object.entries(t.values).map(([k, v]) => <div key={k}><dt className="font-label-mono text-label-mono text-ink-400">{t.category?.fields?.find((f) => f.key === k)?.label || k}</dt><dd className="font-body-sm text-body-sm text-ink-50">{String(v)}</dd></div>)}
        </dl>
      )}
      <ol className="flex flex-col gap-2 max-h-[420px] overflow-y-auto">
        {t.messages.map((m) => (
          <li key={m._id} className={`rounded-lg p-3 border ${m.internal ? 'border-status-discuss/40 bg-status-discuss/5' : m.from === 'admin' ? 'border-primary/30' : m.from === 'system' ? 'border-transparent' : 'border-admin-border'}`}>
            <p className="font-label-mono text-label-mono text-ink-400">{m.from === 'system' ? 'system' : m.authorName}{m.internal ? ' · internal note' : ''} · {format(new Date(m.at), 'd MMM HH:mm')}</p>
            <p className="font-body-sm text-body-sm text-ink-200 whitespace-pre-line">{m.body}</p>
            {m.attachments?.map((u) => <a key={u} href={fileUrl(u)} target="_blank" rel="noreferrer" className="text-primary text-xs mr-2">attachment</a>)}
          </li>
        ))}
      </ol>
      <textarea className={`${inputCls} min-h-[90px]`} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Reply to the user…" />
      <div className="flex gap-2 items-center flex-wrap">
        <label className="flex items-center gap-1 font-body-sm text-body-sm text-ink-200"><input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} />Internal note</label>
        <Btn variant="primary" disabled={!body.trim()} onClick={() => reply()}>{internal ? 'Add note' : 'Send reply'}</Btn>
        {!internal && <Btn disabled={!body.trim()} onClick={() => reply('waiting_user')}>Reply & wait for user</Btn>}
        {!internal && <Btn variant="success" disabled={!body.trim()} onClick={() => reply('resolved')}>Reply & resolve</Btn>}
      </div>
      {msg && <p className="font-body-sm text-body-sm text-error">{msg}</p>}
    </div>
  );
}

export default function SupportInbox() {
  const [status, setStatus] = useState('active');
  const [q, setQ] = useState('');
  const [items, setItems] = useState([]);
  const [stats, setStats] = useState(null);
  const [sel, setSel] = useState(null);
  const load = useCallback(() => {
    api.get('/admin/support', { params: { status: status === 'active' ? undefined : status, q: q || undefined } }).then((r) => setItems(r.data)).catch(() => {});
    api.get('/admin/support-analytics').then((r) => setStats(r.data)).catch(() => {});
  }, [status, q]);
  useEffect(load, [load]);
  const count = (s) => stats?.byStatus.find((x) => x._id === s)?.n || 0;

  return (
    <div className="flex flex-col gap-4">
      {stats && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Stat label="Open" value={count('open') + count('in_progress')} hint={`${count('waiting_user')} waiting on users`} />
          <Stat label="New (30d)" value={stats.timing.total} hint={stats.byCategory[0] ? `most: ${stats.byCategory[0].name}` : ''} />
          <Stat label="First response" value={hours(stats.timing.firstResponseHours)} hint="average, 30 days" />
          <Stat label="Resolution" value={hours(stats.timing.resolutionHours)} hint="average, 30 days" />
        </div>
      )}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <Card title="Support inbox" className="lg:col-span-2">
          <div className="flex gap-2 mb-3">
            <select className={`${inputCls} w-36`} value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="active">Active</option>{STATUSES.map((s) => <option key={s}>{s}</option>)}<option value="all">All</option>
            </select>
            <input className={inputCls} placeholder="Search subject or #number" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          {items.length === 0 ? <Empty>No tickets.</Empty> : (
            <ul className="divide-y divide-admin-border">
              {items.map((t) => (
                <li key={t._id}>
                  <button onClick={() => setSel(t._id)} className={`w-full text-left py-3 px-2 rounded ${sel === t._id ? 'bg-admin-bg' : 'hover:bg-admin-bg'}`}>
                    <div className="flex items-center gap-2"><Pill tone={tone[t.status]}>{t.status.replace('_', ' ')}</Pill>{t.priority === 'high' && <Pill tone="bad">high</Pill>}</div>
                    <p className="font-body-sm text-body-sm text-ink-50 truncate mt-1">#{t.number} · {t.subject}</p>
                    <p className="font-label-mono text-label-mono text-ink-400">{t.category?.name} · {t.user?.name} · {formatDistanceToNow(new Date(t.lastActivityAt), { addSuffix: true })}</p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Ticket" className="lg:col-span-3">
          {sel ? <Ticket key={sel} id={sel} onChanged={load} /> : <Empty>Select a ticket.</Empty>}
        </Card>
      </div>
    </div>
  );
}
