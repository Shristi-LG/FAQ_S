import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import StudentLayout from '../components/StudentLayout';
import ImageAttach from '../components/ImageAttach';
import api from '../lib/axiosP2';

const inputCls = 'w-full px-3 py-2 border border-ink-200 rounded-lg font-body-sm text-body-sm focus:outline-none focus:ring-2 focus:ring-primary/30';

function Field({ f, value, onChange }) {
  const common = { id: f.key, value: value ?? '', onChange: (e) => onChange(e.target.value), required: f.required, className: inputCls };
  if (f.type === 'textarea') return <textarea {...common} rows={4} />;
  if (f.type === 'select') return (
    <select {...common}><option value="">Choose…</option>{f.options.map((o) => <option key={o}>{o}</option>)}</select>
  );
  return <input {...common} type={f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : f.type === 'email' ? 'email' : 'text'} />;
}

export default function SupportNew() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [cats, setCats] = useState([]);
  const [key, setKey] = useState(params.get('category') || '');
  const [form, setForm] = useState({ subject: '', message: '' });
  const [values, setValues] = useState({});
  const [images, setImages] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { api.get('/support/categories').then((r) => setCats(r.data)).catch(() => {}); }, []);
  const cat = cats.find((c) => c.key === key);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const r = await api.post('/support', { categoryKey: key, ...form, values, attachments: images });
      navigate(`/support/${r.data._id}`);
    } catch (err) {
      setError(err?.response?.data?.error || 'Could not submit the ticket.');
      setBusy(false);
    }
  };

  return (
    <StudentLayout active="support" title="New support ticket">
      <form onSubmit={submit} className="bg-surface border border-ink-100 rounded-xl p-5 flex flex-col gap-4 max-w-2xl">
        <label className="flex flex-col gap-1">
          <span className="font-body-sm text-body-sm font-medium text-ink-700">Category</span>
          <select className={inputCls} value={key} onChange={(e) => { setKey(e.target.value); setValues({}); }} required>
            <option value="">Choose…</option>
            {cats.map((c) => <option key={c.key} value={c.key}>{c.name}</option>)}
          </select>
        </label>
        {cat?.guidance && (
          <div className="bg-primary/5 border border-primary/20 rounded-lg p-3 font-body-sm text-body-sm text-ink-700 whitespace-pre-line">
            <span className="material-symbols-outlined text-primary text-base align-middle mr-1">lightbulb</span>{cat.guidance}
            <Link to="/faq" className="block text-primary hover:underline mt-1">Search the FAQ first →</Link>
          </div>
        )}
        <label className="flex flex-col gap-1">
          <span className="font-body-sm text-body-sm font-medium text-ink-700">Subject</span>
          <input className={inputCls} value={form.subject} minLength={5} maxLength={200} required onChange={(e) => setForm({ ...form, subject: e.target.value })} />
        </label>
        {cat?.fields.map((f) => (
          <label key={f.key} htmlFor={f.key} className="flex flex-col gap-1">
            <span className="font-body-sm text-body-sm font-medium text-ink-700">{f.label}{f.required && <span className="text-error"> *</span>}</span>
            <Field f={f} value={values[f.key]} onChange={(v) => setValues({ ...values, [f.key]: v })} />
            {f.help && <span className="font-body-sm text-body-sm text-ink-400">{f.help}</span>}
          </label>
        ))}
        <label className="flex flex-col gap-1">
          <span className="font-body-sm text-body-sm font-medium text-ink-700">Describe the problem</span>
          <textarea className={inputCls} rows={5} value={form.message} minLength={10} maxLength={10000} required onChange={(e) => setForm({ ...form, message: e.target.value })} />
        </label>
        <ImageAttach urls={images} onChange={setImages} />
        {error && <p className="font-body-sm text-body-sm text-error">{error}</p>}
        <button disabled={busy || !key} className="self-end bg-primary text-white px-5 py-2 rounded-lg font-body-sm text-body-sm font-medium disabled:opacity-50">
          {busy ? 'Submitting…' : 'Submit ticket'}
        </button>
      </form>
    </StudentLayout>
  );
}
