const express = require('express');
const router = express.Router();
const { z } = require('zod');
const GoldenTicket = require('../models/GoldenTicket');
const authStudent = require('../middleware/authStudent');
const authAny = require('../middleware/authAny');
const { validate } = require('../lib/validate');
const { requireObjectIds } = require('../lib/objectId');
const { requireFeature } = require('../lib/config');
const golden = require('../services/golden');

router.use(requireFeature('golden_ticket'));

// GET /api/golden/status — my SP balance, limits and cooldown
router.get('/status', authStudent, async (req, res) => {
  res.json(await golden.status(req.user._id));
});

// POST /api/golden { title, description, sp, queryId? }
router.post('/', authStudent, validate({ body: z.object({
  title: z.string().trim().min(5, 'Title must be at least 5 characters.').max(200),
  description: z.string().trim().min(10, 'Describe the problem in at least 10 characters.').max(5000),
  sp: z.coerce.number().int().min(1),
  queryId: z.string().regex(/^[a-f0-9]{24}$/i).nullable().optional(),
}) }), async (req, res) => {
  try {
    const { ticket, balance } = await golden.submit(req.user, req.body);
    res.status(201).json({ ticket, balance });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message, code: err.code, nextAllowedAt: err.nextAllowedAt });
    throw err;
  }
});

// GET /api/golden/queue — live escalation queue (anonymous for non-admins)
router.get('/queue', authAny, async (req, res) => {
  const open = await GoldenTicket.find({ status: 'open' }).sort({ spSpent: -1, createdAt: 1 }).limit(100)
    .populate(req.admin ? { path: 'user', select: 'name email' } : null).lean();
  res.json(open.map((t, i) => ({
    _id: t._id,
    position: i + 1,
    title: t.title,
    spSpent: t.spSpent,
    createdAt: t.createdAt,
    mine: !!req.user && String(t.user?._id || t.user) === String(req.user._id),
    ...(req.admin ? { user: t.user, description: t.description } : {}),
  })));
});

// GET /api/golden/mine
router.get('/mine', authStudent, async (req, res) => {
  res.json(await GoldenTicket.find({ user: req.user._id }).sort({ createdAt: -1 }).lean());
});

// GET /api/golden/:id — owner or admin
router.get('/:id', authAny, requireObjectIds('id'), async (req, res) => {
  const t = await GoldenTicket.findById(req.params.id).populate('user', 'name').lean();
  if (!t || (!req.admin && String(t.user._id) !== String(req.user._id))) return res.status(404).json({ error: 'Ticket not found.' });
  let position = null;
  if (t.status === 'open') {
    position = 1 + await GoldenTicket.countDocuments({ status: 'open', $or: [{ spSpent: { $gt: t.spSpent } }, { spSpent: t.spSpent, createdAt: { $lt: t.createdAt } }] });
  }
  res.json({ ...t, position });
});

module.exports = router;
