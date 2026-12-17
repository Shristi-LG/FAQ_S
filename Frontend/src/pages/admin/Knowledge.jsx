import { useCallback, useEffect, useState } from 'react';
import { formatDistanceToNow } from 'date-fns';
import api from '../../lib/axiosP2';
import { Card, Btn, Empty, Pill, errMsg, inputCls } from './ui';

function Sources({ setMsg }) {
  const [items, setItems] = useState([]);
  const [pendingOnly, setPendingOnly] = useState(false);
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState('');
  const load = useCallback(() => {
    api.get('/admin/knowledge', { params: pendingOnly ? { pending: '1' } : {} }).then((r) => setItems(r.data)).catch((e) => setMsg(errMsg(e)));
  }, [pendingOnly, setMsg]);
  useEffect(load, [load]);

  const run = async (key, fn, ok) => {
    setBusy(key); setMsg('');
    try { const r = await fn(); setMsg(typeof ok === 'function' ? ok(r.data) : ok); } catch (e) { setMsg(errMsg(e)); }
    setBusy(''); load();
  };
  const upload = (e) => {
    const files = [...(e.target.files || [])];
    e.target.value = '';
    if (!files.length) return;
    const form = new FormData();
    files.forEach((f) => form.append('files', f));
    run('upload', () => api.post('/admin/knowledge/upload', form), (d) => d.map((x) => `${x.title}: ${x.ok ? 'added' : x.error}`).join(' · '));
  };

  return (
    <Card title="Knowledge sources" actions={
      <label className="flex items-center gap-1 font-body-sm text-body-sm text-ink-200"><input type="checkbox" checked={pendingOnly} onChange={(e) => setPendingOnly(e.target.checked)} />Awaiting review only</label>
    }>
      <div className="flex gap-2 flex-wrap mb-4">
        <label className="px-3 py-1.5 bg-primary text-on-primary rounded-lg font-body-sm text-body-sm cursor-pointer">
          {busy === 'upload' ? 'Uploading…' : 'Upload documents'}
          <input type="file" multiple accept=".txt,.md,.markdown,.vtt,.srt,.html,.htm,.csv" onChange={upload} className="hidden" />
        </label>
        <input className={`${inputCls} flex-1 min-w-[240px]`} placeholder="https://… add a public web page" value={url} onChange={(e) => setUrl(e.target.value)} />
        <Btn disabled={!url || busy === 'web'} onClick={() => run('web', () => api.post('/admin/knowledge/webpage', { url }), (d) => { setUrl(''); return `Added "${d.title}".`; })}>{busy === 'web' ? 'Fetching…' : 'Add page'}</Btn>
      </div>
      {items.length === 0 ? <Empty>No sources yet.</Empty> : (
        <ul className="divide-y divide-admin-border">
          {items.map((s) => (
            <li key={s._id} className="py-3 flex flex-col gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <Pill>{s.kind}</Pill>
                <Pill tone={s.status === 'ready' ? 'good' : s.status === 'failed' ? 'bad' : 'info'}>{s.status}</Pill>
                <Pill tone={s.approved ? 'good' : 'warn'}>{s.approved ? 'published' : 'awaiting review'}</Pill>
                {s.pendingInsights > 0 && <Pill tone="info">{s.pendingInsights} Q&A to review</Pill>}
              </div>
              <p className="font-body-sm text-body-sm text-ink-50">{s.title}</p>
              <p className="font-label-mono text-label-mono text-ink-400">
                {s.user ? `${s.user.name} · ` : `${s.addedBy} · `}{s.origin} · {s.chunkCount} chunks · {Math.round(s.charCount / 1000)}k chars · {formatDistanceToNow(new Date(s.createdAt), { addSuffix: true })}
                {s.extractedAt ? ' · Q&A extracted' : ''}
              </p>
              {s.error && <p className="font-body-sm text-body-sm text-error">{s.error}</p>}
              <div className="flex gap-2 flex-wrap">
                <Btn variant={s.approved ? 'ghost' : 'success'} onClick={() => run(s._id, () => api.post(`/admin/knowledge/${s._id}/approve`, { approved: !s.approved }), s.approved ? 'Unpublished.' : 'Published to search.')}>{s.approved ? 'Unpublish' : 'Approve'}</Btn>
                <Btn disabled={busy === `x${s._id}` || s.status !== 'ready'} onClick={() => run(`x${s._id}`, () => api.post(`/admin/knowledge/${s._id}/extract`), (d) => `Extracted ${d.created} Q&A pair${d.created === 1 ? '' : 's'}.`)}>{busy === `x${s._id}` ? 'Extracting…' : 'Extract Q&A with AI'}</Btn>
                {s.status === 'failed' && <Btn onClick={() => run(s._id, () => api.post(`/admin/knowledge/${s._id}/reprocess`), 'Reprocessed.')}>Retry</Btn>}
                <Btn variant="danger" onClick={() => window.confirm(`Delete "${s.title}"?`) && run(s._id, () => api.delete(`/admin/knowledge/${s._id}`), 'Deleted.')}>Delete</Btn>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function Insight({ i, onDone, setMsg }) {
  const [q, setQ] = useState(i.question);
  const [a, setA] = useState(i.answer);
  const [cat, setCat] = useState(i.category || '');
  const act = async (fn, ok) => { try { await fn(); setMsg(ok); onDone(); } catch (e) { setMsg(errMsg(e)); } };
  return (
    <li className="border border-admin-border rounded-lg p-4 flex flex-col gap-2">
      <div className="flex gap-2 items-center"><Pill tone={i.confidence >= 0.8 ? 'good' : 'warn'}>{Math.round(i.confidence * 100)}%</Pill><span className="font-label-mono text-label-mono text-ink-400">from {i.source?.title}</span></div>
      <input className={inputCls} value={q} onChange={(e) => setQ(e.target.value)} />
      <textarea className={`${inputCls} min-h-[80px]`} value={a} onChange={(e) => setA(e.target.value)} />
      <div className="flex gap-2 flex-wrap">
        <input className={`${inputCls} w-48`} placeholder="FAQ category" value={cat} onChange={(e) => setCat(e.target.value)} />
        <Btn variant="success" onClick={() => act(() => api.post(`/admin/knowledge-insights/${i._id}/promote`, { question: q, answer: a, category: cat || undefined }), 'Added to the FAQ.')}>Promote to FAQ</Btn>
        <Btn onClick={() => act(() => api.post(`/admin/knowledge-insights/${i._id}/approve`), 'Kept for later.')}>Keep</Btn>
        <Btn variant="danger" onClick={() => act(() => api.post(`/admin/knowledge-insights/${i._id}/reject`), 'Rejected.')}>Reject</Btn>
      </div>
    </li>
  );
}

function Insights({ setMsg }) {
  const [status, setStatus] = useState('pending');
  const [items, setItems] = useState([]);
  const load = useCallback(() => { api.get('/admin/knowledge-insights', { params: { status } }).then((r) => setItems(r.data)).catch(() => {}); }, [status]);
  useEffect(load, [load]);
  return (
    <Card title="Extracted Q&A" actions={
      <div className="flex gap-1">{['pending', 'approved', 'promoted', 'rejected'].map((s) => <Btn key={s} variant={status === s ? 'primary' : 'ghost'} onClick={() => setStatus(s)}>{s}</Btn>)}</div>
    }>
      {items.length === 0 ? <Empty>Nothing {status}.</Empty> : status === 'pending' || status === 'approved' ? (
        <ul className="flex flex-col gap-3">{items.map((i) => <Insight key={i._id} i={i} onDone={load} setMsg={setMsg} />)}</ul>
      ) : (
        <ul className="divide-y divide-admin-border">{items.map((i) => <li key={i._id} className="py-2 font-body-sm text-body-sm text-ink-200">{i.question}</li>)}</ul>
      )}
    </Card>
  );
}

function ZoomJobs({ setMsg }) {
  const [data, setData] = useState(null);
  const [status, setStatus] = useState('dead');
  const load = useCallback(() => { api.get('/admin/zoom/jobs', { params: { status } }).then((r) => setData(r.data)).catch(() => {}); }, [status]);
  useEffect(load, [load]);
  if (!data?.configured) return null;
  return (
    <Card title="Zoom imports" actions={<div className="flex gap-1">{['dead', 'pending', 'done'].map((s) => <Btn key={s} variant={status === s ? 'primary' : 'ghost'} onClick={() => setStatus(s)}>{s === 'dead' ? 'Failed' : s}</Btn>)}</div>}>
      {data.jobs.length === 0 ? <Empty>No jobs.</Empty> : (
        <ul className="divide-y divide-admin-border">
          {data.jobs.map((j) => (
            <li key={j._id} className="py-2 flex items-center justify-between gap-3">
              <span className="min-w-0">
                <span className="block font-body-sm text-body-sm text-ink-50 truncate">{j.topic} · {j.user?.name}</span>
                <span className="block font-label-mono text-label-mono text-ink-400">{j.attempts} attempt{j.attempts === 1 ? '' : 's'}{j.lastError ? ` · ${j.lastError}` : ''}</span>
              </span>
              {j.status === 'dead' && <Btn onClick={async () => { try { await api.post(`/admin/zoom/jobs/${j._id}/retry`); setMsg('Queued for retry.'); load(); } catch (e) { setMsg(errMsg(e)); } }}>Retry</Btn>}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export default function Knowledge() {
  const [msg, setMsg] = useState('');
  return (
    <div className="flex flex-col gap-4">
      {msg && <p className="font-body-sm text-body-sm text-ink-200 bg-admin-surface border border-admin-border rounded-lg px-3 py-2">{msg}</p>}
      <Sources setMsg={setMsg} />
      <Insights setMsg={setMsg} />
      <ZoomJobs setMsg={setMsg} />
    </div>
  );
}
