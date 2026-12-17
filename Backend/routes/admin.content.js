/**
 * Admin: FAQ management, unresolved searches, analytics dashboard.
 */
const express = require('express');
const router = express.Router();
const { z } = require('zod');
const FAQ = require('../models/FAQ');
const Query = require('../models/Query');
const User = require('../models/User');
const UnresolvedSearch = require('../models/UnresolvedSearch');
const ModerationLog = require('../models/ModerationLog');
const authAdmin = require('../middleware/authAdmin');
const { validate } = require('../lib/validate');
const { requireObjectIds } = require('../lib/objectId');
const { createFaq, updateFaq, deleteFaq } = require('../services/faqService');
const { searchStats } = require('../services/searchAnalytics');
const { escapeRegex } = require('../services/search');

router.use(authAdmin);

const faqBody = z.object({
  question: z.string().trim().min(5, 'Question must be at least 5 characters.').max(500),
  answer: z.string().trim().min(3, 'Answer is required.').max(10000),
  category: z.string().trim().min(1, 'Category is required.').max(100),
  tags: z.array(z.string().max(40)).max(10).optional(),
  freshnessTier: z.enum(['evergreen', 'seasonal', 'volatile']).optional(),
  batch: z.string().regex(/^[a-f0-9]{24}$/i).nullable().optional(),
});

// ── FAQ management ──────────────────────────────────────────────────────────

// GET /api/admin/faqs?search=&category=&page=
router.get('/faqs', async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page) || 1);
  const filter = {};
  if (req.query.category) filter.category = String(req.query.category);
  if (req.query.search) {
    const rx = new RegExp(escapeRegex(String(req.query.search).trim()), 'i');
    filter.$or = [{ question: rx }, { answer: rx }];
  }
  const [items, total, categories] = await Promise.all([
    FAQ.find(filter).sort({ moduleNumber: 1, questionNumber: 1 }).skip((page - 1) * 50).limit(50).lean(),
    FAQ.countDocuments(filter),
    FAQ.distinct('category'),
  ]);
  res.json({ items, total, page, pages: Math.ceil(total / 50), categories: categories.sort() });
});

router.post('/faqs', validate({ body: faqBody }), async (req, res) => {
  res.status(201).json(await createFaq(req.body));
});

router.patch('/faqs/:id', requireObjectIds('id'), validate({ body: faqBody.partial().extend({
  popularBadge: z.boolean().optional(),
  peerFootnote: z.object({ text: z.string().max(200), authorName: z.string().max(80).optional(), approvedByAdmin: z.boolean() }).optional(),
}) }), async (req, res) => {
  const faq = await updateFaq(req.params.id, req.body);
  if (!faq) return res.status(404).json({ error: 'FAQ not found.' });
  res.json(faq);
});

router.delete('/faqs/:id', requireObjectIds('id'), async (req, res) => {
  const faq = await deleteFaq(req.params.id);
  if (!faq) return res.status(404).json({ error: 'FAQ not found.' });
  res.json({ message: 'FAQ deleted.' });
});

// ── Unresolved searches ("report missing FAQ") ─────────────────────────────

router.get('/unresolved-searches', async (req, res) => {
  const status = ['open', 'promoted', 'dismissed'].includes(req.query.status) ? req.query.status : 'open';
  const items = await UnresolvedSearch.find({ status }).sort({ reportCount: -1, lastReportedAt: -1 }).limit(200).populate('faq', 'question displayNumber').lean();
  res.json(items.map((i) => ({ ...i, reporters: undefined, reporterCount: i.reporters?.length || 0 })));
});

// POST /api/admin/unresolved-searches/:id/promote — answer it as a new FAQ
router.post('/unresolved-searches/:id/promote', requireObjectIds('id'), validate({ body: faqBody }), async (req, res) => {
  const item = await UnresolvedSearch.findById(req.params.id);
  if (!item) return res.status(404).json({ error: 'Not found.' });
  const faq = await createFaq(req.body);
  item.status = 'promoted';
  item.faq = faq._id;
  await item.save();
  // Tell everyone who reported it (notification service arrives later; optional).
  try {
    const { notifyMany } = require('../services/notify');
    await notifyMany(item.reporters, 'missing_faq_answered', `The question you reported ("${item.query}") now has an FAQ answer.`, `/faq/${faq._id}`);
  } catch { /* notifications not installed */ }
  res.status(201).json({ message: 'FAQ created from report.', faq });
});

