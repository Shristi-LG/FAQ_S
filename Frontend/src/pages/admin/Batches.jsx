import { useCallback, useEffect, useState } from 'react';
import { format } from 'date-fns';
import api from '../../lib/axiosP2';
import { Card, Btn, Empty, Pill, errMsg, inputCls } from './ui';

const blank = { key: '', name: '', description: '', startDate: '', endDate: '', isDefault: false };

function FaqMover({ batches, onDone, setMsg }) {
  const [from, setFrom] = useState('');
  const [faqs, setFaqs] = useState([]);
  const [picked, setPicked] = useState(new Set());
  const [to, setTo] = useState('');
  const [mode, setMode] = useState('copy');
  useEffect(() => {
    api.get('/faqs').then((r) => setFaqs(r.data.filter((f) => (from === 'shared' ? !f.batch : from ? f.batch === from : true)))).catch(() => {});
    setPicked(new Set());
  }, [from]);
  const go = async () => {
    try {
      const r = await api.post('/admin/faqs/batch', { faqIds: [...picked], batch: to === 'shared' ? null : to, mode: to === 'shared' ? 'move' : mode });
      setMsg(r.data.copied != null ? `Copied ${r.data.copied} FAQ(s).` : `Moved ${r.data.moved} FAQ(s).`); setPicked(new Set()); onDone();
    } catch (e) { setMsg(errMsg(e)); }
  };
  const opts = [['shared', 'Shared (all batches)'], ...batches.map((b) => [b._id, b.name])];
  return (
    <Card title="Move or copy FAQs between batches">
      <div className="flex gap-2 flex-wrap mb-3">
        <select className={`${inputCls} w-48`} value={from} onChange={(e) => setFrom(e.target.value)}><option value="">From: any</option>{opts.map(([v, l]) => <option key={v} value={v}>From: {l}</option>)}</select>
        <select className={`${inputCls} w-48`} value={to} onChange={(e) => setTo(e.target.value)}><option value="">To…</option>{opts.map(([v, l]) => <option key={v} value={v}>To: {l}</option>)}</select>
        <select className={`${inputCls} w-28`} value={mode} onChange={(e) => setMode(e.target.value)} disabled={to === 'shared'}><option value="copy">copy</option><option value="move">move</option></select>
        <Btn variant="primary" disabled={!to || picked.size === 0} onClick={go}>Apply to {picked.size}</Btn>
      </div>
      <ul className="max-h-72 overflow-y-auto divide-y divide-admin-border">
        {faqs.map((f) => (
          <li key={f._id} className="py-1.5">
            <label className="flex items-center gap-2 font-body-sm text-body-sm text-ink-200">
              <input type="checkbox" checked={picked.has(f._id)} onChange={(e) => { const n = new Set(picked); if (e.target.checked) n.add(f._id); else n.delete(f._id); setPicked(n); }} />
              <span className="text-ink-400 font-label-mono text-label-mono">{f.displayNumber}</span>{f.question}
            </label>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export default function Batches() {
  const [data, setData] = useState({ shared: 0, batches: [] });
  const [form, setForm] = useState(null);
  const [msg, setMsg] = useState('');
  const load = useCallback(() => api.get('/admin/batches').then((r) => setData(r.data)).catch((e) => setMsg(errMsg(e))), []);
  useEffect(() => { load(); }, [load]);

  const save = async () => {
    const body = { key: form.key, name: form.name, description: form.description, isDefault: !!form.isDefault, startDate: form.startDate || null, endDate: form.endDate || null };
    try {
      if (form._id) { delete body.key; await api.put(`/admin/batches/${form._id}`, body); } else await api.post('/admin/batches', body);
      setForm(null); setMsg('Saved.'); load();
    } catch (e) { setMsg(errMsg(e)); }
  };
  const setStatus = async (b, status) => { await api.put(`/admin/batches/${b._id}`, { status }).catch((e) => setMsg(errMsg(e))); load(); };
  const d = (x) => (x ? format(new Date(x), 'yyyy-MM-dd') : '');

  return (
    <div className="flex flex-col gap-4">
      <Card title="Batches" actions={<Btn variant="primary" onClick={() => setForm(blank)}>New batch</Btn>}>
        {msg && <p className="font-body-sm text-body-sm text-ink-200 mb-2">{msg}</p>}
        {form && (
          <div className="border border-admin-border rounded-lg p-4 mb-4 grid grid-cols-1 md:grid-cols-2 gap-2">
            <input className={inputCls} placeholder="key (e.g. summer-26)" value={form.key} disabled={!!form._id} onChange={(e) => setForm({ ...form, key: e.target.value })} />
            <input className={inputCls} placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <input className={inputCls} type="date" value={d(form.startDate)} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
            <input className={inputCls} type="date" value={d(form.endDate)} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
            <input className={`${inputCls} md:col-span-2`} placeholder="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            <label className="flex items-center gap-2 font-body-sm text-body-sm text-ink-200"><input type="checkbox" checked={!!form.isDefault} onChange={(e) => setForm({ ...form, isDefault: e.target.checked })} />Default for new visitors</label>
            <div className="flex gap-2 justify-end"><Btn onClick={() => setForm(null)}>Cancel</Btn><Btn variant="primary" onClick={save}>Save</Btn></div>
          </div>
        )}
        <p className="font-body-sm text-body-sm text-ink-400 mb-2">{data.shared} shared FAQ{data.shared === 1 ? '' : 's'} are visible to every batch.</p>
        {data.batches.length === 0 ? <Empty>No batches — every FAQ is shared.</Empty> : (
          <ul className="divide-y divide-admin-border">
            {data.batches.map((b) => (
              <li key={b._id} className="py-3 flex items-center justify-between gap-3">
                <div>
                  <p className="font-body-sm text-body-sm text-ink-50">{b.name} <span className="text-ink-400">({b.key})</span></p>
                  <p className="font-label-mono text-label-mono text-ink-400">{b.faqCount} FAQs{b.startDate ? ` · ${d(b.startDate)} → ${d(b.endDate) || '…'}` : ''}</p>
                </div>
                <div className="flex gap-2 items-center">
                  {b.isDefault && <Pill tone="info">default</Pill>}
                  <Pill tone={b.status === 'active' ? 'good' : undefined}>{b.status}</Pill>
                  <Btn onClick={() => setForm(b)}>Edit</Btn>
                  <Btn onClick={() => setStatus(b, b.status === 'active' ? 'archived' : 'active')}>{b.status === 'active' ? 'Archive' : 'Restore'}</Btn>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <FaqMover batches={data.batches} onDone={load} setMsg={setMsg} />
    </div>
  );
}
