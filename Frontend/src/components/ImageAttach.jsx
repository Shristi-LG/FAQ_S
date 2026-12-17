import { useRef, useState } from 'react';
import api from '../lib/axiosP2';

export const fileUrl = (url) => {
  if (!url || /^https?:/.test(url)) return url;
  const base = (import.meta.env.VITE_API_URL || 'http://localhost:5002/api').replace(/\/api\/?$/, '');
  return `${base}${url}`;
};

/** Upload button: uploads images and reports their URLs via onChange(urls). */
export default function ImageAttach({ urls, onChange, max = 4 }) {
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const pick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true); setError('');
    try {
      const form = new FormData();
      form.append('image', file);
      const r = await api.post('/uploads/image', form, { headers: { 'Content-Type': 'multipart/form-data' } });
      onChange([...urls, r.data.url]);
    } catch (err) {
      setError(err?.response?.data?.error || 'Upload failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex items-center gap-2 flex-wrap">
      {urls.map((u) => (
        <div key={u} className="relative">
          <img src={fileUrl(u)} alt="" className="w-14 h-14 object-cover rounded-lg border border-ink-100" />
          <button type="button" onClick={() => onChange(urls.filter((x) => x !== u))}
            className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-ink-900 text-white text-xs leading-5">×</button>
        </div>
      ))}
      {urls.length < max && (
        <button type="button" onClick={() => input.current?.click()} disabled={busy}
          className="font-body-sm text-body-sm text-ink-400 hover:text-primary flex items-center gap-1 disabled:opacity-50">
          <span className="material-symbols-outlined text-base">image</span>{busy ? 'Uploading…' : 'Attach image'}
        </button>
      )}
      <input ref={input} type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden onChange={pick} />
      {error && <span className="font-body-sm text-body-sm text-error">{error}</span>}
    </div>
  );
}
