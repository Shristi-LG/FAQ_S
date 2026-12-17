import { useCallback, useEffect, useState } from 'react';
import { formatDistanceToNow } from 'date-fns';
import api from '../../lib/axiosP2';
import { getSocket } from '../../lib/socket';
import { Card, Btn, Empty, Pill, errMsg, inputCls } from './ui';

const ACTION_TONE = { submitted: 'warn', resolved: 'good', rejected: 'bad', sp_granted: 'info', sp_earned: 'good', sp_starting: 'muted', sp_refunded: 'info' };

export default function GoldenTickets() {
  const [status, setStatus] = useState('open');
  const [tickets, setTickets] = useState([]);
  const [logs, setLogs] = useState([]);
  const [notes, setNotes] = useState({});
  const [msg, setMsg] = useState('');

  const load = useCallback(() => {
    api.get('/admin/golden', { params: { status } }).then((r) => setTickets(r.data)).catch((e) => setMsg(errMsg(e)));
    api.get('/admin/golden-logs').then((r) => setLogs(r.data)).catch(() => {});
  }, [status]);
  useEffect(() => {
    load();
    const s = getSocket();
    s.on('golden.new', load);
    return () => s.off('golden.new', load);
  }, [load]);

  const decide = async (t, action) => {
    try {
      await api.post(`/admin/golden/${t._id}/${action}`, { note: notes[t._id] || undefined });
      setMsg(`Ticket ${action === 'resolve' ? 'resolved' : 'declined'}; the user was notified.`);
      load();
    } catch (e) { setMsg(errMsg(e)); }
  };

  return (
    <div className="grid xl:grid-cols-3 gap-6">
      <Card className="xl:col-span-2" title="Golden Tickets" actions={
        <div className="flex gap-1">{['open', 'resolved', 'rejected'].map((s) => <Btn key={s} variant={status === s ? 'primary' : 'ghost'} onClick={() => setStatus(s)} className="capitalize">{s}</Btn>)}</div>
      }>
        {msg && <p className="font-body-sm text-body-sm text-conf-high mb-3">{msg}</p>}
        {tickets.length === 0 ? <Empty>No {status} tickets.</Empty> : (
          <ul className="flex flex-col gap-3">
            {tickets.map((t, i) => (
              <li key={t._id} className="border border-admin-border rounded-lg p-4">
                <div className="flex items-center gap-2 mb-1 flex-wrap">
                  {status === 'open' && <span className="font-headline-md text-headline-md text-status-discuss">#{i + 1}</span>}
                  <Pill tone="warn">{t.spSpent} SP</Pill>
                  <span className="font-label-mono text-label-mono text-ink-400">{t.user?.name} · {t.user?.email} · {formatDistanceToNow(new Date(t.createdAt), { addSuffix: true })}</span>
                </div>
                <p className="font-body-md text-body-md text-ink-50 font-medium">{t.title}</p>
                <p className="font-body-sm text-body-sm text-ink-200 whitespace-pre-line mt-1">{t.description}</p>
                {status === 'open' ? (
                  <div className="flex gap-2 mt-3 flex-wrap">
                    <input className={`${inputCls} flex-1 min-w-[200px]`} placeholder="Note to the student (optional)" value={notes[t._id] || ''} onChange={(e) => setNotes((n) => ({ ...n, [t._id]: e.target.value }))} />
                    <Btn variant="success" onClick={() => decide(t, 'resolve')}>Resolve</Btn>
                    <Btn variant="danger" onClick={() => decide(t, 'reject')}>Decline</Btn>
                  </div>
                ) : (
                  <p className="font-label-mono text-label-mono text-ink-400 mt-2">{t.resolvedBy?.name}: {t.resolutionNote || 'no note'}</p>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card title="SP ledger">
        {logs.length === 0 ? <Empty>No activity yet.</Empty> : (
          <ul className="flex flex-col divide-y divide-admin-border max-h-[70vh] overflow-y-auto">
            {logs.map((l) => (
              <li key={l._id} className="py-2">
                <div className="flex items-center justify-between gap-2">
                  <Pill tone={ACTION_TONE[l.action]}>{l.action.replace('_', ' ')}</Pill>
                  <span className={`font-label-mono text-label-mono ${l.sp > 0 ? 'text-conf-high' : l.sp < 0 ? 'text-error' : 'text-ink-400'}`}>{l.sp ? `${l.sp > 0 ? '+' : ''}${l.sp} SP` : ''}</span>
                </div>
                <p className="font-body-sm text-body-sm text-ink-200 mt-1">{l.user?.name}{l.ticket ? ` · ${l.ticket.title}` : ''}{l.note ? ` · ${l.note}` : ''}</p>
                <p className="font-label-mono text-label-mono text-ink-400">{l.admin ? `${l.admin.name} · ` : ''}{formatDistanceToNow(new Date(l.createdAt), { addSuffix: true })}</p>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
