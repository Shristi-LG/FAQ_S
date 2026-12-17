/** Admin: FAQ review queue (freshness, reports, AI audit) and scheduled jobs. */
const express = require('express');
const router = express.Router();
const { z } = require('zod');
const FAQ = require('../models/FAQ');
const FreshReviewVote = require('../models/FreshReviewVote');
const FreshReviewLog = require('../models/FreshReviewLog');
const authAdmin = require('../middleware/authAdmin');
const { validate } = require('../lib/validate');
const { requireObjectIds } = require('../lib/objectId');
const freshness = require('../services/freshness');
const cron = require('../services/cron');

const by = (req) => `admin:${req.admin.email}`;
const wrap = (fn) => async (req, res) => {
  try { await fn(req, res); } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    throw err;
  }
};

// GET /api/admin/faq-review?status=pending_review|escalated
router.get('/faq-review', authAdmin, async (req, res) => {
  const status = req.query.status === 'escalated' ? 'escalated' : 'pending_review';
  const faqs = await FAQ.find({ reviewStatus: status }).sort({ flaggedAt: 1 }).lean();
  const out = [];
  for (const f of faqs) {
    const comments = await FreshReviewVote.find({ faq: f._id, reviewCycle: f.reviewCycle, comment: { $ne: null } }).populate('user', 'name').limit(10).lean();
    out.push({ ...f, tally: await freshness.tally(f), comments: comments.map((c) => ({ vote: c.vote, comment: c.comment, user: c.user?.name })) });
  }
  res.json(out);
});

router.post('/faq-review/:id/verify', authAdmin, requireObjectIds('id'), wrap(async (req, res) => {
  res.json(await freshness.verify(req.params.id, by(req)));
}));

router.post('/faq-review/:id/escalate', authAdmin, requireObjectIds('id'), validate({ body: z.object({ reason: z.string().trim().max(500).optional() }) }), wrap(async (req, res) => {
  res.json(await freshness.escalate(req.params.id, by(req), req.body.reason));
}));

router.post('/faq-review/:id/flag', authAdmin, requireObjectIds('id'), validate({ body: z.object({ reason: z.string().trim().min(3).max(500) }) }), wrap(async (req, res) => {
  const faq = await freshness.flag(req.params.id, { flagType: 'manual', reason: req.body.reason, by: by(req) });
  if (!faq) return res.status(400).json({ error: 'FAQ not found or already under review.' });
  res.json(faq);
}));

// PATCH /api/admin/faq-review/:id/update { answer, question? } — fix and re-verify
router.patch('/faq-review/:id/update', authAdmin, requireObjectIds('id'), validate({ body: z.object({
  answer: z.string().trim().min(3).max(10000),
  question: z.string().trim().min(5).max(500).optional(),
}) }), wrap(async (req, res) => {
  const { updateFaq } = require('../services/faqService');
  const faq = await updateFaq(req.params.id, req.body);
  if (!faq) return res.status(404).json({ error: 'FAQ not found.' });
  await FreshReviewLog.create({ faq: faq._id, action: 'updated', by: by(req), reviewCycle: faq.reviewCycle });
  res.json(await freshness.verify(faq._id, by(req)));
}));

router.get('/faq-review/:id/log', authAdmin, requireObjectIds('id'), async (req, res) => {
  res.json(await FreshReviewLog.find({ faq: req.params.id }).sort({ createdAt: -1 }).limit(100).lean());
});

// ── Scheduled jobs ──────────────────────────────────────────────────────────
router.get('/jobs', authAdmin, async (req, res) => res.json(await cron.list()));

router.put('/jobs/:name', authAdmin, validate({ body: z.object({
  everyMinutes: z.number().int().min(1).max(60 * 24 * 30).optional(),
  enabled: z.boolean().optional(),
}) }), wrap(async (req, res) => {
  await cron.configure(req.params.name, req.body);
  res.json({ message: 'Schedule updated.' });
}));

router.post('/jobs/:name/run', authAdmin, wrap(async (req, res) => {
  const runRec = await cron.run(req.params.name, 'manual');
  res.json(runRec);
}));

module.exports = router;
