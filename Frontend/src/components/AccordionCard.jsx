import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { hasMarkedHelpful, markHelpful } from '../lib/helpful';

export default function AccordionCard({ id, title, content, helpfulCount, isVerified, note, shouldOpen = false, badge = null }) {
  const [expanded, setExpanded] = useState(false);
  const [voted, setVoted] = useState(() => hasMarkedHelpful(id));
  const [added, setAdded] = useState(0); // this browser's vote, shown until the list is refetched
  const count = (helpfulCount || 0) + added;

  const onHelpful = async (e) => {
    e.stopPropagation();
    if (voted) return;
    setVoted(true);
    setAdded(1);
    await markHelpful(id);
  };

  useEffect(() => {
    if (shouldOpen) {
      setExpanded(true);
    }
  }, [shouldOpen]);

  return (
    <div 
      id={id}
      className={`bg-surface border rounded-lg transition-colors cursor-pointer ${expanded ? 'border-primary border-l-4 shadow-sm' : 'border-ink-200 hover:border-primary'}`}
      onClick={() => setExpanded(!expanded)}
    >
      <div className={`accordion-header flex justify-between items-center p-4 ${expanded ? 'expanded' : ''}`}>
        <div className="flex flex-col gap-1">
          <h4 className="font-body-md text-body-md font-medium text-ink-900">{title}</h4>
          {badge}
        </div>
        <span className={`material-symbols-outlined transition-transform duration-200 ${expanded ? 'text-primary rotate-180' : 'text-ink-400'}`}>
          expand_more
        </span>
      </div>
      
      {expanded && (
        <div className="accordion-content expanded p-4 pt-0 text-ink-700 font-body-md text-body-md border-t border-ink-100">
          <p className="whitespace-pre-line">{content}</p>
          
          <div className="mt-4 flex flex-wrap justify-between items-center gap-2">
            <span className="font-label-mono text-label-mono text-ink-400">
              {count > 0 ? `Helpful for ${count} ${count === 1 ? 'user' : 'users'}` : ''}
            </span>
            <div className="flex items-center gap-4">
              <Link to={`/faq/${id}`} onClick={(e) => e.stopPropagation()} className="text-ink-500 font-body-sm text-body-sm hover:text-primary hover:underline">
                Open page
              </Link>
              <button type="button" disabled={voted} onClick={onHelpful}
                className="text-primary font-body-sm text-body-sm font-medium hover:underline disabled:text-ink-400 disabled:no-underline">
                {voted ? 'Thanks!' : 'This answered my question'}
              </button>
            </div>
          </div>

          {isVerified && (
            <div className="mt-4 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-status-resolved"></span>
              <span className="font-label-mono text-label-mono text-ink-700 uppercase">Verified Solution</span>
            </div>
          )}

          {note && (
            <div className="mt-4 bg-blue-100 p-3 rounded text-sm text-blue-600 font-medium">
              Note: {note}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
