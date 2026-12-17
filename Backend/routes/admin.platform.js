/** Admin: Golden Tickets, Spurti Points, feature flags and app settings. */
const express = require('express');
const router = express.Router();
const { z } = require('zod');
const GoldenTicket = require('../models/GoldenTicket');
const GoldenTicketLog = require('../models/GoldenTicketLog');
const authAdmin = require('../middleware/authAdmin');
const { validate } = require('../lib/validate');
const { requireObjectIds } = require('../lib/objectId');
const config = require('../lib/config');
const golden = require('../services/golden');

const noteSchema = z.object({ note: z.string().trim().max(5000).optional() });

router.get('/golden', authAdmin, async (req, res) => {
  const status = ['open', 'resolved', 'rejected'].includes(req.query.status) ? req.query.status : 'open';
  const sort = status === 'open' ? { spSpent: -1, createdAt: 1 } : { resolvedAt: -1 };
  res.json(await GoldenTicket.find({ status }).sort(sort).limit(200).populate('user', 'name email').populate('resolvedBy', 'name').lean());
});

for (const outcome of ['resolved', 'rejected']) {
  const path = outcome === 'resolved' ? 'resolve' : 'reject';
  router.post(`/golden/:id/${path}`, authAdmin, requireObjectIds('id'), validate({ body: noteSchema }), async (req, res) => {
    try {
      const ticket = await golden.decide(req.params.id, req.admin, outcome, req.body.note);
      res.json({ message: `Ticket ${outcome}.`, ticket });
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      throw err;
    }
  });
}

router.get('/golden-logs', authAdmin, async (req, res) => {
  const filter = req.query.user && /^[a-f0-9]{24}$/i.test(req.query.user) ? { user: req.query.user } : {};
  res.json(await GoldenTicketLog.find(filter).sort({ createdAt: -1 }).limit(300)
    .populate('user', 'name').populate('ticket', 'title').populate('admin', 'name').lean());
});

// POST /api/admin/users/:id/spurti { delta, reason }
router.post('/users/:id/spurti', authAdmin, requireObjectIds('id'), validate({ body: z.object({
  delta: z.number().int().min(-10000).max(10000).refine((n) => n !== 0, 'delta cannot be 0'),
  reason: z.string().trim().min(3).max(200),
}) }), async (req, res) => {
  const balance = await golden.grant(req.params.id, req.body.delta, { admin: req.admin._id, note: req.body.reason });
  res.json({ message: 'Spurti Points updated.', balance });
});

// ── Feature flags & settings ───────────────────────────────────────────────
router.get('/features', authAdmin, async (req, res) => {
  const flags = await config.allFlags();
  const settings = await Promise.all(Object.entries(config.SETTINGS).map(async ([key, def]) => ({ key, label: def.label, type: def.type, default: def.default, value: await config.getSetting(key) })));
  res.json({
    flags: Object.entries(config.FLAGS).map(([key, def]) => ({ key, label: def.label, default: def.default, enabled: flags[key] })),
    settings,
  });
});

router.put('/features/:key', authAdmin, validate({ body: z.object({ enabled: z.boolean() }) }), async (req, res) => {
  await config.setFlag(req.params.key, req.body.enabled, req.admin.email);
  res.json({ key: req.params.key, enabled: req.body.enabled });
});

router.put('/settings/:key', authAdmin, validate({ body: z.object({ value: z.any() }) }), async (req, res) => {
  await config.setSetting(req.params.key, req.body.value, req.admin.email);
  res.json({ key: req.params.key, value: req.body.value });
});

module.exports = router;
