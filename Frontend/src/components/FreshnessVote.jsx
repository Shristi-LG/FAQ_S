import { useState } from 'react';
import api from '../lib/axiosP2';

/** Peer review buttons for an FAQ that is under review. */
export default function FreshnessVote({ faqId, initialVote = null, tally, onDone }) {
  const [vote, setVote] = useState(initialVote);
  const [comment, setComment] = useState('');
  const [msg, setMsg] = useState('');

  const send = async (choice) => {
    try {
      const r = await api.post(`/freshness/${faqId}/vote`, { vote: choice, comment: comment.trim() || undefined });
      setVote(choice);
      setMsg(r.data.outcome === 'verified' ? 'Thanks — your vote re-verified this FAQ.' : r.data.outcome === 'escalated' ? 'Thanks — this FAQ was sent to the moderators for an update.' : 'Thanks for reviewing!');
      onDone?.(r.data);
    } catch (err) {
      setMsg(err?.response?.data?.error || 'Could not record your vote.');
    }
  };

  if (vote) return <p className="font-body-sm text-body-sm text-ink-400">{msg || `You voted "${vote.replace('_', ' ')}".`}</p>;
  return (
    <div className="flex flex-col gap-2">
      <p className="font-body-sm text-body-sm text-ink-700">Is this answer still accurate?{tally ? <span className="text-ink-400"> ({tally.still_accurate} yes · {tally.needs_update} needs update)</span> : null}</p>
      <input value={comment} onChange={(e) => setComment(e.target.value)} maxLength={1000} placeholder="What changed? (optional)"
        className="px-3 py-1.5 border border-ink-200 rounded-lg font-body-sm text-body-sm" />
      <div className="flex gap-2">
        <button onClick={() => send('still_accurate')} className="px-3 py-1.5 rounded-lg border border-conf-high/40 text-conf-high font-body-sm text-body-sm hover:bg-conf-high/10">Still accurate</button>
        <button onClick={() => send('needs_update')} className="px-3 py-1.5 rounded-lg border border-status-discuss/40 text-status-discuss font-body-sm text-body-sm hover:bg-status-discuss/10">Needs update</button>
      </div>
      {msg && <p className="font-body-sm text-body-sm text-error">{msg}</p>}
    </div>
  );
}
