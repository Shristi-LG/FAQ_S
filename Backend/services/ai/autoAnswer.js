/**
 * Auto-answer: run RAG on open community questions and act on confidence.
 *   ≥ ai.autoPostThreshold → post the answer (answerSource 'ai')
 *   ≥ ai.reviewThreshold   → queue for an admin to approve
 *   otherwise              → escalate to admins
 */
const Query = require('../../models/Query');
const QueryCache = require('../../models/QueryCache');
const PipelineResult = require('../../models/PipelineResult');
const { getSetting } = require('../../lib/config');
const { emit } = require('../../lib/events');
const { emitToAdmins } = require('../../lib/realtime');
const cron = require('../cron');
const rag = require('./rag');

async function postAnswer(query, text) {
  query.answer = text;
  query.answeredBy = null;
  query.answeredByModel = null;
  query.answerSource = 'ai';
  query.isTrustedAnswer = false;
  query.status = 'answered';
  query.adminStatus = 'answered';
  await query.save();
  await QueryCache.updateOne({ queryId: query._id }, { answer: text, answerStatus: 'answered' });
  await emit('query.answered', { query, answer: text, via: 'ai' });
}

async function runForQuery(queryId, { by = 'pipeline' } = {}) {
  const query = await Query.findById(queryId);
  if (!query) throw Object.assign(new Error('Query not found.'), { status: 404 });
  if (!['posted', 'in_progress'].includes(query.status)) throw Object.assign(new Error('Query is already resolved.'), { status: 400 });

  let r;
  try {
    r = await rag.answer(query.title, { pipeline: 'auto_answer', ref: query._id });
  } catch (err) {
    await PipelineResult.create({ query: query._id, decision: 'failed', error: err.message });
    throw err;
  }
  const [autoPost, review] = await Promise.all([getSetting('ai.autoPostThreshold'), getSetting('ai.reviewThreshold')]);
  let decision = 'escalated';
  if (r.answerable && r.confidence >= autoPost) decision = 'posted';
  else if (r.answerable && r.confidence >= review) decision = 'review';

  const result = await PipelineResult.create({
    query: query._id, answer: r.answer, confidence: r.confidence, reasoning: r.reasoning, sources: r.sources,
    decision, reviewStatus: decision === 'review' ? 'pending' : null, reviewedBy: by === 'pipeline' ? null : by,
  });
  if (decision === 'posted') await postAnswer(query, r.answer);
  else emitToAdmins('ai:queue', { queryId: String(query._id), decision });
  return result;
}

async function approve(resultId, by, editedAnswer) {
  const result = await PipelineResult.findOne({ _id: resultId, decision: 'review', reviewStatus: 'pending' });
  if (!result) throw Object.assign(new Error('Nothing pending for this result.'), { status: 404 });
  const query = await Query.findById(result.query);
  if (!query || !['posted', 'in_progress'].includes(query.status)) {
    result.reviewStatus = 'rejected'; result.reviewedBy = by; await result.save();
    throw Object.assign(new Error('The question was already resolved.'), { status: 400 });
  }
  const text = (editedAnswer || result.answer).trim();
  await postAnswer(query, text);
  result.answer = text; result.reviewStatus = 'approved'; result.reviewedBy = by;
  await result.save();
  return result;
}

async function reject(resultId, by) {
  const result = await PipelineResult.findOneAndUpdate(
    { _id: resultId, decision: 'review', reviewStatus: 'pending' },
    { reviewStatus: 'rejected', reviewedBy: by },
    { returnDocument: 'after' }
  );
  if (!result) throw Object.assign(new Error('Nothing pending for this result.'), { status: 404 });
  return result;
}

/** Scheduled batch: open questions older than 10 minutes that were never processed. */
async function runBatch({ limit = 20 } = {}) {
  const tried = await PipelineResult.distinct('query');
  const queries = await Query.find({
    status: 'posted', _id: { $nin: tried },
    createdAt: { $lt: new Date(Date.now() - 10 * 60 * 1000) },
  }).sort({ voteCount: -1, createdAt: 1 }).limit(limit).select('_id').lean();
  const counts = { posted: 0, review: 0, escalated: 0, failed: 0 };
  for (const q of queries) {
    try { counts[(await runForQuery(q._id)).decision] += 1; } catch { counts.failed += 1; }
  }
  return { processed: queries.length, ...counts };
}

cron.register({ name: 'auto_answer', label: 'AI auto-answer open questions', everyMinutes: 30, feature: 'auto_answer', handler: () => runBatch() });

module.exports = { runForQuery, runBatch, approve, reject };
