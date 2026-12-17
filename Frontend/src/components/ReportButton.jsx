import { useState } from 'react';
import api from '../lib/axiosP2';

const REASONS = [
  ['incorrect', 'Incorrect'], ['outdated', 'Outdated'], ['spam', 'Spam'],
  ['offensive', 'Offensive'], ['duplicate', 'Duplicate'], ['other', 'Other'],
];

export default function ReportButton({ targetType, targetId, label = 'Report', defaultReason = 'incorrect' }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState(defaultReason);
  const [details, setDetails] = useState('');
  const [msg, setMsg] = useState('');

  const send = async () => {
    try {
      const r = await api.post('/community/reports', { targetType, targetId, reason, details: details.trim() || undefined });
      setMsg(r.data.message);
      setOpen(false);
    } catch (err) {
      setMsg(err?.response?.data?.error || 'Could not send report.');
    }
  };

  if (msg && !open) return <span className="font-label-mono text-label-mono text-ink-400">{msg}</span>;
  return (
    <span className="relative inline-block">
      <button type="button" onClick={() => setOpen((o) => !o)} className="font-label-mono text-label-mono text-ink-400 hover:text-error flex items-center gap-1">
        <span className="material-symbols-outlined text-sm">flag</span>{label}
      </button>
      {open && (
        <div className="absolute z-30 mt-2 right-0 w-64 bg-surface border border-ink-100 rounded-xl shadow-lg p-3 flex flex-col gap-2">
          <select value={reason} onChange={(e) => setReason(e.target.value)} className="border border-ink-200 rounded-lg px-2 py-1.5 font-body-sm text-body-sm">
            {REASONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <textarea value={details} onChange={(e) => setDetails(e.target.value)} placeholder="Details (optional)" maxLength={1000}
            className="border border-ink-200 rounded-lg px-2 py-1.5 font-body-sm text-body-sm min-h-[60px]" />
          <div className="flex gap-2 justify-end">
            <button onClick={() => setOpen(false)} className="font-body-sm text-body-sm text-ink-400">Cancel</button>
            <button onClick={send} className="px-3 py-1 bg-error text-white rounded-lg font-body-sm text-body-sm">Report</button>
          </div>
        </div>
      )}
    </span>
  );
}
