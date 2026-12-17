import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { hasMarkedHelpful, markHelpful as recordHelpful } from '../lib/helpful';
import TopNavBar from '../components/TopNavBar';
import api from '../lib/axiosP2';
import ReportButton from '../components/ReportButton';
import FreshnessBadge from '../components/FreshnessBadge';
import FreshnessVote from '../components/FreshnessVote';
import useAuthStore from '../store/authStore';

export default function FaqDetail() {
  const { id } = useParams();
  const [faq, setFaq] = useState(null);
  const [related, setRelated] = useState([]);
  const [error, setError] = useState('');
  const [helpful, setHelpful] = useState(false);
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  const { user, checkAuth } = useAuthStore();

  useEffect(() => { checkAuth(); }, [checkAuth]);
  useEffect(() => {
    if (!user) return;
    api.get('/community/bookmarks/ids').then((r) => setSaved(r.data.includes(`faq:${id}`))).catch(() => {});
  }, [user, id]);

  const toggleSave = async () => {
    setSaved((s) => !s);
    const r = await api.post('/community/bookmarks', { targetType: 'faq', targetId: id }).catch(() => null);
    if (r) setSaved(r.data.bookmarked);
  };

  useEffect(() => {
    setFaq(null); setError(''); setHelpful(hasMarkedHelpful(id));
    api.get(`/faqs/${id}`).then((r) => setFaq(r.data)).catch(() => setError('This FAQ could not be found.'));
    api.get(`/faqs/${id}/related`).then((r) => setRelated(r.data)).catch(() => setRelated([]));
  }, [id]);

  const markHelpful = async () => {
    if (helpful) return;
    setHelpful(true);
    const updated = await recordHelpful(id);
    if (updated) setFaq(updated);
  };

  const share = async () => {
    await navigator.clipboard?.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="min-h-screen flex flex-col">
      <TopNavBar active="faq" />
      <main className="flex-1 w-full max-w-content-max-width mx-auto px-4 md:px-8 py-10 pb-24">
        <Link to="/faq" className="font-body-sm text-body-sm text-primary hover:underline flex items-center gap-1 mb-6">
          <span className="material-symbols-outlined text-base">arrow_back</span> All FAQs
        </Link>
        {error && <p className="font-body-md text-body-md text-error">{error}</p>}
        {!faq && !error && <div className="h-40 bg-ink-50 rounded-xl animate-pulse" />}
        {faq && (
          <article className="bg-surface border border-ink-100 rounded-xl p-6">
            <p className="font-label-mono text-label-mono text-primary uppercase mb-2">{faq.displayNumber} · {faq.category}</p>
            <h1 className="font-headline-md text-headline-md text-ink-900 mb-2">{faq.question}</h1>
            <div className="mb-4"><FreshnessBadge faq={faq} /></div>
            <p className="font-body-md text-body-md text-ink-700 whitespace-pre-line">{faq.answer}</p>
            <div className="mt-6 flex items-center gap-3 flex-wrap">
              <button onClick={markHelpful} disabled={helpful}
                className="px-3 py-1.5 rounded-lg border border-ink-200 font-body-sm text-body-sm text-ink-700 hover:border-primary hover:text-primary disabled:text-conf-high disabled:border-conf-high/40 flex items-center gap-1">
                <span className="material-symbols-outlined text-base">thumb_up</span>
                {helpful ? 'Thanks!' : 'This answered my question'}
              </button>
              <button onClick={share} className="px-3 py-1.5 rounded-lg border border-ink-200 font-body-sm text-body-sm text-ink-700 hover:border-primary hover:text-primary flex items-center gap-1">
                <span className="material-symbols-outlined text-base">link</span>{copied ? 'Link copied' : 'Copy link'}
              </button>
              {user && (
                <button onClick={toggleSave} className={`px-3 py-1.5 rounded-lg border font-body-sm text-body-sm flex items-center gap-1 ${saved ? 'border-primary text-primary' : 'border-ink-200 text-ink-700 hover:border-primary hover:text-primary'}`}>
                  <span className="material-symbols-outlined text-base" style={{ fontVariationSettings: saved ? "'FILL' 1" : "'FILL' 0" }}>bookmark</span>{saved ? 'Saved' : 'Save'}
                </button>
              )}
              {user && <ReportButton targetType="faq" targetId={id} label="Outdated?" defaultReason="outdated" />}
              {faq.helpfulCount > 0 && <span className="font-label-mono text-label-mono text-ink-400">{faq.helpfulCount} found this helpful</span>}
            </div>
          </article>
        )}
        {faq?.reviewStatus === 'pending_review' && user && (
          <div className="mt-4 bg-status-discuss/5 border border-status-discuss/30 rounded-xl p-4">
            <FreshnessVote faqId={faq._id} />
          </div>
        )}
        {related.length > 0 && (
          <section className="mt-10">
            <h2 className="font-label-mono text-label-mono text-ink-400 uppercase mb-3">Related questions</h2>
            <ul className="flex flex-col gap-2">
              {related.map((r) => (
                <li key={r.id}>
                  <Link to={r.url} className="block p-4 bg-surface border border-ink-100 rounded-xl hover:border-primary transition-colors">
                    <span className="font-label-mono text-label-mono text-ink-400">{r.displayNumber} · {r.category}</span>
                    <span className="block font-body-md text-body-md text-ink-900 mt-1">{r.title}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </div>
  );
}
