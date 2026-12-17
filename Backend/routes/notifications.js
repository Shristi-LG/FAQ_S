const express = require('express');
const router = express.Router();
const { z } = require('zod');
const Notification = require('../models/Notification');
const NotificationSettings = require('../models/NotificationSettings');
const authStudent = require('../middleware/authStudent');
const { validate } = require('../lib/validate');
const { requireObjectIds } = require('../lib/objectId');
const { TYPES } = require('../lib/notificationTypes');
const { smsConfigured } = require('../services/notify');
const { emailConfigured } = require('../services/email');

router.use(authStudent);

// GET /api/notifications?page=&unread=1
router.get('/', async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page) || 1);
  const filter = { notifiedUser: req.user._id };
  if (req.query.unread === '1') filter.read = false;
  const [items, total, unread] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).skip((page - 1) * 30).limit(30).lean(),
    Notification.countDocuments(filter),
    Notification.countDocuments({ notifiedUser: req.user._id, read: false }),
  ]);
  res.json({ items, total, unread, page, pages: Math.ceil(total / 30) });
});

router.get('/unread-count', async (req, res) => {
  res.json({ unread: await Notification.countDocuments({ notifiedUser: req.user._id, read: false }) });
});

router.post('/read-all', async (req, res) => {
  const r = await Notification.updateMany({ notifiedUser: req.user._id, read: false }, { read: true });
  res.json({ updated: r.modifiedCount });
});

router.post('/:id/read', requireObjectIds('id'), async (req, res) => {
  await Notification.updateOne({ _id: req.params.id, notifiedUser: req.user._id }, { read: true });
  res.json({ ok: true });
});

router.delete('/:id', requireObjectIds('id'), async (req, res) => {
  await Notification.deleteOne({ _id: req.params.id, notifiedUser: req.user._id });
  res.json({ ok: true });
});

// GET /api/notifications/settings — every type with effective channels
router.get('/settings', async (req, res) => {
  const s = await NotificationSettings.findOne({ user: req.user._id }).lean();
  res.json({
    phone: s?.phone || null,
    channelsAvailable: { inApp: true, email: emailConfigured(), sms: smsConfigured() },
    types: Object.entries(TYPES).map(([type, t]) => ({ type, label: t.label, ...t.defaults, ...(s?.prefs?.[type] || {}) })),
  });
});

const channelSchema = z.object({ inApp: z.boolean(), email: z.boolean(), sms: z.boolean() }).partial();

// PUT /api/notifications/settings { prefs: { type: {inApp,email,sms} }, phone }
router.put('/settings', validate({ body: z.object({
  prefs: z.record(z.string(), channelSchema).optional(),
  phone: z.string().trim().regex(/^\+[1-9]\d{7,14}$/, 'Phone must be in international format, e.g. +919876543210').nullable().optional().or(z.literal('')),
}) }), async (req, res) => {
  const update = {};
  for (const [type, ch] of Object.entries(req.body.prefs || {})) {
    if (!TYPES[type]) return res.status(400).json({ error: `Unknown notification type: ${type}` });
    for (const [k, v] of Object.entries(ch)) update[`prefs.${type}.${k}`] = v;
  }
  if (req.body.phone !== undefined) update.phone = req.body.phone || null;
  await NotificationSettings.updateOne({ user: req.user._id }, { $set: update }, { upsert: true });
  res.json({ message: 'Notification settings saved.' });
});

module.exports = router;
