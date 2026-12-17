/**
 * FAQ audit: the model reads each FAQ next to related community discussion
 * and flags answers that look outdated, unclear or contradicted.
 */
const FAQ = require('../../models/FAQ');
const Query = require('../../models/Query');
const cron = require('../cron');
const freshness = require('../freshness');
const { complete } = require('./client');

const SYSTEM = `You audit FAQ entries for a student programme's help desk.
Judge whether the FAQ answer is still accurate and clear, using the recent community questions and answers as evidence of change or confusion.
verdict: "accurate" (fine as is), "outdated" (evidence that facts changed), "unclear" (students keep asking because the answer is confusing or incomplete), "conflicting" (community answers contradict it).
Only use a verdict other than "accurate" when the evidence supports it. "confidence" is 0-1. "suggestion" is a short proposed fix, or empty.`;

const SCHEMA = {
  type: 'object',
  properties: {
    verdict: { type: 'string', enum: ['accurate', 'outdated', 'unclear', 'conflicting'] },
    confidence: { type: 'number' },
    reasoning: { type: 'string' },
    suggestion: { type: 'string' },
  },
  required: ['verdict', 'confidence', 'reasoning', 'suggestion'],
  additionalProperties: false,
};

const FLAG_CONFIDENCE = 0.7;

async function auditFaq(faq) {
  const related = await Query.find({ $text: { $search: faq.question }, status: { $ne: 'deleted' } }, { score: { $meta: 'textScore' } })
    .sort({ score: { $meta: 'textScore' } }).limit(8).select('title answer createdAt').lean().catch(() => []);
  const evidence = related.length
    ? related.map((q, i) => `${i + 1}. (${new Date(q.createdAt).toISOString().slice(0, 10)}) Q: ${q.title}\n   A: ${q.answer || '(unanswered)'}`).join('\n')
    : '(no related community questions)';
  const out = await complete({
    pipeline: 'faq_audit', system: SYSTEM, schema: SCHEMA, ref: faq._id,
    text: `FAQ ${faq.displayNumber || ''} (last verified ${faq.lastVerifiedAt ? new Date(faq.lastVerifiedAt).toISOString().slice(0, 10) : 'never'})\nQ: ${faq.question}\nA: ${faq.answer}\n\nRecent community questions:\n${evidence}`,
  });
  const v = out.json;
  const aiAudit = { verdict: v.verdict, confidence: Math.max(0, Math.min(1, Number(v.confidence) || 0)), reasoning: v.reasoning, suggestion: v.suggestion, model: out.model, at: new Date() };
  await FAQ.updateOne({ _id: faq._id }, { aiAudit, lastAuditedAt: new Date() });
  let flagged = false;
  if (aiAudit.verdict !== 'accurate' && aiAudit.confidence >= FLAG_CONFIDENCE) {
    flagged = !!(await freshness.flag(faq._id, { flagType: 'ai_audit', reason: `AI audit: ${aiAudit.verdict} — ${aiAudit.reasoning}`.slice(0, 500), by: 'ai' }));
  }
  return { aiAudit, flagged };
}

async function runBatch({ limit = 10 } = {}) {
  const faqs = await FAQ.find({ reviewStatus: 'ok' }).sort({ lastAuditedAt: 1, _id: 1 }).limit(limit).lean();
  let flagged = 0; let failed = 0;
  for (const f of faqs) {
    try { if ((await auditFaq(f)).flagged) flagged += 1; } catch { failed += 1; }
  }
  return { audited: faqs.length - failed, flagged, failed };
}

cron.register({ name: 'faq_audit', label: 'AI audit of FAQ accuracy', everyMinutes: 6 * 60, feature: 'faq_audit', handler: () => runBatch() });

module.exports = { auditFaq, runBatch, SCHEMA };
