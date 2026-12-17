const express = require('express');
const router = express.Router();
const { z } = require('zod');
const User = require('../models/User');
const ModerationLog = require('../models/ModerationLog');
const AdminAuditLog = require('../models/AdminAuditLog');
const authAdmin = require('../middleware/authAdmin');
const { validate } = require('../lib/validate');
const { requireObjectIds } = require('../lib/objectId');
const { anonymiseUser } = require('../services/userLifecycle');

const reasonSchema = z.object({ reason: z.string().trim().max(500).optional() });
const suspendSchema = z.object({
  days: z.coerce.number().int().min(1).max(365),
  reason: z.string().trim().max(500).optional(),
});

async function log(req, userId, action, reason = null, until = null) {
  await ModerationLog.create({ user: userId, action, reason, until, admin: req.admin._id });
}

async function loadUser(req, res) {
  const user = await User.findById(req.params.id);
  if (!user || user.isDeleted) {
    res.status(404).json({ error: 'User not found.' });
    return null;
  }
  return user;
}

// POST /api/admin/users/:id/ban
router.post('/users/:id/ban', authAdmin, requireObjectIds('id'), validate({ body: reasonSchema }), async (req, res) => {
  const user = await loadUser(req, res);
  if (!user) return;
  user.bannedAt = new Date();
  user.banReason = req.body.reason || null;
  user.tokenVersion += 1; // kill live sessions
  await user.save();
  await log(req, user._id, 'ban', req.body.reason);
  res.json({ message: 'User banned.' });
});

// POST /api/admin/users/:id/unban
router.post('/users/:id/unban', authAdmin, requireObjectIds('id'), async (req, res) => {
  const user = await loadUser(req, res);
  if (!user) return;
  user.bannedAt = null;
  user.banReason = null;
  await user.save();
  await log(req, user._id, 'unban');
  res.json({ message: 'User unbanned.' });
});

// POST /api/admin/users/:id/suspend { days, reason }
router.post('/users/:id/suspend', authAdmin, requireObjectIds('id'), validate({ body: suspendSchema }), async (req, res) => {
  const user = await loadUser(req, res);
  if (!user) return;
  const until = new Date(Date.now() + req.body.days * 24 * 60 * 60 * 1000);
  user.suspendedUntil = until;
  user.tokenVersion += 1;
  await user.save();
  await log(req, user._id, 'suspend', req.body.reason, until);
  res.json({ message: `User suspended until ${until.toISOString()}.`, until });
});

// POST /api/admin/users/:id/unsuspend
router.post('/users/:id/unsuspend', authAdmin, requireObjectIds('id'), async (req, res) => {
  const user = await loadUser(req, res);
  if (!user) return;
  user.suspendedUntil = null;
  await user.save();
  await log(req, user._id, 'unsuspend');
  res.json({ message: 'Suspension lifted.' });
});

// POST /api/admin/users/:id/warn { reason }
router.post('/users/:id/warn', authAdmin, requireObjectIds('id'), validate({ body: reasonSchema }), async (req, res) => {
  const user = await loadUser(req, res);
  if (!user) return;
  user.warningCount += 1;
  await user.save();
  await log(req, user._id, 'warn', req.body.reason);
  // Lazy-require: the notification service arrives with the notifications feature.
  try {
    const { notify } = require('../services/notify');
    await notify(user._id, 'moderation_warning', `You received a warning from the moderators${req.body.reason ? `: ${req.body.reason}` : '.'}`);
  } catch { /* notifications not available */ }
  res.json({ message: 'Warning issued.', warningCount: user.warningCount });
});

// DELETE /api/admin/users/:id — soft delete with anonymisation
router.delete('/users/:id', authAdmin, requireObjectIds('id'), async (req, res) => {
  const user = await anonymiseUser(req.params.id);
  if (!user) return res.status(404).json({ error: 'User not found.' });
  await log(req, user._id, 'delete');
  res.json({ message: 'User deleted and anonymised. Their contributions are kept.' });
});

// GET /api/admin/moderation-log?user=
router.get('/moderation-log', authAdmin, async (req, res) => {
  const filter = {};
  if (req.query.user && /^[a-f0-9]{24}$/i.test(req.query.user)) filter.user = req.query.user;
  const logs = await ModerationLog.find(filter)
    .sort({ createdAt: -1 })
    .limit(200)
    .populate('user', 'name email')
    .populate('admin', 'name email')
    .lean();
  res.json(logs);
});

// GET /api/admin/audit-log?action=&page=
router.get('/audit-log', authAdmin, async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page) || 1);
  const filter = {};
  if (req.query.action) filter.action = new RegExp(String(req.query.action).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  const [items, total] = await Promise.all([
    AdminAuditLog.find(filter).sort({ createdAt: -1 }).skip((page - 1) * 50).limit(50).lean(),
    AdminAuditLog.countDocuments(filter),
  ]);
  res.json({ items, total, page, pages: Math.ceil(total / 50) });
});


// ── Reputation controls ─────────────────────────────────────────────────────
const reputationAdmin = express.Router();
const events = require('../lib/events');

// POST /api/admin/users/:id/expert { expert: boolean }
reputationAdmin.post('/users/:id/expert', authAdmin, requireObjectIds('id'), validate({ body: z.object({ expert: z.boolean() }) }), async (req, res) => {
  const user = await User.findOne({ _id: req.params.id, isDeleted: { $ne: true } });
  if (!user) return res.status(404).json({ error: 'User not found.' });
  user.expertPromoted = req.body.expert;
  await user.save();
  if (req.body.expert) {
    await require('../services/reputation').checkBadges(user);
    await events.emit('user.promoted_expert', { user, by: 'admin' });
  }
  res.json({ message: req.body.expert ? 'Promoted to Expert.' : 'Expert status removed.' });
});

// POST /api/admin/users/:id/reputation { delta, reason }
reputationAdmin.post('/users/:id/reputation', authAdmin, requireObjectIds('id'), validate({ body: z.object({
  delta: z.number().int().min(-1000).max(1000).refine((n) => n !== 0, 'delta cannot be 0'),
  reason: z.string().trim().min(3).max(200),
}) }), async (req, res) => {
  const { award } = require('../services/reputation');
  await award(req.params.id, 'admin_adjustment', { delta: req.body.delta, note: req.body.reason });
  const user = await User.findById(req.params.id).select('reputation').lean();
  res.json({ message: 'Reputation adjusted.', reputation: user?.reputation });
});

router.use(reputationAdmin);

module.exports = router;
