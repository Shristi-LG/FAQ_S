const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const FAQ = require('../models/FAQ');
const { relatedFaqs } = require('../services/search');

const validId = (req, res, next) => (mongoose.Types.ObjectId.isValid(req.params.id)
  ? next()
  : res.status(400).json({ error: 'Invalid FAQ ID format' }));

// GET /api/faqs — all FAQs in module/question order (optionally ?batch=)
router.get('/', async (req, res) => {
  const filter = {};
  // A batch sees its own FAQs plus shared ones (batch: null).
  if (req.query.batch && mongoose.Types.ObjectId.isValid(req.query.batch)) filter.batch = { $in: [req.query.batch, null] };
  const faqs = await FAQ.find(filter).sort({ moduleNumber: 1, questionNumber: 1 }).lean();
  res.json(faqs);
});

// GET /api/faqs/:id — single FAQ (shareable detail page)
router.get('/:id', validId, async (req, res) => {
  const faq = await FAQ.findById(req.params.id).lean();
  if (!faq) return res.status(404).json({ error: 'FAQ not found' });
  res.json(faq);
});

// GET /api/faqs/:id/related — semantically similar FAQs
router.get('/:id/related', validId, async (req, res) => {
  const related = await relatedFaqs(req.params.id, Math.min(parseInt(req.query.limit) || 5, 10));
  if (!related) return res.status(404).json({ error: 'FAQ not found' });
  res.json(related);
});

// POST /api/faqs/:id/helpful — increment helpful count (rate-limited)
router.post('/:id/helpful', validId, async (req, res) => {
  const faq = await FAQ.findByIdAndUpdate(req.params.id, { $inc: { helpfulCount: 1 } }, { returnDocument: 'after' });
  if (!faq) return res.status(404).json({ error: 'FAQ not found' });
  res.json(faq);
});

module.exports = router;
