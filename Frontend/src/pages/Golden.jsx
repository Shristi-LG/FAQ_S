import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatDistanceToNow } from 'date-fns';
import StudentLayout from '../components/StudentLayout';
import api from '../lib/axiosP2';
import { getSocket } from '../lib/socket';
import useAuthStore from '../store/authStore';

const STATUS_TONE = { open: 'text-status-discuss', resolved: 'text-conf-high', rejected: 'text-error' };

export default function Golden() {
  const [status, setStatus] = useState(null);
  const [queue, setQueue] = useState([]);
  const [mine, setMine] = useState([]);
  const [form, setForm] = useState({ title: '', description: '', sp: 10 });
  const [msg, setMsg] = useState({ ok: true, text: '' });
  const [busy, setBusy] = useState(false);
  const refreshUser = useAuthStore((s) => s.refreshUser);

  const load = useCallback(() => {
    api.get('/golden/status').then((r) => { setStatus(r.data); setForm((f) => ({ ...f, sp: Math.max(f.sp, r.data.minSp) })); }).catch(() => {});
    api.get('/golden/queue').then((r) => setQueue(r.data)).catch(() => {});
    api.get('/golden/mine').then((r) => setMine(r.data)).catch(() => {});
  }, []);
  useEffect(() => {
    load();
    const socket = getSocket();
    const onQueue = () => api.get('/golden/queue').then((r) => setQueue(r.data)).catch(() => {});
    socket.on('golden.queue', onQueue);
    const poll = setInterval(onQueue, 30000);
    return () => { socket.off('golden.queue', onQueue); clearInterval(poll); };
  }, [load]);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setMsg({ ok: true, text: '' });
    try {
      const r = await api.post('/golden', { ...form, sp: Number(form.sp) });
      setMsg({ ok: true, text: `Ticket submitted. ${r.data.balance} SP left.` });
      setForm({ title: '', description: '', sp: status?.minSp || 10 });
      load();
      refreshUser();
    } catch (err) {
      setMsg({ ok: false, text: err?.response?.data?.error || 'Could not submit.' });
    } finally {
      setBusy(false);
    }
  };

  const maxSpend = status ? Math.min(status.maxSp, status.spurtiPoints) : 0;
  return (
    <StudentLayout active="golden" title="Golden Ticket" wide
      subtitle="Stuck on something urgent? Spend Spurti Points to jump the admin queue. More SP means higher priority.">
      <div className="grid lg:grid-cols-5 gap-6">
        <section className="lg:col-span-3 flex flex-col gap-6">
          {status && (
            <div className="grid grid-cols-3 gap-3">
              <div className="bg-surface border border-status-discuss/40 rounded-xl p-4">
                <p className="font-label-mono text-label-mono text-ink-400 uppercase">Your balance</p>
                <p className="font-display-lg text-display-lg text-ink-900">{status.spurtiPoints}<span className="font-body-sm text-body-sm text-ink-400"> SP</span></p>
              </div>
              <div className="bg-surface border border-ink-100 rounded-xl p-4">
                <p className="font-label-mono text-label-mono text-ink-400 uppercase">Per ticket</p>
                <p className="font-headline-md text-headline-md text-ink-900">{status.minSp}–{status.maxSp} SP</p>
              </div>
              <div className="bg-surface border border-ink-100 rounded-xl p-4">
                <p className="font-label-mono text-label-mono text-ink-400 uppercase">Cooldown</p>
                <p className="font-body-sm text-body-sm text-ink-900 mt-2">{status.nextAllowedAt ? `Next ticket ${formatDistanceToNow(new Date(status.nextAllowedAt), { addSuffix: true })}` : `Ready · ${status.cooldownHours}h between tickets`}</p>
              </div>
            </div>
          )}
          <form onSubmit={submit} className="bg-surface border border-ink-100 rounded-xl p-5 flex flex-col gap-3">
            <h2 className="font-headline-md text-headline-md text-ink-900">New Golden Ticket</h2>
            <input value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} placeholder="What's blocking you?" maxLength={200} required
              className="px-3 py-2 border border-ink-200 rounded-lg font-body-sm text-body-sm" />
            <textarea value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} placeholder="Details, deadline, what you already tried…" maxLength={5000} required
              className="px-3 py-2 border border-ink-200 rounded-lg font-body-sm text-body-sm min-h-[120px]" />
            {status && (
              <label className="flex flex-col gap-1 font-body-sm text-body-sm text-ink-700">
                Spend <strong>{form.sp} SP</strong>
                <input type="range" min={status.minSp} max={Math.max(status.minSp, maxSpend)} value={form.sp} disabled={maxSpend < status.minSp}
                  onChange={(e) => setForm((f) => ({ ...f, sp: Number(e.target.value) }))} />
              </label>
            )}
            <p className="font-body-sm text-body-sm text-ink-400">SP is spent when you submit and is not refunded. You can submit one ticket every {status?.cooldownHours || 48} hours.</p>
            <button disabled={busy || !status?.canSubmit} className="self-start px-4 py-2 bg-status-discuss text-white rounded-lg font-body-sm text-body-sm font-medium disabled:opacity-40">
              {busy ? 'Submitting…' : 'Submit Golden Ticket'}
            </button>
            {msg.text && <p className={`font-body-sm text-body-sm ${msg.ok ? 'text-conf-high' : 'text-error'}`}>{msg.text}</p>}
          </form>
          <div>
            <h2 className="font-label-mono text-label-mono text-ink-400 uppercase mb-2">Your tickets</h2>
            {mine.length === 0 ? <p className="font-body-sm text-body-sm text-ink-400">None yet.</p> : (
              <ul className="flex flex-col gap-2">
                {mine.map((t) => (
                  <li key={t._id}>
                    <Link to={`/golden/ticket/${t._id}`} className="flex justify-between gap-3 p-3 bg-surface border border-ink-100 rounded-xl hover:border-primary">
                      <span className="font-body-sm text-body-sm text-ink-900">{t.title}</span>
                      <span className={`font-label-mono text-label-mono uppercase ${STATUS_TONE[t.status]}`}>{t.status} · {t.spSpent} SP</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
        <aside className="lg:col-span-2">
          <div className="bg-surface border border-ink-100 rounded-xl p-4 sticky top-20">
            <h2 className="font-body-md text-body-md font-medium text-ink-900 mb-1">Escalation queue</h2>
            <p className="font-body-sm text-body-sm text-ink-400 mb-3">Live. Others' tickets are anonymous.</p>
            {queue.length === 0 ? <p className="font-body-sm text-body-sm text-ink-400">The queue is empty.</p> : (
              <ol className="flex flex-col gap-2">
                {queue.map((t) => (
                  <li key={t._id} className={`flex items-center gap-3 p-2 rounded-lg ${t.mine ? 'bg-status-discuss/10 border border-status-discuss/40' : ''}`}>
                    <span className="w-6 text-center font-label-mono text-label-mono text-ink-400">{t.position}</span>
                    <span className="flex-1 font-body-sm text-body-sm text-ink-700 truncate">{t.mine ? t.title : 'Anonymous ticket'}</span>
                    <span className="font-label-mono text-label-mono text-status-discuss">{t.spSpent} SP</span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </aside>
      </div>
    </StudentLayout>
  );
}
