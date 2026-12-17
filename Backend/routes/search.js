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

/** Hook for search analytics (installed by the analytics feature). */
const hooks = { afterSearch: null };

// GET /api/search?q=&limit=&sources= — public hybrid search
router.get('/', optionalStudent, validate({ query: searchSchema }), async (req, res) => {
  const { q, limit, sources } = req.validated.query;
  const started = Date.now();
  const opts = { limit, sources: sources ? sources.split(',').map((s) => s.trim()) : undefined };
  if (req.query.batch && /^[a-f0-9]{24}$/i.test(req.query.batch)) opts.faqFilter = { batch: req.query.batch };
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

module.exports = router;
module.exports.hooks = hooks;
