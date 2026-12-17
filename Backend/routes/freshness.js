const express = require('express');
const router = express.Router();
const { z } = require('zod');
const FAQ = require('../models/FAQ');
const FreshReviewVote = require('../models/FreshReviewVote');
const authStudent = require('../middleware/authStudent');
const { validate } = require('../lib/validate');
const { requireObjectIds } = require('../lib/objectId');
const { requireFeature } = require('../lib/config');
const freshness = require('../services/freshness');

router.use(requireFeature('faq_freshness'));

// GET /api/freshness/queue — FAQs open for peer review, with my vote
router.get('/queue', authStudent, async (req, res) => {
  const faqs = await FAQ.find({ reviewStatus: 'pending_review' }).sort({ flaggedAt: 1 }).limit(100)
    .select('question answer category displayNumber flagType flagReason flaggedAt reviewCycle lastVerifiedAt freshnessTier').lean();
  const mine = await FreshReviewVote.find({ user: req.user._id, faq: { $in: faqs.map((f) => f._id) } }).lean();
  const myVote = new Map(mine.filter((v) => faqs.find((f) => String(f._id) === String(v.faq))?.reviewCycle === v.reviewCycle).map((v) => [String(v.faq), v.vote]));
  const out = [];
  for (const f of faqs) out.push({ ...f, tally: await freshness.tally(f), myVote: myVote.get(String(f._id)) || null });
  res.json(out);
});

// POST /api/freshness/:id/vote { vote, comment }
router.post('/:id/vote', authStudent, requireObjectIds('id'), validate({ body: z.object({
  vote: z.enum(['still_accurate', 'needs_update']),
  comment: z.string().trim().max(1000).optional(),
}) }), async (req, res) => {
  try {
    res.json(await freshness.vote(req.params.id, req.user, req.body.vote, req.body.comment));
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    throw err;
  }
});

module.exports = router;
