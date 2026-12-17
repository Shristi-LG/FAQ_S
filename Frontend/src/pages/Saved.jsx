import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatDistanceToNow } from 'date-fns';
import StudentLayout from '../components/StudentLayout';
import api from '../lib/axiosP2';

export default function Saved() {
  const [items, setItems] = useState(null);
  useEffect(() => { api.get('/community/bookmarks').then((r) => setItems(r.data)).catch(() => setItems([])); }, []);

  const unsave = async (b) => {
    setItems((list) => list.filter((x) => x._id !== b._id));
    await api.post('/community/bookmarks', { targetType: b.targetType, targetId: b.item._id }).catch(() => {});
  };

  return (
    <StudentLayout active="saved" title="Saved" subtitle="FAQs and questions you bookmarked.">
      {!items ? <div className="h-32 bg-ink-50 rounded-xl animate-pulse" /> : items.length === 0 ? (
        <p className="text-center py-16 font-body-sm text-body-sm text-ink-400">Nothing saved yet. Use the bookmark button on an FAQ or a forum question.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((b) => (
            <li key={b._id} className="flex items-start gap-3 p-4 bg-surface border border-ink-100 rounded-xl">
              <span className="material-symbols-outlined text-primary">{b.targetType === 'faq' ? 'quiz' : 'forum'}</span>
              <Link to={b.targetType === 'faq' ? `/faq/${b.item._id}` : `/forum/q/${b.item._id}`} className="flex-1 min-w-0">
                <p className="font-body-md text-body-md text-ink-900 font-medium">{b.item.question || b.item.title}</p>
                <p className="font-body-sm text-body-sm text-ink-400 line-clamp-2">{b.item.answer || 'Not answered yet'}</p>
                <p className="font-label-mono text-label-mono text-ink-400 mt-1">saved {formatDistanceToNow(new Date(b.savedAt), { addSuffix: true })}</p>
              </Link>
              <button onClick={() => unsave(b)} title="Remove" className="material-symbols-outlined text-ink-400 hover:text-error">bookmark_remove</button>
            </li>
          ))}
        </ul>
      )}
    </StudentLayout>
  );
}
