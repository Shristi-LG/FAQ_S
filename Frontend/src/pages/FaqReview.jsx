import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import StudentLayout from '../components/StudentLayout';
import FreshnessVote from '../components/FreshnessVote';
import api from '../lib/axiosP2';

export default function FaqReview() {
  const [items, setItems] = useState(null);
  useEffect(() => { api.get('/freshness/queue').then((r) => setItems(r.data)).catch(() => setItems([])); }, []);

  return (
    <StudentLayout active="review" title="Review FAQs" subtitle="These answers are due for a check. Vote to keep the FAQ accurate.">
      {!items ? <div className="h-32 bg-ink-50 rounded-xl animate-pulse" /> : items.length === 0 ? (
        <p className="text-center py-16 font-body-sm text-body-sm text-ink-400">Nothing to review right now. 🎉</p>
      ) : (
        <ul className="flex flex-col gap-4">
          {items.map((f) => (
            <li key={f._id} className="bg-surface border border-ink-100 rounded-xl p-5">
              <p className="font-label-mono text-label-mono text-primary uppercase">{f.displayNumber} · {f.category}</p>
              <Link to={`/faq/${f._id}`} className="block font-body-md text-body-md font-medium text-ink-900 mt-1 hover:text-primary">{f.question}</Link>
              <p className="font-body-sm text-body-sm text-ink-700 whitespace-pre-line mt-2 line-clamp-6">{f.answer}</p>
              <p className="font-label-mono text-label-mono text-status-discuss mt-2">{f.flagReason}</p>
              <div className="mt-3 border-t border-ink-100 pt-3">
                <FreshnessVote faqId={f._id} initialVote={f.myVote} tally={f.tally} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </StudentLayout>
  );
}