router.post('/unresolved-searches/:id/dismiss', requireObjectIds('id'), async (req, res) => {
  const item = await UnresolvedSearch.findByIdAndUpdate(req.params.id, { status: 'dismissed' }, { returnDocument: 'after' });
  if (!item) return res.status(404).json({ error: 'Not found.' });
  res.json({ message: 'Dismissed.' });
});

// ── Analytics ──────────────────────────────────────────────────────────────

const DAY = 24 * 60 * 60 * 1000;
const dayKey = { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } };

// GET /api/admin/analytics/overview?days=30
router.get('/analytics/overview', async (req, res) => {
  const days = Math.min(Math.max(parseInt(req.query.days) || 30, 7), 180);
  const since = new Date(Date.now() - days * DAY);

  const [
    faqCount, userCount, activeUsers, queryStatus, search, faqGrowth, topCategories,
    queriesPerDay, answersPerDay, recentQueries, recentFaqs, recentModeration, openUnresolved,
  ] = await Promise.all([
    FAQ.countDocuments(),
    User.countDocuments({ isDeleted: { $ne: true } }),
    Query.distinct('submittedBy', { createdAt: { $gte: since } }).then((a) => a.length),
    Query.aggregate([{ $group: { _id: '$adminStatus', n: { $sum: 1 } } }]),
    searchStats(days),
    FAQ.aggregate([
      { $match: { createdAt: { $gte: new Date(Date.now() - 12 * 7 * DAY) } } },
      { $group: { _id: { $dateToString: { format: '%G-W%V', date: '$createdAt' } }, added: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
    FAQ.aggregate([
      { $group: { _id: '$category', faqs: { $sum: 1 }, helpful: { $sum: '$helpfulCount' } } },
      { $sort: { helpful: -1, faqs: -1 } }, { $limit: 10 },
    ]),
    Query.aggregate([{ $match: { createdAt: { $gte: since } } }, { $group: { _id: dayKey, queries: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
    Query.aggregate([
      { $match: { status: 'answered', updatedAt: { $gte: since } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$updatedAt' } }, answers: { $sum: 1 } } }, { $sort: { _id: 1 } },
    ]),
    Query.find().sort({ createdAt: -1 }).limit(8).populate('submittedBy', 'name').select('title status createdAt submittedBy').lean(),
    FAQ.find().sort({ createdAt: -1 }).limit(5).select('question displayNumber createdAt').lean(),
    ModerationLog.find().sort({ createdAt: -1 }).limit(5).populate('user', 'name').lean(),
    UnresolvedSearch.countDocuments({ status: 'open' }),
  ]);

  // Merge per-day activity series.
  const activity = new Map();
  for (const d of queriesPerDay) activity.set(d._id, { date: d._id, queries: d.queries, answers: 0 });
  for (const d of answersPerDay) activity.set(d._id, { ...(activity.get(d._id) || { date: d._id, queries: 0 }), answers: d.answers });

  const feed = [
    ...recentQueries.map((q) => ({ kind: 'query', at: q.createdAt, text: `${q.submittedBy?.name || 'Someone'} asked "${q.title}"`, status: q.status })),
    ...recentFaqs.map((f) => ({ kind: 'faq', at: f.createdAt, text: `FAQ ${f.displayNumber} added: ${f.question}` })),
    ...recentModeration.map((m) => ({ kind: 'moderation', at: m.createdAt, text: `${m.user?.name || 'User'}: ${m.action}` })),
  ].sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 15);

  res.json({
    days,
    stats: {
      faqs: faqCount,
      users: userCount,
      activeUsers,
      queries: Object.fromEntries(queryStatus.map((s) => [s._id, s.n])),
      openUnresolvedSearches: openUnresolved,
    },
    search,
    faqGrowth: faqGrowth.map((w) => ({ week: w._id, added: w.added })),
    topCategories: topCategories.map((c) => ({ category: c._id, faqs: c.faqs, helpful: c.helpful })),
    userActivity: [...activity.values()].sort((a, b) => a.date.localeCompare(b.date)),
    feed,
  });
});

module.exports = router;
