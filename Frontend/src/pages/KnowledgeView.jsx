import { useEffect, useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import { format } from 'date-fns';
import StudentLayout from '../components/StudentLayout';
import api from '../lib/axiosP2';

const KIND = { document: 'Document', webpage: 'Web page', transcript: 'Meeting transcript' };

export default function KnowledgeView() {
  const { id } = useParams();
  const { hash } = useLocation();
  const [src, setSrc] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api.get(`/knowledge/${id}`).then((r) => setSrc(r.data)).catch(() => setError('This source is not available.')); }, [id]);
  useEffect(() => {
    if (src && hash) document.getElementById(`chunk-${hash.slice(1)}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [src, hash]);
  const target = hash ? Number(hash.slice(1)) : null;

  return (
    <StudentLayout active="faq" title={src?.title || 'Knowledge source'} requireAuth={false}
      subtitle={src ? `${KIND[src.kind]} · added ${format(new Date(src.createdAt), 'd MMM yyyy')}` : ''}>
      {error && <p className="font-body-sm text-body-sm text-error">{error}</p>}
      {src?.url && <a href={src.url} target="_blank" rel="noreferrer noopener" className="font-body-sm text-body-sm text-primary hover:underline">Open original page ↗</a>}
      {src && (
        <article className="mt-4 bg-surface border border-ink-100 rounded-xl p-5 flex flex-col gap-3">
          {src.chunks.map((c) => (
            <p key={c.index} id={`chunk-${c.index}`}
              className={`font-body-md text-body-md text-ink-700 whitespace-pre-line rounded ${target === c.index ? 'bg-primary/10 ring-2 ring-primary/30 p-2' : ''}`}>
              {c.text}
            </p>
          ))}
        </article>
      )}
    </StudentLayout>
  );
}
