const express = require('express');
const router = express.Router();
const { z } = require('zod');
const Report = require('../models/Report');
const Query = require('../models/Query');
const Comment = require('../models/Comment');
const FAQ = require('../models/FAQ');
const QueryCache = require('../models/QueryCache');
const authAdmin = require('../middleware/authAdmin');
const { validate } = require('../lib/validate');
const { requireObjectIds } = require('../lib/objectId');
const { emit } = require('../lib/events');

const MODELS = { query: Query, comment: Comment, faq: FAQ };

// GET /api/admin/reports?status=open — grouped by target
router.get('/reports', authAdmin, async (req, res) => {
  const status = ['open', 'resolved', 'dismissed'].includes(req.query.status) ? req.query.status : 'open';
  const reports = await Report.find({ status }).sort({ createdAt: -1 }).limit(500).populate('reporter', 'name').lean();
  const groups = new Map();
  for (const r of reports) {
    const key = `${r.targetType}:${r.target}`;
    if (!groups.has(key)) groups.set(key, { targetType: r.targetType, target: r.target, reports: [] });
    groups.get(key).reports.push({ _id: r._id, reason: r.reason, details: r.details, reporter: r.reporter?.name, at: r.createdAt });
  }
  const out = [];
  for (const g of groups.values()) {
    const doc = await MODELS[g.targetType].findById(g.target).lean();
    out.push({
      ...g,
      count: g.reports.length,
      preview: doc ? (doc.title || doc.question || doc.body || '').slice(0, 300) : '[removed]',
      queryId: g.targetType === 'comment' ? doc?.query : g.targetType === 'query' ? g.target : null,
    });
  }
  res.json(out.sort((a, b) => b.count - a.count));
});

// POST /api/admin/reports/resolve { targetType, targetId, action: dismiss|hide|review }
router.post('/reports/resolve', authAdmin, validate({ body: z.object({
  targetType: z.enum(['query', 'comment', 'faq']),
  targetId: z.string().regex(/^[a-f0-9]{24}$/i),
  action: z.enum(['dismiss', 'hide', 'review']),
}) }), async (req, res) => {
  const { targetType, targetId, action } = req.body;
  if (action === 'hide') {
    if (targetType === 'comment') {
      const c = await Comment.findByIdAndUpdate(targetId, { isHidden: true });
      if (c?.authorModel === 'User') await emit('content.removed', { authorId: c.author, refType: 'comment', refId: c._id });
    }
    if (targetType === 'query') {
      const q = await Query.findById(targetId).lean();
      if (q) await emit('content.removed', { authorId: q.submittedBy, refType: 'query', refId: q._id });
      await Query.updateOne({ _id: targetId }, { status: 'rejected', adminStatus: 'rejected', rejectionReason: 'Removed by moderators after reports.' });
      await QueryCache.deleteOne({ queryId: targetId });
    }
    if (targetType === 'faq') return res.status(400).json({ error: 'Use "review" for FAQs.' });
  }
  if (action === 'review' && targetType === 'faq') {
    await FAQ.updateOne({ _id: targetId }, { reviewStatus: 'pending_review', flagType: 'community', flagReason: 'Reported by users', flaggedAt: new Date(), $inc: { reviewCycle: 1 } });
  }
  const r = await Report.updateMany(
    { targetType, target: targetId, status: 'open' },
    { status: action === 'dismiss' ? 'dismissed' : 'resolved', resolution: action, resolvedBy: req.admin._id }
  );
  res.json({ message: `${r.modifiedCount} report(s) ${action === 'dismiss' ? 'dismissed' : 'resolved'}.` });
});

// POST /api/admin/comments/:id/unhide
router.post('/comments/:id/unhide', authAdmin, requireObjectIds('id'), async (req, res) => {
  await Comment.updateOne({ _id: req.params.id }, { isHidden: false });
  res.json({ message: 'Comment restored.' });
});

module.exports = router;
