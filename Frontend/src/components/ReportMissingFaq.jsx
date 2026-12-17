import { useState } from 'react';
import api from '../lib/axiosP2';

/** Shown when a search finds nothing: lets the user flag the gap to admins. */
export default function ReportMissingFaq({ query }) {
  const [state, setState] = useState('idle'); // idle | open | sent | error
  const [note, setNote] = useState('');

  const send = async () => {
    try {
      await api.post('/search/report-missing', { q: query, note: note.trim() || undefined });
      setState('sent');
    } catch {
      setState('error');
    }
  };

  if (state === 'sent') {
    return <p className="mt-2 font-body-sm text-body-sm text-conf-high">Thanks! The team has been told this answer is missing.</p>;
  }
  return (
    <div className="mt-3">
      {state === 'idle' ? (
        <button onClick={() => setState('open')} className="font-body-sm text-body-sm text-primary hover:underline flex items-center gap-1">
          <span className="material-symbols-outlined text-base">flag</span> Report missing FAQ
        </button>
      ) : (
        <div className="flex flex-col gap-2">
          <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500}
            placeholder="Anything that would help us answer it? (optional)"
            className="w-full px-3 py-2 border border-ink-200 rounded-lg font-body-sm text-body-sm focus:outline-none focus:ring-2 focus:ring-primary/30" />
          <div className="flex gap-2">
            <button onClick={send} className="px-3 py-1.5 bg-primary text-on-primary rounded-lg font-body-sm text-body-sm">Send report</button>
            <button onClick={() => setState('idle')} className="px-3 py-1.5 font-body-sm text-body-sm text-ink-400">Cancel</button>
          </div>
          {state === 'error' && <p className="font-body-sm text-body-sm text-error">Could not send the report. Try again.</p>}
        </div>
      )}
    </div>
  );
}
