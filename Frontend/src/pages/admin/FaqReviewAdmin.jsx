import { useCallback, useEffect, useState } from 'react';
import { formatDistanceToNow } from 'date-fns';
import api from '../../lib/axiosP2';
import { Card, Btn, Empty, Pill, errMsg, inputCls } from './ui';

const FLAG_LABEL = { auto: 'stale', community: 'reported', ai_audit: 'AI audit', manual: 'manual' };

function ReviewItem({ f, status, onChange, setMsg }) {
  const [editing, setEditing] = useState(false);
  const [answer, setAnswer] = useState(f.answer);
  const act = async (fn, text) => { try { await fn(); setMsg(text); onChange(); } catch (e) { setMsg(errMsg(e)); } };

  return (
    <li className="border border-admin-border rounded-lg p-4">
      <div className="flex gap-2 items-center flex-wrap mb-1">
        <span className="font-label-mono text-label-mono text-ink-400">{f.displayNumber}</span>
        <Pill tone="warn">{FLAG_LABEL[f.flagType] || f.flagType}</Pill>
        <Pill>{f.freshnessTier}</Pill>
        <Pill tone="good">{f.tally.still_accurate} accurate</Pill>
        <Pill tone="bad">{f.tally.needs_update} needs update</Pill>
        {f.flaggedAt && <span className="font-label-mono text-label-mono text-ink-400">flagged {formatDistanceToNow(new Date(f.flaggedAt), { addSuffix: true })}</span>}
      </div>
      <p className="font-body-md text-body-md text-ink-50">{f.question}</p>
      <p className="font-label-mono text-label-mono text-status-discuss mt-1">{f.flagReason}</p>
      {f.aiAudit && <p className="font-body-sm text-body-sm text-ink-200 mt-1">AI: {f.aiAudit.verdict} ({Math.round((f.aiAudit.confidence || 0) * 100)}%) — {f.aiAudit.reasoning}</p>}
      {editing ? (
        <textarea className={`${inputCls} mt-2 min-h-[120px]`} value={answer} onChange={(e) => setAnswer(e.target.value)} />
      ) : (
        <p className="font-body-sm text-body-sm text-ink-200 whitespace-pre-line mt-2 line-clamp-5">{f.answer}</p>
      )}
      {f.comments.length > 0 && (
        <ul className="mt-2">{f.comments.map((c, i) => <li key={i} className="font-label-mono text-label-mono text-ink-400">"{c.comment}" — {c.user} ({c.vote.replace('_', ' ')})</li>)}</ul>
      )}
      <div className="flex gap-2 mt-3 flex-wrap">
        {editing ? (
          <>
            <Btn variant="primary" onClick={() => act(() => api.patch(`/admin/faq-review/${f._id}/update`, { answer }), 'Answer updated and verified.')}>Save & verify</Btn>
            <Btn onClick={() => { setEditing(false); setAnswer(f.answer); }}>Cancel</Btn>
          </>
        ) : (
          <>
            <Btn variant="success" onClick={() => act(() => api.post(`/admin/faq-review/${f._id}/verify`), 'Verified.')}>Still accurate</Btn>
            <Btn onClick={() => setEditing(true)}>Edit answer</Btn>
            {status !== 'escalated' && <Btn variant="danger" onClick={() => act(() => api.post(`/admin/faq-review/${f._id}/escalate`, {}), 'Escalated.')}>Escalate</Btn>}
          </>
        )}
      </div>
    </li>
  );
}

export default function FaqReviewAdmin() {
  const [status, setStatus] = useState('pending_review');
  const [items, setItems] = useState([]);
  const [msg, setMsg] = useState('');
  const load = useCallback(() => {
    api.get('/admin/faq-review', { params: { status } }).then((r) => setItems(r.data)).catch((e) => setMsg(errMsg(e)));
  }, [status]);
  useEffect(load, [load]);

  return (
    <Card title="FAQ review" actions={
      <div className="flex gap-1">
        <Btn variant={status === 'pending_review' ? 'primary' : 'ghost'} onClick={() => setStatus('pending_review')}>Under review</Btn>
        <Btn variant={status === 'escalated' ? 'primary' : 'ghost'} onClick={() => setStatus('escalated')}>Escalated</Btn>
      </div>
    }>
      {msg && <p className="font-body-sm text-body-sm text-conf-high mb-3">{msg}</p>}
      {items.length === 0 ? <Empty>Nothing {status === 'escalated' ? 'escalated' : 'under review'}.</Empty> : (
        <ul className="flex flex-col gap-3">{items.map((f) => <ReviewItem key={f._id} f={f} status={status} onChange={load} setMsg={setMsg} />)}</ul>
      )}
    </Card>
  );
}
