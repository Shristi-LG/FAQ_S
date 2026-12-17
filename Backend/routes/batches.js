const express = require('express');
const router = express.Router();
const { z } = require('zod');
const Batch = require('../models/Batch');
const OnboardingStep = require('../models/OnboardingStep');
const User = require('../models/User');
const authStudent = require('../middleware/authStudent');
const { optionalStudent } = require('../middleware/authStudent');
const { validate } = require('../lib/validate');
const { requireObjectIds } = require('../lib/objectId');

// GET /api/batches — active batches for the picker
router.get('/batches', async (req, res) => {
  res.json(await Batch.find({ status: 'active' }).sort({ order: 1, startDate: -1 }).select('key name description startDate endDate isDefault').lean());
});

// PUT /api/me/batch { batch: id|null } — signed-in users pick their cohort
router.put('/me/batch', authStudent, validate({ body: z.object({ batch: z.string().regex(/^[a-f0-9]{24}$/i).nullable() }) }), async (req, res) => {
  if (req.body.batch && !(await Batch.exists({ _id: req.body.batch, status: 'active' }))) return res.status(400).json({ error: 'Unknown batch.' });
  await User.updateOne({ _id: req.user._id }, { batch: req.body.batch });
  res.json({ batch: req.body.batch });
});

// ── Onboarding ───────────────────────────────────────────────────────────────
function batchScope(batchId) {
  return { active: true, $or: [{ batch: null }, ...(batchId ? [{ batch: batchId }] : [])] };
}

// GET /api/onboarding?batch= → { steps:[{...,done}], resources, progress, dismissed }
router.get('/onboarding', optionalStudent, async (req, res) => {
  const batchId = req.user?.batch || (/^[a-f0-9]{24}$/i.test(req.query.batch || '') ? req.query.batch : null);
  const items = await OnboardingStep.find(batchScope(batchId)).sort({ order: 1, createdAt: 1 }).lean();
  const done = new Set((req.user?.onboarding?.completed || []).map(String));
  const steps = items.filter((i) => i.kind === 'step').map((s) => ({ ...s, done: done.has(String(s._id)) }));
  res.json({
    steps,
    resources: items.filter((i) => i.kind === 'resource'),
    progress: { done: steps.filter((s) => s.done).length, total: steps.length },
    dismissed: !!req.user?.onboarding?.dismissedAt,
  });
});

router.post('/onboarding/steps/:id/complete', authStudent, requireObjectIds('id'), async (req, res) => {
  if (!(await OnboardingStep.exists({ _id: req.params.id, kind: 'step' }))) return res.status(404).json({ error: 'Step not found.' });
  const op = req.body?.undo ? '$pull' : '$addToSet';
  await User.updateOne({ _id: req.user._id }, { [op]: { 'onboarding.completed': req.params.id } });
  res.json({ ok: true });
});

router.post('/onboarding/dismiss', authStudent, async (req, res) => {
  await User.updateOne({ _id: req.user._id }, { 'onboarding.dismissedAt': req.body?.undo ? null : new Date() });
  res.json({ ok: true });
});

module.exports = router;
