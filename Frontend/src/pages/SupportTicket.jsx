import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { format } from 'date-fns';
import StudentLayout from '../components/StudentLayout';
import StatusPill from '../components/support/StatusPill';
import ImageAttach, { fileUrl } from '../components/ImageAttach';
import api from '../lib/axiosP2';

export default function SupportTicket() {
  const { id } = useParams();
  const [t, setT] = useState(null);
  const [error, setError] = useState('');
  const [reply, setReply] = useState('');
  const [images, setImages] = useState([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => { api.get(`/support/${id}`).then((r) => setT(r.data)).catch((e) => setError(e?.response?.data?.error || 'Ticket not found.')); }, [id]);

  const send = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api.post(`/support/${id}/messages`, { body: reply, attachments: images });
      setT(r.data); setReply(''); setImages([]);
    } catch (err) { setError(err?.response?.data?.error || 'Could not send.'); }
    setBusy(false);
  };
  const close = async () => { const r = await api.post(`/support/${id}/close`); setT(r.data); };

  return (
    <StudentLayout active="support" title={t ? `#${t.number} · ${t.subject}` : 'Support ticket'}>
      <Link to="/support" className="font-body-sm text-body-sm text-primary hover:underline">← All tickets</Link>
      {error && <p className="mt-3 font-body-sm text-body-sm text-error">{error}</p>}
      {t && (
        <div className="mt-4 flex flex-col gap-4 max-w-3xl">
          <div className="flex items-center gap-3 flex-wrap">
            <StatusPill status={t.status} />
            <span className="font-label-mono text-label-mono text-ink-400">{t.category?.name} · opened {format(new Date(t.createdAt), 'd MMM yyyy')}</span>
            {!['closed'].includes(t.status) && <button onClick={close} className="ml-auto font-body-sm text-body-sm text-ink-400 hover:text-error">Close ticket</button>}
          </div>
          {Object.keys(t.values || {}).length > 0 && (
            <dl className="bg-surface border border-ink-100 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 gap-2">
              {Object.entries(t.values).map(([k, v]) => (
                <div key={k}><dt className="font-label-mono text-label-mono text-ink-400">{t.category?.fields?.find((f) => f.key === k)?.label || k}</dt><dd className="font-body-sm text-body-sm text-ink-900">{String(v)}</dd></div>
              ))}
            </dl>
          )}
          <ol className="flex flex-col gap-3">
            {t.messages.map((m) => m.from === 'system' ? (
              <li key={m._id} className="text-center font-label-mono text-label-mono text-ink-400">{m.body} · {format(new Date(m.at), 'd MMM HH:mm')}</li>
            ) : (
              <li key={m._id} className={`rounded-xl p-4 border ${m.from === 'admin' ? 'bg-primary/5 border-primary/20' : 'bg-surface border-ink-100'}`}>
                <p className="font-label-mono text-label-mono text-ink-400 mb-1">{m.from === 'admin' ? `${m.authorName} (support)` : 'You'} · {format(new Date(m.at), 'd MMM HH:mm')}</p>
                <p className="font-body-sm text-body-sm text-ink-900 whitespace-pre-line">{m.body}</p>
                {m.attachments?.length > 0 && (
                  <div className="flex gap-2 mt-2">{m.attachments.map((u) => <a key={u} href={fileUrl(u)} target="_blank" rel="noreferrer"><img src={fileUrl(u)} alt="" className="h-20 rounded border border-ink-200" /></a>)}</div>
                )}
              </li>
            ))}
          </ol>
          {t.status !== 'closed' && (
            <form onSubmit={send} className="bg-surface border border-ink-100 rounded-xl p-4 flex flex-col gap-2">
              <textarea value={reply} onChange={(e) => setReply(e.target.value)} rows={3} maxLength={10000} required
                placeholder={t.status === 'resolved' ? 'Still need help? Replying reopens the ticket.' : 'Add a follow-up…'}
                className="w-full px-3 py-2 border border-ink-200 rounded-lg font-body-sm text-body-sm" />
              <div className="flex items-center justify-between">
                <ImageAttach urls={images} onChange={setImages} />
                <button disabled={busy || !reply.trim()} className="bg-primary text-white px-4 py-2 rounded-lg font-body-sm text-body-sm disabled:opacity-50">Send</button>
              </div>
            </form>
          )}
        </div>
      )}
    </StudentLayout>
  );
}
