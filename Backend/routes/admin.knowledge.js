const express = require('express');
const router = express.Router();
const multer = require('multer');
const { z } = require('zod');
const KnowledgeSource = require('../models/KnowledgeSource');
const KnowledgeInsight = require('../models/KnowledgeInsight');
const ZoomJob = require('../models/ZoomJob');
const authAdmin = require('../middleware/authAdmin');
const { validate } = require('../lib/validate');
const { requireObjectIds } = require('../lib/objectId');
const knowledge = require('../services/knowledge');
const zoom = require('../services/zoom');

const by = (req) => `admin:${req.admin.email}`;
const wrap = (fn) => async (req, res) => {
  try { await fn(req, res); } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    throw err;
  }
};
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 10 },
  fileFilter: (req, file, cb) => cb(null, /\.(txt|md|markdown|vtt|srt|html?|csv)$/i.test(file.originalname)),
});

router.get('/knowledge', authAdmin, async (req, res) => {
  const filter = {};
  if (req.query.pending === '1') filter.approved = false;
  const items = await KnowledgeSource.find(filter).sort({ createdAt: -1 }).limit(300).populate('user', 'name email').lean();
  const counts = await KnowledgeInsight.aggregate([{ $match: { status: 'pending' } }, { $group: { _id: '$source', n: { $sum: 1 } } }]);
  const pending = new Map(counts.map((c) => [String(c._id), c.n]));
  res.json(items.map((s) => ({ ...s, pendingInsights: pending.get(String(s._id)) || 0 })));
});

router.post('/knowledge/upload', authAdmin, upload.array('files', 10), wrap(async (req, res) => {
  if (!req.files?.length) return res.status(400).json({ error: 'Attach .txt, .md, .vtt, .srt, .html or .csv files (max 5 MB each).' });
  const out = [];
  for (const f of req.files) {
    const { kind, text } = knowledge.textFromFile(f);
    try {
      const src = await knowledge.addSource({ kind, text, title: f.originalname.replace(/\.[^.]+$/, ''), filename: f.originalname, addedBy: by(req), approved: true });
      out.push({ _id: src._id, title: src.title, ok: true });
    } catch (err) { out.push({ title: f.originalname, ok: false, error: err.message }); }
  }
  res.status(201).json(out);
}));

router.post('/knowledge/webpage', authAdmin, validate({ body: z.object({ url: z.string().url().max(2000), title: z.string().trim().max(300).optional() }) }), wrap(async (req, res) => {
  const page = await knowledge.fetchPage(req.body.url);
  const src = await knowledge.addSource({ kind: 'webpage', origin: 'web', url: req.body.url, title: req.body.title || page.title || req.body.url, text: page.text, addedBy: by(req), approved: true });
  res.status(201).json(src);
}));

router.post('/knowledge/:id/approve', authAdmin, requireObjectIds('id'), validate({ body: z.object({ approved: z.boolean() }) }), wrap(async (req, res) => {
  res.json(await knowledge.setApproved(req.params.id, req.body.approved));
}));

router.post('/knowledge/:id/reprocess', authAdmin, requireObjectIds('id'), wrap(async (req, res) => {
  res.json(await knowledge.processSource(req.params.id));
}));

router.post('/knowledge/:id/extract', authAdmin, requireObjectIds('id'), wrap(async (req, res) => {
  res.json(await knowledge.extractInsights(req.params.id));
}));

router.delete('/knowledge/:id', authAdmin, requireObjectIds('id'), async (req, res) => {
  await knowledge.removeSource(req.params.id);
  res.json({ message: 'Deleted.' });
});

// ── Extracted Q&A ────────────────────────────────────────────────────────────
router.get('/knowledge-insights', authAdmin, async (req, res) => {
  const status = ['pending', 'approved', 'rejected', 'promoted'].includes(req.query.status) ? req.query.status : 'pending';
  const filter = { status };
  if (req.query.source) filter.source = req.query.source;
  res.json(await KnowledgeInsight.find(filter).sort({ confidence: -1, createdAt: -1 }).limit(200).populate('source', 'title kind').lean());
});

for (const action of ['approve', 'reject']) {
  router.post(`/knowledge-insights/:id/${action}`, authAdmin, requireObjectIds('id'), async (req, res) => {
    const i = await KnowledgeInsight.findByIdAndUpdate(req.params.id, { status: action === 'approve' ? 'approved' : 'rejected', reviewedBy: by(req) }, { returnDocument: 'after' });
    if (!i) return res.status(404).json({ error: 'Not found.' });
    res.json(i);
  });
}

router.post('/knowledge-insights/:id/promote', authAdmin, requireObjectIds('id'), validate({ body: z.object({
  question: z.string().trim().min(5).max(500).optional(),
  answer: z.string().trim().min(3).max(10000).optional(),
  category: z.string().trim().min(1).max(100).optional(),
}) }), wrap(async (req, res) => {
  res.status(201).json(await knowledge.promoteInsight(req.params.id, by(req), req.body));
}));

// ── Zoom import jobs (dead-letter queue) ─────────────────────────────────────
router.get('/zoom/jobs', authAdmin, async (req, res) => {
  const status = ['pending', 'processing', 'done', 'dead'].includes(req.query.status) ? req.query.status : 'dead';
  res.json({ configured: zoom.configured(), jobs: await ZoomJob.find({ status }).sort({ updatedAt: -1 }).limit(100).populate('user', 'name email').lean() });
});

router.post('/zoom/jobs/:id/retry', authAdmin, requireObjectIds('id'), wrap(async (req, res) => {
  res.json(await zoom.retryJob(req.params.id));
}));

module.exports = router;
