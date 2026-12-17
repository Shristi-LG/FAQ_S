/** POST /api/ask-ai — chat assistant answering from the FAQ, with sources. */
const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const multer = require('multer');
const { z } = require('zod');
const AiUsage = require('../models/AiUsage');
const { optionalStudent } = require('../middleware/authStudent');
const { requireFeature, getSetting } = require('../lib/config');
const rag = require('../services/ai/rag');
const { getConfig } = require('../services/ai/client');

const ALLOWED = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/pdf', 'text/plain', 'text/markdown', 'text/csv']);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 4 },
  fileFilter: (req, file, cb) => cb(null, ALLOWED.has(file.mimetype)),
});
const bodySchema = z.object({ question: z.string().trim().min(3).max(2000) });

const today = () => new Date().toISOString().slice(0, 10);
const visitorKey = (req) => crypto.createHash('sha256').update(`${req.ip}|${process.env.JWT_SECRET || ''}`).digest('hex').slice(0, 32);

router.use(requireFeature('ai_assistant'));

// GET /api/ask-ai/status → { available, remaining (signed-out only) }
router.get('/status', optionalStudent, async (req, res) => {
  const cfg = await getConfig('ask');
  if (req.user) return res.json({ available: cfg.configured, remaining: null });
  const quota = await getSetting('ai.anonymousDailyQuota');
  const u = await AiUsage.findOne({ key: visitorKey(req), day: today() }).lean();
  res.json({ available: cfg.configured, remaining: Math.max(0, quota - (u?.count || 0)) });
});

router.post('/', optionalStudent, upload.array('files', 4), async (req, res) => {
  const parsed = bodySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Ask a question of 3 to 2000 characters.' });
  const { question } = parsed.data;

  let remaining = null;
  if (!req.user) {
    const quota = await getSetting('ai.anonymousDailyQuota');
    const u = await AiUsage.findOneAndUpdate(
      { key: visitorKey(req), day: today() }, { $inc: { count: 1 } }, { upsert: true, returnDocument: 'after' }
    );
    if (u.count > quota) return res.status(429).json({ error: `Signed-out visitors can ask ${quota} questions a day. Sign in to keep asking.`, remaining: 0 });
    remaining = quota - u.count;
  }

  const attachments = (req.files || []).map((f) => ({ mimetype: f.mimetype, buffer: f.buffer, name: f.originalname }));
  try {
    const r = await rag.answer(question, { attachments, ref: req.user?._id });
    res.json({ answer: r.answer, answerable: r.answerable, confidence: r.confidence, sources: r.sources, remaining });
  } catch (err) {
    // Don't charge a signed-out visitor for our failure.
    if (!req.user) await AiUsage.updateOne({ key: visitorKey(req), day: today() }, { $inc: { count: -1 } });
    res.status(err.status || 502).json({ error: err.status === 503 ? 'The AI assistant is not available right now.' : err.message });
  }
});

module.exports = router;
