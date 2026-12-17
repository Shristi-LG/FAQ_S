import { useEffect, useState } from 'react';
import api from '../../lib/axiosP2';
import { Card, Btn, Empty, Pill, errMsg, inputCls } from './ui';

const blank = (kind) => ({ kind, title: '', description: '', actionLabel: '', actionUrl: '', icon: kind === 'step' ? 'check_circle' : 'description', batch: '', order: 10, active: true });

export default function Onboarding() {
  const [items, setItems] = useState([]);
  const [batches, setBatches] = useState([]);
  const [form, setForm] = useState(null);
  const [msg, setMsg] = useState('');
  const load = () => api.get('/admin/onboarding').then((r) => setItems(r.data)).catch((e) => setMsg(errMsg(e)));
  useEffect(() => { load(); api.get('/admin/batches').then((r) => setBatches(r.data.batches)).catch(() => {}); }, []);

  const save = async () => {
    const body = { kind: form.kind, title: form.title, description: form.description, actionLabel: form.actionLabel, actionUrl: form.actionUrl, icon: form.icon, order: Number(form.order) || 0, active: form.active, batch: form.batch?._id || form.batch || null };
    try {
      if (form._id) await api.put(`/admin/onboarding/${form._id}`, body); else await api.post('/admin/onboarding', body);
      setForm(null); setMsg('Saved.'); load();
    } catch (e) { setMsg(errMsg(e)); }
  };
  const remove = async (i) => { if (window.confirm(`Delete "${i.title}"?`)) { await api.delete(`/admin/onboarding/${i._id}`); load(); } };

  const section = (kind, title) => (
    <Card title={title} actions={<Btn variant="primary" onClick={() => setForm(blank(kind))}>Add</Btn>}>
      {items.filter((i) => i.kind === kind).length === 0 ? <Empty>None yet.</Empty> : (
        <ul className="divide-y divide-admin-border">
          {items.filter((i) => i.kind === kind).map((i) => (
            <li key={i._id} className="py-2 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <span className="material-symbols-outlined text-ink-400">{i.icon}</span>
                <span className="font-body-sm text-body-sm text-ink-50 truncate">{i.order}. {i.title}</span>
                {i.batch && <Pill tone="info">{i.batch.name}</Pill>}
                {!i.active && <Pill>hidden</Pill>}
              </div>
              <div className="flex gap-2"><Btn onClick={() => setForm(i)}>Edit</Btn><Btn variant="danger" onClick={() => remove(i)}>Delete</Btn></div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );

  return (
    <div className="flex flex-col gap-4">
      {msg && <p className="font-body-sm text-body-sm text-ink-200">{msg}</p>}
      {form && (
        <Card title={form._id ? 'Edit' : `New ${form.kind}`}>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            <input className={inputCls} placeholder="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            <input className={inputCls} placeholder="Material icon" value={form.icon} onChange={(e) => setForm({ ...form, icon: e.target.value })} />
            <textarea className={`${inputCls} md:col-span-2 min-h-[70px]`} placeholder="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            <input className={inputCls} placeholder="Link: /faq or https://…" value={form.actionUrl} onChange={(e) => setForm({ ...form, actionUrl: e.target.value })} />
            <input className={inputCls} placeholder="Link label" value={form.actionLabel} onChange={(e) => setForm({ ...form, actionLabel: e.target.value })} />
            <select className={inputCls} value={form.batch?._id || form.batch || ''} onChange={(e) => setForm({ ...form, batch: e.target.value })}>
              <option value="">Everyone</option>{batches.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}
            </select>
            <div className="flex gap-2 items-center">
              <input className={`${inputCls} w-24`} type="number" value={form.order} onChange={(e) => setForm({ ...form, order: e.target.value })} />
              <label className="flex items-center gap-1 font-body-sm text-body-sm text-ink-200"><input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />Visible</label>
            </div>
          </div>
          <div className="flex gap-2 mt-3"><Btn variant="primary" onClick={save}>Save</Btn><Btn onClick={() => setForm(null)}>Cancel</Btn></div>
        </Card>
      )}
      {section('step', 'Welcome checklist')}
      {section('resource', 'Welcome resources')}
    </div>
  );
}
