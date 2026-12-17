import { useCallback, useEffect, useState } from 'react';
import { formatDistanceToNow } from 'date-fns';
import api from '../../lib/axiosP2';
import { Card, Btn, Empty, Pill, errMsg } from './ui';
import FaqEditor from './FaqEditor';

export default function UnresolvedSearches() {
  const [status, setStatus] = useState('open');
  const [items, setItems] = useState([]);
  const [promoting, setPromoting] = useState(null);
  const [msg, setMsg] = useState('');

  const load = useCallback(() => {
    api.get('/admin/unresolved-searches', { params: { status } }).then((r) => setItems(r.data)).catch((e) => setMsg(errMsg(e)));
  }, [status]);
  useEffect(load, [load]);

  const dismiss = async (i) => { await api.post(`/admin/unresolved-searches/${i._id}/dismiss`); load(); };

  return (
    <Card title="Reported missing FAQs" actions={
      <div className="flex gap-1">
        {['open', 'promoted', 'dismissed'].map((s) => (
          <Btn key={s} variant={status === s ? 'primary' : 'ghost'} onClick={() => setStatus(s)} className="capitalize">{s}</Btn>
        ))}
      </div>
    }>
      {msg && <p className="font-body-sm text-body-sm text-conf-high mb-3">{msg}</p>}
      {items.length === 0 ? <Empty>No {status} reports.</Empty> : (
        <ul className="flex flex-col divide-y divide-admin-border">
          {items.map((i) => (
            <li key={i._id} className="py-3 flex items-start gap-3">
              <div className="flex-1 min-w-0">
                <p className="font-body-sm text-body-sm text-ink-50">"{i.query}"</p>
                <p className="font-label-mono text-label-mono text-ink-400 mt-1">
                  {i.reportCount} report{i.reportCount === 1 ? '' : 's'} · {i.reporterCount} user{i.reporterCount === 1 ? '' : 's'} · last {formatDistanceToNow(new Date(i.lastReportedAt), { addSuffix: true })}
                </p>
                {i.notes?.length > 0 && <p className="font-body-sm text-body-sm text-ink-400 mt-1">Notes: {i.notes.map((n) => n.text).join(' · ')}</p>}
                {i.faq && <Pill tone="good">→ FAQ {i.faq.displayNumber}</Pill>}
              </div>
              {status === 'open' && (
                <div className="flex gap-1 shrink-0">
                  <Btn variant="primary" onClick={() => setPromoting(i)}>Answer as FAQ</Btn>
                  <Btn onClick={() => dismiss(i)}>Dismiss</Btn>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {promoting && (
        <FaqEditor title="New FAQ from report" initial={{ question: promoting.query }}
          onSave={async (body) => { await api.post(`/admin/unresolved-searches/${promoting._id}/promote`, body); setMsg('FAQ created; reporters notified.'); load(); }}
          onClose={() => setPromoting(null)} />
      )}
    </Card>
  );
}
