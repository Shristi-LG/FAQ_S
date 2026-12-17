import { useCallback, useEffect, useState } from 'react';
import api from '../../lib/axiosP2';
import { Card, Btn, Empty, Pill, inputCls, errMsg } from './ui';
import FaqEditor from './FaqEditor';

export default function FaqManager() {
  const [data, setData] = useState({ items: [], total: 0, pages: 1, categories: [] });
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(null); // null | {} (new) | faq
  const [msg, setMsg] = useState('');

  const load = useCallback(() => {
    api.get('/admin/faqs', { params: { search: search || undefined, category: category || undefined, page } })
      .then((r) => setData(r.data)).catch((e) => setMsg(errMsg(e)));
  }, [search, category, page]);
  useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t); }, [load]);

  const save = async (body) => {
    if (editing?._id) await api.patch(`/admin/faqs/${editing._id}`, body);
    else await api.post('/admin/faqs', body);
    setMsg(editing?._id ? 'FAQ updated.' : 'FAQ created.');
    load();
  };
  const remove = async (faq) => {
    if (!window.confirm(`Delete FAQ ${faq.displayNumber}?`)) return;
    await api.delete(`/admin/faqs/${faq._id}`).catch((e) => setMsg(errMsg(e)));
    load();
  };
  const togglePopular = async (faq) => {
    await api.patch(`/admin/faqs/${faq._id}`, { popularBadge: !faq.popularBadge });
    load();
  };

  return (
    <Card title={`FAQs (${data.total})`} actions={<Btn variant="primary" onClick={() => setEditing({})}>+ New FAQ</Btn>}>
      <div className="flex gap-3 mb-4 flex-wrap">
        <input className={`${inputCls} flex-1 min-w-[200px]`} placeholder="Search question or answer…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        <select className={`${inputCls} max-w-[240px]`} value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); }}>
          <option value="">All categories</option>
          {data.categories.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>
      {msg && <p className="font-body-sm text-body-sm text-conf-high mb-3">{msg}</p>}
      {data.items.length === 0 ? <Empty>No FAQs match.</Empty> : (
        <ul className="flex flex-col divide-y divide-admin-border">
          {data.items.map((f) => (
            <li key={f._id} className="py-3 flex items-start gap-3">
              <span className="font-label-mono text-label-mono text-ink-400 w-12 shrink-0 pt-1">{f.displayNumber}</span>
              <div className="flex-1 min-w-0">
                <p className="font-body-sm text-body-sm text-ink-50">{f.question}</p>
                <p className="font-body-sm text-body-sm text-ink-400 line-clamp-1">{f.answer}</p>
                <div className="flex gap-2 mt-1 flex-wrap">
                  <Pill>{f.category}</Pill>
                  {f.popularBadge && <Pill tone="warn">🔥 popular</Pill>}
                  {f.reviewStatus && f.reviewStatus !== 'ok' && <Pill tone="warn">{f.reviewStatus.replace('_', ' ')}</Pill>}
                  {f.helpfulCount > 0 && <Pill tone="good">{f.helpfulCount} helpful</Pill>}
                </div>
              </div>
              <div className="flex gap-1 shrink-0">
                <Btn onClick={() => togglePopular(f)} title="Toggle popular badge">🔥</Btn>
                <Btn onClick={() => setEditing(f)}>Edit</Btn>
                <Btn variant="danger" onClick={() => remove(f)}>Delete</Btn>
              </div>
            </li>
          ))}
        </ul>
      )}
      {data.pages > 1 && (
        <div className="flex justify-between items-center mt-4">
          <Btn disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>← Previous</Btn>
          <span className="font-label-mono text-label-mono text-ink-400">Page {page} of {data.pages}</span>
          <Btn disabled={page >= data.pages} onClick={() => setPage((p) => p + 1)}>Next →</Btn>
        </div>
      )}
      {editing && (
        <FaqEditor initial={editing} title={editing._id ? `Edit FAQ ${editing.displayNumber}` : 'New FAQ'}
          categories={data.categories} onSave={save} onClose={() => setEditing(null)} />
      )}
    </Card>
  );
}
