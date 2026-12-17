const express = require('express');
const router = express.Router();
const { z } = require('zod');
const Batch = require('../models/Batch');
const FAQ = require('../models/FAQ');
const OnboardingStep = require('../models/OnboardingStep');
const authAdmin = require('../middleware/authAdmin');
const { validate } = require('../lib/validate');
const { requireObjectIds } = require('../lib/objectId');
const { invalidateVectors } = require('../services/search');

const oid = z.string().regex(/^[a-f0-9]{24}$/i);
const batchBody = z.object({
  key: z.string().regex(/^[a-z0-9][a-z0-9-]{1,39}$/),
  name: z.string().trim().min(2).max(80),
  description: z.string().max(500).optional(),
  startDate: z.coerce.date().nullable().optional(),
  endDate: z.coerce.date().nullable().optional(),
  isDefault: z.boolean().optional(),
  order: z.number().int().optional(),
});

router.get('/batches', authAdmin, async (req, res) => {
  const batches = await Batch.find().sort({ status: 1, order: 1, startDate: -1 }).lean();
  const counts = await FAQ.aggregate([{ $group: { _id: '$batch', n: { $sum: 1 } } }]);
  const by = new Map(counts.map((c) => [String(c._id), c.n]));
  res.json({ shared: by.get('null') || 0, batches: batches.map((b) => ({ ...b, faqCount: by.get(String(b._id)) || 0 })) });
});

router.post('/batches', authAdmin, validate({ body: batchBody }), async (req, res) => {
  try {
    if (await Batch.exists({ key: req.body.key })) return res.status(409).json({ error: 'A batch with that key exists.' });
    if (req.body.isDefault) await Batch.updateMany({}, { isDefault: false });
    res.status(201).json(await Batch.create(req.body));
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: 'A batch with that key exists.' });
    throw err;
  }
});

router.put('/batches/:id', authAdmin, requireObjectIds('id'), validate({ body: batchBody.partial().extend({ status: z.enum(['active', 'archived']).optional() }) }), async (req, res) => {
  if (req.body.isDefault) await Batch.updateMany({ _id: { $ne: req.params.id } }, { isDefault: false });
  const b = await Batch.findByIdAndUpdate(req.params.id, req.body, { returnDocument: 'after', runValidators: true });
  if (!b) return res.status(404).json({ error: 'Batch not found.' });
  res.json(b);
});

// POST /api/admin/faqs/batch { faqIds, batch: id|null, mode: move|copy }
// move: reassign (null = shared by every batch); copy: duplicate into the target batch.
router.post('/faqs/batch', authAdmin, validate({ body: z.object({
  faqIds: z.array(oid).min(1).max(500),
  batch: oid.nullable(),
  mode: z.enum(['move', 'copy']).default('move'),
}) }), async (req, res) => {
  const { faqIds, batch, mode } = req.body;
  if (batch && !(await Batch.exists({ _id: batch }))) return res.status(400).json({ error: 'Unknown batch.' });
  if (mode === 'move') {
    const r = await FAQ.updateMany({ _id: { $in: faqIds } }, { batch });
    invalidateVectors('faq');
    return res.json({ moved: r.modifiedCount });
  }
  if (!batch) return res.status(400).json({ error: 'Choose a batch to copy into.' });
  const { createFaq } = require('../services/faqService');
  const src = await FAQ.find({ _id: { $in: faqIds } }).lean();
  let copied = 0;
  for (const f of src) {
    if (String(f.batch) === String(batch)) continue;
    await createFaq({ question: f.question, answer: f.answer, category: f.category, tags: f.tags, freshnessTier: f.freshnessTier, batch });
    copied += 1;
  }
  res.json({ copied });
});

// ── Onboarding content ───────────────────────────────────────────────────────
const stepBody = z.object({
  kind: z.enum(['step', 'resource']),
  title: z.string().trim().min(2).max(150),
  description: z.string().max(1000).optional(),
  actionLabel: z.string().max(60).optional(),
  actionUrl: z.string().max(500).refine((u) => !u || u.startsWith('/') || /^https:\/\//.test(u), 'Use an internal path (/…) or an https:// link').optional(),
  icon: z.string().max(40).optional(),
  batch: oid.nullable().optional(),
  order: z.number().int().optional(),
  active: z.boolean().optional(),
});

router.get('/onboarding', authAdmin, async (req, res) => {
  res.json(await OnboardingStep.find().sort({ kind: 1, order: 1, createdAt: 1 }).populate('batch', 'name').lean());
});
router.post('/onboarding', authAdmin, validate({ body: stepBody }), async (req, res) => {
  res.status(201).json(await OnboardingStep.create(req.body));
});
router.put('/onboarding/:id', authAdmin, requireObjectIds('id'), validate({ body: stepBody.partial() }), async (req, res) => {
  const s = await OnboardingStep.findByIdAndUpdate(req.params.id, req.body, { returnDocument: 'after', runValidators: true });
  if (!s) return res.status(404).json({ error: 'Not found.' });
  res.json(s);
});
router.delete('/onboarding/:id', authAdmin, requireObjectIds('id'), async (req, res) => {
  await OnboardingStep.deleteOne({ _id: req.params.id });
  res.json({ message: 'Deleted.' });
});

module.exports = router;
