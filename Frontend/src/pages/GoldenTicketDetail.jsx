import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { format } from 'date-fns';
import StudentLayout from '../components/StudentLayout';
import api from '../lib/axiosP2';

export default function GoldenTicketDetail() {
  const { id } = useParams();
  const [t, setT] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api.get(`/golden/${id}`).then((r) => setT(r.data)).catch(() => setError('Ticket not found.')); }, [id]);

  return (
    <StudentLayout active="golden">
      <Link to="/golden" className="font-body-sm text-body-sm text-primary hover:underline">← Golden Ticket</Link>
      {error && <p className="text-error mt-4">{error}</p>}
      {t && (
        <article className="mt-4 bg-surface border border-ink-100 rounded-xl p-6">
          <p className="font-label-mono text-label-mono uppercase text-status-discuss">{t.status}{t.position ? ` · #${t.position} in queue` : ''} · {t.spSpent} SP</p>
          <h1 className="font-headline-md text-headline-md text-ink-900 mt-2">{t.title}</h1>
          <p className="font-label-mono text-label-mono text-ink-400 mt-1">Submitted {format(new Date(t.createdAt), 'PPp')}</p>
          <p className="font-body-md text-body-md text-ink-700 whitespace-pre-line mt-4">{t.description}</p>
          {t.status !== 'open' && (
            <div className={`mt-6 p-4 rounded-lg border ${t.status === 'resolved' ? 'border-conf-high/40 bg-conf-high/5' : 'border-error/40 bg-error-container/40'}`}>
              <p className="font-label-mono text-label-mono uppercase mb-1">{t.status === 'resolved' ? 'Resolved' : 'Declined'} · {format(new Date(t.resolvedAt), 'PPp')}</p>
              <p className="font-body-sm text-body-sm text-ink-900 whitespace-pre-line">{t.resolutionNote || 'No note left.'}</p>
            </div>
          )}
        </article>
      )}
    </StudentLayout>
  );
}
