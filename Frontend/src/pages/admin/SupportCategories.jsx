import { useEffect, useState } from 'react';
import api from '../../lib/axiosP2';
import { Card, Btn, Pill, errMsg, inputCls } from './ui';

const TYPES = ['text', 'textarea', 'select', 'date', 'email', 'number'];
const blank = { key: '', name: '', description: '', guidance: '', icon: 'help', fields: [], active: true, order: 10 };

function Editor({ initial, onSaved, onCancel }) {
  const [c, setC] = useState(initial);
  const [msg, setMsg] = useState('');
  const set = (k, v) => setC((x) => ({ ...x, [k]: v }));
  const setField = (i, k, v) => set('fields', c.fields.map((f, j) => (j === i ? { ...f, [k]: v } : f)));
  const save = async () => {
    const body = { key: c.key, name: c.name, description: c.description, guidance: c.guidance, icon: c.icon, active: c.active, order: Number(c.order) || 0,
      fields: c.fields.map((f) => ({ key: f.key, label: f.label, type: f.type, required: !!f.required, help: f.help || '', options: f.type === 'select' ? (Array.isArray(f.options) ? f.options : String(f.options || '').split(',').map((s) => s.trim()).filter(Boolean)) : [] })) };
    try {
      if (c._id) await api.put(`/admin/support-categories/${c._id}`, body); else await api.post('/admin/support-categories', body);
      onSaved();
    } catch (e) { setMsg(errMsg(e)); }
  };
  return (
    <div className="flex flex-col gap-2 border border-admin-border rounded-lg p-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        <input className={inputCls} placeholder="key (e.g. hostel)" value={c.key} disabled={!!c._id} onChange={(e) => set('key', e.target.value)} />
        <input className={inputCls} placeholder="Name" value={c.name} onChange={(e) => set('name', e.target.value)} />
        <input className={inputCls} placeholder="Material icon" value={c.icon} onChange={(e) => set('icon', e.target.value)} />
        <input className={inputCls} type="number" placeholder="Order" value={c.order} onChange={(e) => set('order', e.target.value)} />
      </div>
      <input className={inputCls} placeholder="Short description" value={c.description} onChange={(e) => set('description', e.target.value)} />
      <textarea className={`${inputCls} min-h-[70px]`} placeholder="Guidance shown before the form" value={c.guidance} onChange={(e) => set('guidance', e.target.value)} />
      <p className="font-label-mono text-label-mono text-ink-400 uppercase mt-2">Form fields</p>
      {c.fields.map((f, i) => (
        <div key={i} className="grid grid-cols-2 md:grid-cols-6 gap-2 items-center">
          <input className={inputCls} placeholder="key" value={f.key} onChange={(e) => setField(i, 'key', e.target.value)} />
          <input className={`${inputCls} md:col-span-2`} placeholder="Label" value={f.label} onChange={(e) => setField(i, 'label', e.target.value)} />
          <select className={inputCls} value={f.type} onChange={(e) => setField(i, 'type', e.target.value)}>{TYPES.map((t) => <option key={t}>{t}</option>)}</select>
          {f.type === 'select'
            ? <input className={inputCls} placeholder="Options, comma separated" value={Array.isArray(f.options) ? f.options.join(', ') : f.options} onChange={(e) => setField(i, 'options', e.target.value)} />
            : <input className={inputCls} placeholder="Help text" value={f.help || ''} onChange={(e) => setField(i, 'help', e.target.value)} />}
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1 text-ink-200 text-xs"><input type="checkbox" checked={!!f.required} onChange={(e) => setField(i, 'required', e.target.checked)} />required</label>
            <button className="text-error text-xs" onClick={() => set('fields', c.fields.filter((_, j) => j !== i))}>remove</button>
          </div>
        </div>
      ))}
      <Btn onClick={() => set('fields', [...c.fields, { key: '', label: '', type: 'text', required: false, options: [] }])}>+ Add field</Btn>
      <div className="flex gap-2 items-center mt-2">
        <Btn variant="primary" onClick={save}>Save</Btn>
        <Btn onClick={onCancel}>Cancel</Btn>
        {msg && <span className="text-error font-body-sm text-body-sm">{msg}</span>}
      </div>
    </div>
  );
}

export default function SupportCategories() {
  const [cats, setCats] = useState([]);
  const [editing, setEditing] = useState(null);
  const load = () => api.get('/admin/support-categories').then((r) => setCats(r.data)).catch(() => {});
  useEffect(() => { load(); }, []);
  const toggle = async (c) => { await api.put(`/admin/support-categories/${c._id}`, { active: !c.active }); load(); };

  return (
    <Card title="Support categories" actions={<Btn variant="primary" onClick={() => setEditing(blank)}>New category</Btn>}>
      {editing && <div className="mb-4"><Editor initial={editing} onSaved={() => { setEditing(null); load(); }} onCancel={() => setEditing(null)} /></div>}
      <ul className="divide-y divide-admin-border">
        {cats.map((c) => (
          <li key={c._id} className="py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="material-symbols-outlined text-ink-400">{c.icon}</span>
              <div>
                <p className="font-body-sm text-body-sm text-ink-50">{c.name} <span className="text-ink-400">({c.key})</span></p>
                <p className="font-label-mono text-label-mono text-ink-400">{c.fields.length} field{c.fields.length === 1 ? '' : 's'}</p>
              </div>
            </div>
            <div className="flex gap-2">
              <Pill tone={c.active ? 'good' : undefined}>{c.active ? 'active' : 'hidden'}</Pill>
              <Btn onClick={() => setEditing(c)}>Edit</Btn>
              <Btn onClick={() => toggle(c)}>{c.active ? 'Hide' : 'Show'}</Btn>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}
