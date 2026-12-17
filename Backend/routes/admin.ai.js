/** Admin: AI provider settings, call logs, auto-answer queue, manual runs. */
const express = require('express');
const router = express.Router();
const { z } = require('zod');
const AiConfig = require('../models/AiConfig');
const AiApiCall = require('../models/AiApiCall');
const PipelineResult = require('../models/PipelineResult');
const authAdmin = require('../middleware/authAdmin');
const { validate } = require('../lib/validate');
const { requireObjectIds } = require('../lib/objectId');
const ai = require('../services/ai/client');
const autoAnswer = require('../services/ai/autoAnswer');
const faqAudit = require('../services/ai/faqAudit');
const FAQ = require('../models/FAQ');

const by = (req) => `admin:${req.admin.email}`;
const wrap = (fn) => async (req, res) => {
  try { await fn(req, res); } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    throw err;
  }
};

router.get('/ai/config', authAdmin, async (req, res) => {
  const out = [];
  for (const p of ai.PIPELINES) out.push(await ai.getConfig(p));
  res.json({ pipelines: out, providers: ['anthropic', 'openai', 'xai', 'minimax'].map((p) => ({ id: p, configured: ai.configured(p), defaultModel: ai.DEFAULT_MODELS[p] })) });
});

router.put('/ai/config/:pipeline', authAdmin, validate({ body: z.object({
  provider: z.enum(['anthropic', 'openai', 'xai', 'minimax']).optional(),
  model: z.string().trim().max(100).nullable().optional(),
  effort: z.enum(['low', 'medium', 'high', 'xhigh', 'max']).optional(),
  maxTokens: z.number().int().min(256).max(64000).optional(),
  systemPromptExtra: z.string().max(4000).optional(),
}) }), async (req, res) => {
  if (!ai.PIPELINES.includes(req.params.pipeline)) return res.status(404).json({ error: 'Unknown pipeline.' });
  const update = { ...req.body };
  if (update.model === '') update.model = null;
  await AiConfig.updateOne({ pipeline: req.params.pipeline }, update, { upsert: true });
  res.json(await ai.getConfig(req.params.pipeline));
});

// GET /api/admin/ai/logs?pipeline=&status=
router.get('/ai/logs', authAdmin, async (req, res) => {
  const filter = {};
  if (req.query.pipeline) filter.pipeline = String(req.query.pipeline);
  if (req.query.status) filter.status = String(req.query.status);
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const [logs, totals] = await Promise.all([
    AiApiCall.find(filter).sort({ createdAt: -1 }).limit(200).lean(),
    AiApiCall.aggregate([
      { $match: { createdAt: { $gte: since } } },
      { $group: { _id: '$pipeline', calls: { $sum: 1 }, errors: { $sum: { $cond: [{ $eq: ['$status', 'ok'] }, 0, 1] } }, inputTokens: { $sum: '$inputTokens' }, outputTokens: { $sum: '$outputTokens' }, avgLatencyMs: { $avg: '$latencyMs' } } },
    ]),
  ]);
  res.json({ logs, totals });
});

// GET /api/admin/ai/queue?decision=review|escalated|posted|failed
router.get('/ai/queue', authAdmin, async (req, res) => {
  const decision = ['review', 'escalated', 'posted', 'failed'].includes(req.query.decision) ? req.query.decision : 'review';
  const filter = { decision };
  if (decision === 'review') filter.reviewStatus = 'pending';
  const items = await PipelineResult.find(filter).sort({ createdAt: -1 }).limit(100)
    .populate('query', 'title status voteCount createdAt').lean();
  res.json(items.filter((i) => i.query));
});

router.post('/ai/queue/:id/approve', authAdmin, requireObjectIds('id'), validate({ body: z.object({ answer: z.string().trim().min(3).max(10000).optional() }) }), wrap(async (req, res) => {
  res.json(await autoAnswer.approve(req.params.id, by(req), req.body.answer));
}));

router.post('/ai/queue/:id/reject', authAdmin, requireObjectIds('id'), wrap(async (req, res) => {
  res.json(await autoAnswer.reject(req.params.id, by(req)));
}));

// POST /api/admin/queries/:id/run-ai — "Run AI" on one question
router.post('/queries/:id/run-ai', authAdmin, requireObjectIds('id'), wrap(async (req, res) => {
  res.json(await autoAnswer.runForQuery(req.params.id, { by: by(req) }));
}));

// POST /api/admin/faqs/:id/audit — audit one FAQ now
router.post('/faqs/:id/audit', authAdmin, requireObjectIds('id'), wrap(async (req, res) => {
  const faq = await FAQ.findById(req.params.id).lean();
  if (!faq) return res.status(404).json({ error: 'FAQ not found.' });
  res.json(await faqAudit.auditFaq(faq));
}));

module.exports = router;
