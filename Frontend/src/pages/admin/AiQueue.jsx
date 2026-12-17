import { useCallback, useEffect, useState } from 'react';
import { formatDistanceToNow } from 'date-fns';
import api from '../../lib/axiosP2';
import { Card, Btn, Empty, Pill, errMsg, inputCls } from './ui';

const TABS = [['review', 'Needs review'], ['escalated', 'Escalated'], ['posted', 'Auto-posted'], ['failed', 'Failed']];

function Item({ r, tab, onDone, setMsg }) {
  const [text, setText] = useState(r.answer || '');
  const act = async (fn, ok) => { try { await fn(); setMsg(ok); onDone(); } catch (e) { setMsg(errMsg(e)); } };
  return (
    <li className="border border-admin-border rounded-lg p-4 flex flex-col gap-2">
      <div className="flex items-center gap-2 flex-wrap">
        <Pill tone={r.confidence >= 0.85 ? 'good' : r.confidence >= 0.6 ? 'warn' : 'bad'}>{Math.round(r.confidence * 100)}% confident</Pill>
        <span className="font-label-mono text-label-mono text-ink-400">{r.query.voteCount} votes · {formatDistanceToNow(new Date(r.createdAt), { addSuffix: true })}</span>
      </div>
      <p className="font-body-md text-body-md text-ink-50">{r.query.title}</p>
      {r.error && <p className="font-body-sm text-body-sm text-error">{r.error}</p>}
      {tab === 'review' ? (
        <textarea className={`${inputCls} min-h-[100px]`} value={text} onChange={(e) => setText(e.target.value)} />
      ) : r.answer && <p className="font-body-sm text-body-sm text-ink-200 whitespace-pre-line">{r.answer}</p>}
      {r.reasoning && <p className="font-label-mono text-label-mono text-ink-400">Why: {r.reasoning}</p>}
      {r.sources?.length > 0 && (
        <p className="font-label-mono text-label-mono text-ink-400">Sources: {r.sources.map((s) => `[${s.n}] ${s.title}`).join(' · ')}</p>
      )}
      {tab === 'review' && (
        <div className="flex gap-2">
          <Btn variant="success" onClick={() => act(() => api.post(`/admin/ai/queue/${r._id}/approve`, { answer: text }), 'Answer posted.')}>Approve & post</Btn>
          <Btn variant="danger" onClick={() => act(() => api.post(`/admin/ai/queue/${r._id}/reject`), 'Rejected.')}>Reject</Btn>
        </div>
      )}
    </li>
  );
}

export default function AiQueue() {
  const [tab, setTab] = useState('review');
  const [items, setItems] = useState([]);
  const [msg, setMsg] = useState('');
  const [running, setRunning] = useState(false);
  const load = useCallback(() => {
    api.get('/admin/ai/queue', { params: { decision: tab } }).then((r) => setItems(r.data)).catch((e) => setMsg(errMsg(e)));
  }, [tab]);
  useEffect(load, [load]);

  const runNow = async () => {
    setRunning(true); setMsg('');
    try {
      const r = await api.post('/admin/jobs/auto_answer/run');
      setMsg(r.data.status === 'success' ? `Processed ${r.data.result.processed}: ${r.data.result.posted} posted, ${r.data.result.review} for review, ${r.data.result.escalated} escalated.` : r.data.error);
    } catch (e) { setMsg(errMsg(e)); }
    setRunning(false); load();
  };

  return (
    <Card title="AI auto-answer" actions={<Btn variant="primary" disabled={running} onClick={runNow}>{running ? 'Running…' : 'Run on open questions'}</Btn>}>
      <div className="flex gap-1 mb-3">
        {TABS.map(([k, l]) => <Btn key={k} variant={tab === k ? 'primary' : 'ghost'} onClick={() => setTab(k)}>{l}</Btn>)}
      </div>
      {msg && <p className="font-body-sm text-body-sm text-ink-200 mb-3">{msg}</p>}
      {items.length === 0 ? <Empty>Nothing here.</Empty> : (
        <ul className="flex flex-col gap-3">{items.map((r) => <Item key={r._id} r={r} tab={tab} onDone={load} setMsg={setMsg} />)}</ul>
      )}
    </Card>
  );
}
