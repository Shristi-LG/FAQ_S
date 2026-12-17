import { format } from 'date-fns';

/** "Verified <date>" or "Under review" chip for an FAQ. */
export default function FreshnessBadge({ faq }) {
  if (!faq) return null;
  if (faq.reviewStatus === 'pending_review' || faq.reviewStatus === 'escalated') {
    return (
      <span title={faq.flagReason || 'This answer is being checked for accuracy.'}
        className="inline-flex items-center gap-1 font-label-mono text-label-mono text-status-discuss bg-status-discuss/10 border border-status-discuss/30 px-2 py-0.5 rounded-full">
        <span className="material-symbols-outlined text-sm">history</span>Under review
      </span>
    );
  }
  if (!faq.lastVerifiedAt) return null;
  return (
    <span title={`Tier: ${faq.freshnessTier || 'evergreen'}`}
      className="inline-flex items-center gap-1 font-label-mono text-label-mono text-conf-high bg-conf-high/10 border border-conf-high/30 px-2 py-0.5 rounded-full">
      <span className="material-symbols-outlined text-sm">verified</span>Verified {format(new Date(faq.lastVerifiedAt), 'MMM yyyy')}
    </span>
  );
}
