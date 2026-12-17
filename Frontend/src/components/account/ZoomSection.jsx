import { useEffect, useState } from 'react';
import { formatDistanceToNow } from 'date-fns';
import api from '../../lib/axiosP2';
import { useFeature } from '../../store/featureStore';

/** Account → Meetings: connect Zoom, or upload a transcript by hand. */
export default function ZoomSection() {
  const zoomOn = useFeature('zoom', false);
  const [zoom, setZoom] = useState(null);
  const [mine, setMine] = useState([]);
  const [title, setTitle] = useState('');
  const [msg, setMsg] = useState(() => {
    const p = new URLSearchParams(window.location.search);
    return p.get('zoom') === 'connected' ? 'Zoom connected.' : p.get('zoom') === 'error' ? `Zoom: ${p.get('reason') || 'connection failed'}` : '';
  });

  const load = () => {
    api.get('/knowledge/mine').then((r) => setMine(r.data)).catch(() => {});
    if (zoomOn) api.get('/zoom/status').then((r) => setZoom(r.data)).catch(() => setZoom(null));
  };
  useEffect(load, [zoomOn]); // eslint-disable-line react-hooks/exhaustive-deps

  const connect = async () => {
    try { window.location.href = (await api.get('/zoom/connect')).data.url; } catch (e) { setMsg(e?.response?.data?.error || 'Could not start Zoom sign-in.'); }
  };
  const disconnect = async () => { await api.delete('/zoom/connection'); setMsg('Zoom disconnected.'); load(); };
  const upload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const form = new FormData();
    form.append('file', file);
    if (title.trim()) form.append('title', title.trim());
    try {
      await api.post('/knowledge/transcripts', form);
      setMsg('Transcript uploaded. It becomes searchable once a moderator approves it.'); setTitle(''); load();
    } catch (err) { setMsg(err?.response?.data?.error || 'Upload failed.'); }
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="font-body-sm text-body-sm text-ink-700">Share meeting transcripts (mentor calls, briefings) so their answers can be found in search and by the assistant. A moderator reviews each one first.</p>
      {zoomOn && zoom?.configured && (
        <div className="flex items-center gap-3 flex-wrap border border-ink-100 rounded-lg p-3">
          <span className="material-symbols-outlined text-primary">videocam</span>
          {zoom.connected ? (
            <>
              <span className="font-body-sm text-body-sm text-ink-900">Zoom connected{zoom.zoomEmail ? ` as ${zoom.zoomEmail}` : ''}. Cloud recording transcripts are imported automatically.</span>
              <button onClick={disconnect} className="ml-auto font-body-sm text-body-sm text-error hover:underline">Disconnect</button>
            </>
          ) : (
            <>
              <span className="font-body-sm text-body-sm text-ink-700">Connect Zoom to import cloud-recording transcripts automatically.</span>
              <button onClick={connect} className="ml-auto px-3 py-1.5 bg-primary text-white rounded-lg font-body-sm text-body-sm">Connect Zoom</button>
            </>
          )}
        </div>
      )}
      <div className="flex gap-2 items-center flex-wrap">
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title (optional)" maxLength={300}
          className="px-3 py-2 border border-ink-200 rounded-lg font-body-sm text-body-sm flex-1 min-w-[200px]" />
        <label className="px-3 py-2 border border-primary/40 text-primary rounded-lg font-body-sm text-body-sm cursor-pointer hover:bg-primary/5">
          Upload transcript (.vtt, .srt, .txt)
          <input type="file" accept=".vtt,.srt,.txt" onChange={upload} className="hidden" />
        </label>
      </div>
      {msg && <p className="font-body-sm text-body-sm text-ink-700">{msg}</p>}
      {mine.length > 0 && (
        <ul className="divide-y divide-ink-100 border border-ink-100 rounded-lg">
          {mine.map((s) => (
            <li key={s._id} className="flex items-center justify-between gap-3 p-3">
              <span className="min-w-0">
                <span className="block font-body-sm text-body-sm text-ink-900 truncate">{s.title}</span>
                <span className="block font-label-mono text-label-mono text-ink-400">{s.origin === 'zoom' ? 'Zoom' : 'Upload'} · {formatDistanceToNow(new Date(s.createdAt), { addSuffix: true })}{s.error ? ` · ${s.error}` : ''}</span>
              </span>
              <span className={`font-label-mono text-label-mono ${s.approved ? 'text-conf-high' : s.status === 'failed' ? 'text-error' : 'text-status-discuss'}`}>
                {s.status === 'failed' ? 'failed' : s.approved ? 'published' : 'awaiting review'}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
