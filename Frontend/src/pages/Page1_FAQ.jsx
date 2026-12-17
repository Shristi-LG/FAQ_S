import { useState, useEffect } from 'react';
import TopNavBar from '../components/TopNavBar';
import SearchBar from '../components/SearchBar';
import AccordionCard from '../components/AccordionCard';
import ChatbotWidget from '../components/ChatbotWidget';
import { Link } from 'react-router-dom';
import api from '../lib/axios';
import useHybridSearch from '../hooks/useHybridSearch';
import ReportMissingFaq from '../components/ReportMissingFaq';
import FreshnessBadge from '../components/FreshnessBadge';
import BatchPicker from '../components/BatchPicker';
import useBatch from '../store/batchStore';

export default function Page1_FAQ() {
  const [faqs, setFaqs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [targetFaqId, setTargetFaqId] = useState('');

  const batch = useBatch((st) => st.current);
  useEffect(() => {
    const fetchFaqs = async () => {
      try {
        const response = await api.get('/faqs', { params: { batch: batch || undefined } });
        setFaqs(response.data);
      } catch (error) {
        console.error('Error fetching FAQs:', error);
      } finally {
        setLoading(false);
      }
    };
    fetchFaqs();
  }, [batch]);

  const searchTerms = searchQuery
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  const isSearching = searchTerms.length > 0;
  // Server-side hybrid (keyword + semantic) search; falls back to a local
  // substring filter if the search API is unreachable.
  const remote = useHybridSearch(searchQuery);
  const localResults = isSearching
    ? faqs.filter((faq) => {
        const searchableText = [faq.displayNumber, faq.question, faq.answer, faq.category].join(' ').toLowerCase();
        return searchTerms.every((term) => searchableText.includes(term));
      }).map((faq) => ({ type: 'faq', id: faq._id, title: faq.question, body: faq.answer, category: faq.category, displayNumber: faq.displayNumber, url: `/faq/${faq._id}` }))
    : [];
  const searchResults = remote.error ? localResults : remote.results;

  const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const highlightMatches = (text) => {
    if (!text || !isSearching) return text;

    const pattern = searchTerms.map(escapeRegExp).join('|');
    const regex = new RegExp(`(${pattern})`, 'gi');

    return text.split(regex).map((part, index) => {
      const isMatch = searchTerms.some((term) => part.toLowerCase() === term);
      return isMatch ? (
        <mark key={`${part}-${index}`} className="bg-yellow-200 text-ink-900 rounded px-1">
          {part}
        </mark>
      ) : (
        part
      );
    });
  };

  const getMatchSnippet = (faq) => {
    const fields = [faq.question, faq.answer, faq.category].filter(Boolean);
    const matchingField = fields.find((field) =>
      searchTerms.some((term) => field.toLowerCase().includes(term))
    );

    if (!matchingField) return faq.question;

    const lowerField = matchingField.toLowerCase();
    const firstMatchIndex = searchTerms
      .map((term) => lowerField.indexOf(term))
      .filter((index) => index >= 0)
      .sort((a, b) => a - b)[0];
    const start = Math.max(firstMatchIndex - 70, 0);
    const end = Math.min(firstMatchIndex + 150, matchingField.length);
    const prefix = start > 0 ? '...' : '';
    const suffix = end < matchingField.length ? '...' : '';

    return `${prefix}${matchingField.slice(start, end)}${suffix}`;
  };

  const jumpToFaq = (faqId) => {
    setTargetFaqId(faqId);

    requestAnimationFrame(() => {
      document.getElementById(faqId)?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    });
  };

  // Group FAQs by category and sort by moduleNumber
  const groupedFaqs = faqs.reduce((acc, faq) => {
    if (!acc[faq.category]) {
      acc[faq.category] = [];
    }
    acc[faq.category].push(faq);
    return acc;
  }, {});

  // Sort categories by moduleNumber and sort questions within each category numerically
  const sortedGroupedFaqs = Object.entries(groupedFaqs)
    .sort(([, a], [, b]) => {
      const moduleA = a[0]?.moduleNumber || 0;
      const moduleB = b[0]?.moduleNumber || 0;
      return moduleA - moduleB;
    })
    .reduce((acc, [category, faqsInCategory]) => {
      // Sort questions by displayNumber (e.g., "13.1", "13.2", "13.10")
      acc[category] = faqsInCategory.sort((a, b) => {
        const [moduleA, qNumA] = (a.displayNumber || '0.0').split('.').map(Number);
        const [moduleB, qNumB] = (b.displayNumber || '0.0').split('.').map(Number);
        
        // First compare module numbers (shouldn't differ within a category, but just in case)
        if (moduleA !== moduleB) return moduleA - moduleB;
        
        // Then compare question numbers numerically
        return qNumA - qNumB;
      });
      return acc;
    }, {});

  return (
    <div className="font-body-md text-body-md min-h-screen flex flex-col">
      <TopNavBar active="faq" />
      <main className="flex-1 w-full max-w-content-max-width mx-auto px-4 md:px-8 py-12 pb-32">
          {/* Hero / Search Section */}
          <section className="mb-12 text-center">
            <h1 className="font-display-lg text-display-lg text-ink-900 mb-4">Find your answer.</h1>
            <p className="font-body-lg text-body-lg text-ink-700 mb-8 max-w-xl mx-auto">
              Search the public knowledge base for immediate answers to common technical inquiries.
            </p>
            
            <BatchPicker className="mb-4" />
            <SearchBar value={searchQuery} onChange={setSearchQuery} />
            {isSearching && (
              <div className="mt-4 max-w-2xl mx-auto text-left">
                <p className="mb-2 font-body-sm text-body-sm text-ink-500">
                  {remote.loading ? 'Searching…' : `${searchResults.length} match${searchResults.length === 1 ? '' : 'es'} found for "${searchQuery.trim()}"`}
                  {remote.semantic && !remote.loading && <span className="text-ink-400"> · semantic search on</span>}
                </p>
                {searchResults.length > 0 ? (
                  <div className="max-h-96 overflow-y-auto rounded-lg border border-ink-100 bg-surface shadow-sm divide-y divide-ink-100">
                    {searchResults.map((r) => (
                      <div key={`${r.type}-${r.id}`} className="flex items-start gap-2 px-4 py-3 hover:bg-ink-50 transition-colors">
                        <button
                          type="button"
                          onClick={() => {
                            if (remote.searchId) api.post(`/search/${remote.searchId}/click`, { id: r.id, type: r.type }).catch(() => {});
                            if (r.type === 'faq') jumpToFaq(r.id); else window.location.assign(r.url);
                          }}
                          className="block flex-1 text-left"
                        >
                          <span className="block font-label-mono text-label-mono text-primary mb-1">
                            {r.type === 'faq' ? `${r.displayNumber} · ${r.category}` : r.type === 'community' ? 'Community answer' : r.category || 'Knowledge base'}
                            {r.semanticScore > 0 && <span className="text-ink-400"> · {Math.round(r.semanticScore * 100)}% match</span>}
                          </span>
                          <span className="block font-body-md text-body-md font-medium text-ink-900">
                            {highlightMatches(r.title)}
                          </span>
                          <span className="block mt-1 font-body-sm text-body-sm text-ink-600 line-clamp-2">
                            {highlightMatches(getMatchSnippet({ question: r.title, answer: r.body, category: r.category }))}
                          </span>
                        </button>
                        {r.type === 'faq' && (
                          <Link to={r.url} title="Open FAQ page" className="text-ink-400 hover:text-primary">
                            <span className="material-symbols-outlined text-lg">open_in_new</span>
                          </Link>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-lg border border-ink-100 bg-surface px-4 py-3 font-body-sm text-body-sm text-ink-500">
                    {remote.loading ? 'Searching…' : 'No FAQ matches found.'}
                    {!remote.loading && <ReportMissingFaq key={searchQuery.trim()} query={searchQuery.trim()} />}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Content Area (Accordion Cards) */}
          <div className="mb-6">
            <h2 className="font-headline-md text-headline-md font-black uppercase tracking-wide text-ink-800">Contents</h2>
          </div>

          <div className="space-y-6">
            {loading ? (
              <div className="text-center py-10 text-ink-500">Loading FAQs...</div>
            ) : Object.keys(sortedGroupedFaqs).length === 0 ? (
              <div className="text-center py-10 text-ink-500">No FAQs found.</div>
            ) : (
              Object.entries(sortedGroupedFaqs).map(([category, categoryFaqs]) => (
                <div key={category} className="mb-10">
                  <h3 className="font-body-lg text-body-lg font-bold text-ink-900 mb-4 flex items-center gap-2" id={categoryFaqs[0].category}>
                    <span className="w-1 h-6 bg-primary rounded-r-sm"></span>
                    {categoryFaqs[0]?.moduleNumber}. {category}
                  </h3>
                  <div className="space-y-3 pl-3">
                    {categoryFaqs.map((faq) => (
                      <AccordionCard 
                        key={faq._id}
                        id={faq._id}
                        title={`${faq.displayNumber} ${faq.question}`}
                        content={faq.answer}
                        shouldOpen={targetFaqId === faq._id}
                        helpfulCount={faq.helpfulCount > 0 ? faq.helpfulCount : null}
                        isVerified={faq.resolvedViaEscalation}
                        note={faq.peerFootnote?.approvedByAdmin ? faq.peerFootnote.text : null}
                        sectionId={faq.sectionId}
                        badge={faq.reviewStatus && faq.reviewStatus !== 'ok' ? <FreshnessBadge faq={faq} /> : null}
                      />
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
      </main>
      <ChatbotWidget />
    </div>
  );
}
