import { useEffect, useState } from 'react';
import api from '../../lib/axiosP2';
import { Card, Btn, errMsg, inputCls } from './ui';

export default function Features() {
  const [data, setData] = useState(null);
  const [drafts, setDrafts] = useState({});
  const [msg, setMsg] = useState('');
  const load = () => api.get('/admin/features').then((r) => setData(r.data)).catch((e) => setMsg(errMsg(e)));
  useEffect(() => { load(); }, []);

  const toggle = async (f) => {
    await api.put(`/admin/features/${f.key}`, { enabled: !f.enabled }).catch((e) => setMsg(errMsg(e)));
    load();
  };
  const saveSetting = async (s) => {
    try {
      await api.put(`/admin/settings/${s.key}`, { value: Number(drafts[s.key]) });
      setMsg(`${s.label} saved.`);
      setDrafts((d) => { const n = { ...d }; delete n[s.key]; return n; });
      load();
    } catch (e) { setMsg(errMsg(e)); }
  };

  if (!data) return null;
  return (
    <div className="grid lg:grid-cols-2 gap-6">
      <Card title="Feature flags">
        <ul className="flex flex-col divide-y divide-admin-border">
          {data.flags.map((f) => (
            <li key={f.key} className="py-3 flex items-center justify-between gap-3">
              <div>
                <p className="font-body-sm text-body-sm text-ink-50">{f.label}</p>
                <p className="font-label-mono text-label-mono text-ink-400">{f.key}</p>
              </div>
              <button onClick={() => toggle(f)} role="switch" aria-checked={f.enabled}
                className={`w-11 h-6 rounded-full relative transition-colors ${f.enabled ? 'bg-conf-high' : 'bg-admin-border'}`}>
                <span className={`absolute top-0.5 w-5 h-5 bg-white rounded-full transition-all ${f.enabled ? 'left-[22px]' : 'left-0.5'}`} />
              </button>
            </li>
          ))}
        </ul>
      </Card>
      <Card title="Settings">
        {msg && <p className="font-body-sm text-body-sm text-conf-high mb-3">{msg}</p>}
        <ul className="flex flex-col divide-y divide-admin-border">
          {data.settings.map((s) => (
            <li key={s.key} className="py-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-body-sm text-body-sm text-ink-50">{s.label}</p>
                <p className="font-label-mono text-label-mono text-ink-400">{s.key} · default {s.default}</p>
              </div>
              <div className="flex gap-2 shrink-0">
                <input type="number" step="any" min="0" className={`${inputCls} w-24`} value={drafts[s.key] ?? s.value} onChange={(e) => setDrafts((d) => ({ ...d, [s.key]: e.target.value }))} />
                <Btn disabled={drafts[s.key] === undefined} onClick={() => saveSetting(s)}>Save</Btn>
              </div>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
