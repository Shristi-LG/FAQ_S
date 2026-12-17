const express = require('express');
const router = express.Router();
const { z } = require('zod');
const SupportCategory = require('../models/SupportCategory');
const SupportRequest = require('../models/SupportRequest');
const authAdmin = require('../middleware/authAdmin');
const { validate } = require('../lib/validate');
const { requireObjectIds } = require('../lib/objectId');
const support = require('../services/support');
const { escapeRegex } = require('../services/search');

const STATUSES = ['open', 'in_progress', 'waiting_user', 'resolved', 'closed'];
const wrap = (fn) => async (req, res) => {
  try { await fn(req, res); } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    throw err;
  }
};
const fieldSchema = z.object({
  key: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/),
  label: z.string().trim().min(1).max(120),
  type: z.enum(['text', 'textarea', 'select', 'date', 'email', 'number']),
  required: z.boolean().optional(),
  options: z.array(z.string().trim().min(1).max(100)).max(30).optional(),
  help: z.string().max(300).optional(),
}).refine((f) => f.type !== 'select' || (f.options && f.options.length), 'Select fields need options');
const categorySchema = z.object({
  key: z.string().regex(/^[a-z][a-z0-9_-]{1,39}$/),
  name: z.string().trim().min(2).max(80),
  description: z.string().max(300).optional(),
  guidance: z.string().max(3000).optional(),
  icon: z.string().max(40).optional(),
  fields: z.array(fieldSchema).max(20).optional(),
  active: z.boolean().optional(),
  order: z.number().int().optional(),
});

// ── Inbox ────────────────────────────────────────────────────────────────────
router.get('/support', authAdmin, async (req, res) => {
  await support.ensureDefaults();
  const filter = {};
  if (STATUSES.includes(req.query.status)) filter.status = req.query.status;
  else if (req.query.status !== 'all') filter.status = { $in: ['open', 'in_progress', 'waiting_user'] };
  if (req.query.category) filter.category = req.query.category;
  if (req.query.assigned === 'me') filter.assignedTo = req.admin.email;
  if (req.query.q) {
    const n = parseInt(req.query.q, 10);
    filter.$or = [{ subject: { $regex: escapeRegex(String(req.query.q)), $options: 'i' } }, ...(n ? [{ number: n }] : [])];
  }
  const items = await SupportRequest.find(filter).sort({ priority: -1, lastActivityAt: -1 }).limit(200)
    .select('-messages -values').populate('user', 'name email').populate('category', 'name icon').lean();
  // priority is a string; order high > normal > low explicitly
  const rank = { high: 0, normal: 1, low: 2 };
  items.sort((a, b) => rank[a.priority] - rank[b.priority] || new Date(b.lastActivityAt) - new Date(a.lastActivityAt));
  res.json(items);
});

router.get('/support/:id', authAdmin, requireObjectIds('id'), async (req, res) => {
  const t = await SupportRequest.findById(req.params.id).populate('user', 'name email').populate('category').lean();
  if (!t) return res.status(404).json({ error: 'Ticket not found.' });
  res.json(t);
});

router.patch('/support/:id', authAdmin, requireObjectIds('id'), validate({ body: z.object({
  status: z.enum(STATUSES).optional(),
  priority: z.enum(['low', 'normal', 'high']).optional(),
  assignedTo: z.string().email().nullable().optional(),
}) }), wrap(async (req, res) => {
  const t = await SupportRequest.findById(req.params.id);
  if (!t) return res.status(404).json({ error: 'Ticket not found.' });
  if (req.body.priority) t.priority = req.body.priority;
  if (req.body.assignedTo !== undefined) t.assignedTo = req.body.assignedTo;
  if (req.body.status) await support.setStatus(t, req.body.status, { silent: true });
  await t.save();
  if (req.body.status) await require('../services/notify').notify(t.user, 'support_update', `Ticket #${t.number} is now ${req.body.status.replace('_', ' ')}.`, `/support/${t._id}`);
  res.json(t);
}));

router.post('/support/:id/reply', authAdmin, requireObjectIds('id'), validate({ body: z.object({
  body: z.string().trim().min(1).max(10000),
  internal: z.boolean().optional(),
  status: z.enum(STATUSES).optional(),
}) }), wrap(async (req, res) => {
  const t = await SupportRequest.findById(req.params.id);
  if (!t) return res.status(404).json({ error: 'Ticket not found.' });
  res.json(await support.adminReply(t, req.admin, req.body));
}));

router.get('/support-analytics', authAdmin, async (req, res) => {
  const since = new Date(Date.now() - (parseInt(req.query.days) || 30) * 24 * 60 * 60 * 1000);
  const [byStatus, byCategory, timing, daily] = await Promise.all([
    SupportRequest.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
    SupportRequest.aggregate([
      { $match: { createdAt: { $gte: since } } },
      { $group: { _id: '$category', n: { $sum: 1 } } },
      { $lookup: { from: 'supportcategories', localField: '_id', foreignField: '_id', as: 'c' } },
      { $project: { n: 1, name: { $first: '$c.name' } } }, { $sort: { n: -1 } },
    ]),
    SupportRequest.aggregate([
      { $match: { createdAt: { $gte: since } } },
      { $group: {
        _id: null,
        firstResponseHours: { $avg: { $cond: ['$firstResponseAt', { $divide: [{ $subtract: ['$firstResponseAt', '$createdAt'] }, 3600000] }, null] } },
        resolutionHours: { $avg: { $cond: ['$resolvedAt', { $divide: [{ $subtract: ['$resolvedAt', '$createdAt'] }, 3600000] }, null] } },
        total: { $sum: 1 },
      } },
    ]),
    SupportRequest.aggregate([
      { $match: { createdAt: { $gte: since } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, n: { $sum: 1 } } }, { $sort: { _id: 1 } },
    ]),
  ]);
  res.json({ byStatus, byCategory, timing: timing[0] || { total: 0, firstResponseHours: null, resolutionHours: null }, daily });
});

// ── Categories ───────────────────────────────────────────────────────────────
router.get('/support-categories', authAdmin, async (req, res) => {
  await support.ensureDefaults();
  res.json(await SupportCategory.find().sort({ order: 1, name: 1 }).lean());
});

router.post('/support-categories', authAdmin, validate({ body: categorySchema }), async (req, res) => {
  try {
    res.status(201).json(await SupportCategory.create(req.body));
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: 'A category with that key exists.' });
    throw err;
  }
});

router.put('/support-categories/:id', authAdmin, requireObjectIds('id'), validate({ body: categorySchema.partial() }), async (req, res) => {
  const c = await SupportCategory.findByIdAndUpdate(req.params.id, req.body, { returnDocument: 'after', runValidators: true });
  if (!c) return res.status(404).json({ error: 'Category not found.' });
  res.json(c);
});

module.exports = router;
