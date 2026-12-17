import { useState } from 'react';
import { Btn, inputCls } from './ui';

/** Modal form for creating / editing an FAQ. onSave(body) must return a promise. */
export default function FaqEditor({ initial = {}, title = 'FAQ', categories = [], onSave, onClose }) {
  const [form, setForm] = useState({
    question: initial.question || '',
    answer: initial.answer || '',
    category: initial.category || '',
    tags: (initial.tags || []).join(', '),
    freshnessTier: initial.freshnessTier || 'evergreen',
  });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true); setError('');
    try {
      await onSave({ ...form, tags: form.tags.split(',').map((t) => t.trim()).filter(Boolean) });
      onClose();
    } catch (err) {
      setError(err?.response?.data?.error || 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={onClose}>
      <form onSubmit={submit} onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl bg-admin-surface border border-admin-border rounded-xl p-5 flex flex-col gap-3">
        <h2 className="font-headline-md text-headline-md text-ink-50">{title}</h2>
        <input className={inputCls} placeholder="Question" value={form.question} onChange={set('question')} required />
        <textarea className={`${inputCls} min-h-[140px]`} placeholder="Answer" value={form.answer} onChange={set('answer')} required />
        <div className="grid grid-cols-2 gap-3">
          <input className={inputCls} placeholder="Category" list="faq-categories" value={form.category} onChange={set('category')} required />
          <datalist id="faq-categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
          <select className={inputCls} value={form.freshnessTier} onChange={set('freshnessTier')}>
            <option value="evergreen">Evergreen (review yearly)</option>
            <option value="seasonal">Seasonal (review quarterly)</option>
            <option value="volatile">Volatile (review monthly)</option>
          </select>
        </div>
        <input className={inputCls} placeholder="Tags, comma separated" value={form.tags} onChange={set('tags')} />
        {error && <p className="font-body-sm text-body-sm text-error">{error}</p>}
        <div className="flex gap-2 justify-end">
          <Btn type="button" onClick={onClose}>Cancel</Btn>
          <Btn type="submit" variant="primary" disabled={saving}>{saving ? 'Saving…' : 'Save'}</Btn>
        </div>
      </form>
    </div>
  );
}
