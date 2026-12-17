const express = require('express');
const router = express.Router();
const { z } = require('zod');
const { validate } = require('../lib/validate');
const { optionalStudent } = require('../middleware/authStudent');
const { hybridSearch, suggest } = require('../services/search');

const searchSchema = z.object({
  q: z.string().trim().min(1, 'q is required').max(500),
  limit: z.coerce.number().int().min(1).max(50).default(10),
  sources: z.string().optional(), // comma list: faq,community,knowledge
});

const { logSearch, reportMissing } = require('../services/searchAnalytics');
const SearchLog = require('../models/SearchLog');

/** Post-search hook (analytics). Replaceable in tests. */
const hooks = { afterSearch: logSearch };

// GET /api/search?q=&limit=&sources= — public hybrid search
router.get('/', optionalStudent, validate({ query: searchSchema }), async (req, res) => {
  const { q, limit, sources } = req.validated.query;
  const started = Date.now();
  const opts = { limit, sources: sources ? sources.split(',').map((s) => s.trim()) : undefined };
  if (req.query.batch && /^[a-f0-9]{24}$/i.test(req.query.batch)) opts.faqFilter = { batch: { $in: [req.query.batch, null] } }; // batch + shared FAQs
  const { results, semantic } = await hybridSearch(q, opts);
  const latencyMs = Date.now() - started;
  let searchId = null;
  if (hooks.afterSearch) {
    searchId = await hooks.afterSearch({ req, q, results, latencyMs, semantic }).catch(() => null);
  }
  res.json({ query: q, results, semantic, latencyMs, searchId });
});

// GET /api/search/suggest?q= — typeahead
router.get('/suggest', validate({ query: z.object({ q: z.string().trim().max(200).default('') }) }), async (req, res) => {
  res.json(await suggest(req.validated.query.q));
});

// POST /api/search/report-missing { q, note? } — "Report missing FAQ"
router.post('/report-missing', optionalStudent, validate({ body: z.object({
  q: z.string().trim().min(3, 'Search is too short to report.').max(500),
  note: z.string().trim().max(500).optional(),
}) }), async (req, res) => {
  const item = await reportMissing({ q: req.body.q, note: req.body.note, userId: req.user?._id });
  res.status(201).json({ message: 'Thanks — the team will add an answer for this.', id: item._id, reportCount: item.reportCount });
});

// POST /api/search/:id/click { id, type } — click-through tracking
router.post('/:searchId/click', validate({ body: z.object({ id: z.string().max(64), type: z.string().max(20) }) }), async (req, res) => {
  if (/^[a-f0-9]{24}$/i.test(req.params.searchId)) {
    await SearchLog.updateOne({ _id: req.params.searchId, clicked: null }, { clicked: { id: req.body.id, type: req.body.type } });
  }
  res.status(204).end();
});

module.exports = router;
module.exports.hooks = hooks;
