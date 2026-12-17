import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../lib/axiosP2';
import { useFeature } from '../store/featureStore';

const ACCEPT = 'image/png,image/jpeg,image/gif,image/webp,application/pdf,text/plain,text/markdown,text/csv';
const MAX_FILES = 4;
const MAX_BYTES = 10 * 1024 * 1024;

function Message({ m }) {
  if (m.role === 'user') {
    return (
      <div className="self-end max-w-[85%] bg-primary text-white rounded-2xl rounded-br-sm px-3 py-2 font-body-sm text-body-sm whitespace-pre-line">
        {m.text}
        {m.files?.length > 0 && <p className="opacity-80 text-xs mt-1">📎 {m.files.join(', ')}</p>}
      </div>
    );
  }
  return (
    <div className={`self-start max-w-[90%] rounded-2xl rounded-bl-sm px-3 py-2 font-body-sm text-body-sm whitespace-pre-line ${m.error ? 'bg-error/10 text-error' : 'bg-ink-50 text-ink-900'}`}>
      {m.text}
      {m.sources?.length > 0 && (
        <div className="mt-2 pt-2 border-t border-ink-200 flex flex-col gap-1">
          <span className="font-label-mono text-label-mono text-ink-400 uppercase">Sources</span>
          {m.sources.map((s) => (
            <Link key={s.n} to={s.url} className="text-primary hover:underline text-xs truncate">[{s.n}] {s.title}</Link>
          ))}
        </div>
      )}
      {m.answerable === false && !m.error && (
        <Link to="/forum" className="block mt-2 text-xs text-primary hover:underline">Ask the community instead →</Link>
      )}
    </div>
  );
}

export default function ChatbotWidget() {
  const enabled = useFeature('ai_assistant', true);
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState(null);
  const [messages, setMessages] = useState([
    { role: 'assistant', text: 'Hi! Ask me anything about the programme. I answer from the FAQ and link my sources.' },
  ]);
  const [input, setInput] = useState('');
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [fileErr, setFileErr] = useState('');
  const endRef = useRef(null);

  useEffect(() => {
    if (open && !status) api.get('/ask-ai/status').then((r) => setStatus(r.data)).catch(() => setStatus({ available: false }));
  }, [open, status]);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages, busy]);

  if (!enabled) return null;

  const pickFiles = (e) => {
    const chosen = [...files, ...e.target.files].slice(0, MAX_FILES);
    const tooBig = chosen.find((f) => f.size > MAX_BYTES);
    setFileErr(tooBig ? `${tooBig.name} is larger than 10 MB.` : '');
    setFiles(chosen.filter((f) => f.size <= MAX_BYTES));
    e.target.value = '';
  };

  const send = async (e) => {
    e.preventDefault();
    const question = input.trim();
    if (question.length < 3 || busy) return;
    setMessages((m) => [...m, { role: 'user', text: question, files: files.map((f) => f.name) }]);
    setInput(''); setBusy(true);
    const form = new FormData();
    form.append('question', question);
    files.forEach((f) => form.append('files', f));
    setFiles([]);
    try {
      const r = await api.post('/ask-ai', form);
      setMessages((m) => [...m, { role: 'assistant', text: r.data.answer, sources: r.data.sources, answerable: r.data.answerable }]);
      if (r.data.remaining != null) setStatus((s) => ({ ...s, remaining: r.data.remaining }));
    } catch (err) {
      const data = err?.response?.data || {};
      if (data.remaining === 0) setStatus((s) => ({ ...s, remaining: 0 }));
      setMessages((m) => [...m, { role: 'assistant', error: true, text: data.error || 'Something went wrong. Please try again.' }]);
    } finally {
      setBusy(false);
    }
  };

  const outOfQuota = status?.remaining === 0;

  return (
    <div className="fixed bottom-6 right-6 z-50 flex flex-col items-end gap-3">
      {open && (
        <div className="w-[min(380px,calc(100vw-3rem))] h-[min(560px,calc(100vh-8rem))] bg-surface border border-ink-200 rounded-2xl shadow-xl flex flex-col overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-ink-100 bg-primary text-white">
            <div>
              <p className="font-body-md text-body-md font-medium">Yaksha Mini</p>
              <p className="text-xs opacity-80">AI answers from the FAQ — check the sources</p>
            </div>
            <button onClick={() => setOpen(false)} aria-label="Close" className="material-symbols-outlined">close</button>
          </div>
          <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-2">
            {messages.map((m, i) => <Message key={i} m={m} />)}
            {busy && <div className="self-start bg-ink-50 rounded-2xl px-3 py-2 text-ink-400 font-body-sm text-body-sm animate-pulse">Thinking…</div>}
            {status && !status.available && <p className="text-center text-xs text-ink-400">The assistant is offline right now.</p>}
            <div ref={endRef} />
          </div>
          <form onSubmit={send} className="border-t border-ink-100 p-3 flex flex-col gap-2">
            {(files.length > 0 || fileErr) && (
              <div className="flex flex-wrap gap-1">
                {files.map((f, i) => (
                  <span key={i} className="text-xs bg-ink-50 border border-ink-200 rounded-full px-2 py-0.5 flex items-center gap-1">
                    {f.name}<button type="button" onClick={() => setFiles(files.filter((_, j) => j !== i))} className="text-ink-400">×</button>
                  </span>
                ))}
                {fileErr && <span className="text-xs text-error">{fileErr}</span>}
              </div>
            )}
            {outOfQuota ? (
              <p className="text-xs text-ink-700">You've used today's free questions. <Link to="/login" className="text-primary hover:underline">Sign in</Link> to keep asking.</p>
            ) : (
              <div className="flex gap-2 items-end">
                <label className="material-symbols-outlined text-ink-400 hover:text-primary cursor-pointer p-1" title="Attach (up to 4 files, 10 MB each)">
                  attach_file
                  <input type="file" multiple accept={ACCEPT} onChange={pickFiles} className="hidden" disabled={files.length >= MAX_FILES} />
                </label>
                <textarea value={input} onChange={(e) => setInput(e.target.value)} rows={1} maxLength={2000}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) send(e); }}
                  placeholder="Type your question…" className="flex-1 resize-none px-3 py-2 border border-ink-200 rounded-xl font-body-sm text-body-sm focus:outline-none focus:ring-2 focus:ring-primary/30" />
                <button type="submit" disabled={busy || input.trim().length < 3 || status?.available === false}
                  className="material-symbols-outlined bg-primary text-white rounded-full w-9 h-9 flex items-center justify-center disabled:opacity-40">send</button>
              </div>
            )}
            {status?.remaining != null && !outOfQuota && <p className="text-[11px] text-ink-400">{status.remaining} free question{status.remaining === 1 ? '' : 's'} left today</p>}
          </form>
        </div>
      )}
      <button onClick={() => setOpen(!open)} aria-label="Ask Yaksha Mini"
        className="w-14 h-14 bg-primary text-white rounded-full shadow-lg hover:bg-blue-600 transition-colors flex items-center justify-center active:scale-95 focus:outline-none focus:ring-4 focus:ring-primary-fixed">
        <span className="material-symbols-outlined text-2xl" style={{ fontVariationSettings: "'FILL' 1" }}>{open ? 'close' : 'chat_bubble'}</span>
      </button>
    </div>
  );
}
