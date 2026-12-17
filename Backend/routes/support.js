const express = require('express');
const router = express.Router();
const { z } = require('zod');
const SupportCategory = require('../models/SupportCategory');
const SupportRequest = require('../models/SupportRequest');
const authStudent = require('../middleware/authStudent');
const { validate } = require('../lib/validate');
const { requireObjectIds } = require('../lib/objectId');
const { requireFeature } = require('../lib/config');
const support = require('../services/support');

const attachments = z.array(z.string().regex(/^\/uploads\/images\/[\w-]+\.(png|jpg|gif|webp)$/)).max(4).optional();
const wrap = (fn) => async (req, res) => {
  try { await fn(req, res); } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    throw err;
  }
};

router.use(requireFeature('support_tickets'));

router.get('/categories', async (req, res) => {
  await support.ensureDefaults();
  res.json(await SupportCategory.find({ active: true }).sort({ order: 1, name: 1 }).lean());
});

router.get('/mine', authStudent, async (req, res) => {
  const items = await SupportRequest.find({ user: req.user._id }).sort({ lastActivityAt: -1 })
    .select('number subject status priority category createdAt lastActivityAt').populate('category', 'name icon').lean();
  res.json(items);
});

router.post('/', authStudent, validate({ body: z.object({
  categoryKey: z.string().min(1).max(40),
  subject: z.string().trim().min(5).max(200),
  message: z.string().trim().min(10).max(10000),
  values: z.record(z.string(), z.any()).optional(),
  attachments,
}) }), wrap(async (req, res) => {
  const ticket = await support.create(req.user, req.body);
  res.status(201).json(support.forUser(ticket));
}));

async function ownTicket(req, res) {
  const t = await SupportRequest.findOne({ _id: req.params.id, user: req.user._id }).populate('category', 'name icon fields');
  if (!t) res.status(404).json({ error: 'Ticket not found.' });
  return t;
}

router.get('/:id', authStudent, requireObjectIds('id'), async (req, res) => {
  const t = await ownTicket(req, res);
  if (t) res.json(support.forUser(t));
});

router.post('/:id/messages', authStudent, requireObjectIds('id'), validate({ body: z.object({
  body: z.string().trim().min(1).max(10000), attachments,
}) }), wrap(async (req, res) => {
  const t = await ownTicket(req, res);
  if (t) res.json(support.forUser(await support.userReply(t, req.user, req.body.body, req.body.attachments)));
}));

router.post('/:id/close', authStudent, requireObjectIds('id'), wrap(async (req, res) => {
  const t = await ownTicket(req, res);
  if (!t) return;
  t.status = 'closed';
  t.resolvedAt = t.resolvedAt || new Date();
  t.messages.push({ from: 'system', body: 'Closed by the requester.' });
  await t.save();
  res.json(support.forUser(t));
}));

module.exports = router;
