/** User-facing knowledge routes: view a source, upload meeting transcripts. */
const express = require('express');
const router = express.Router();
const multer = require('multer');
const KnowledgeSource = require('../models/KnowledgeSource');
const KnowledgeChunk = require('../models/KnowledgeChunk');
const authStudent = require('../middleware/authStudent');
const { requireObjectIds } = require('../lib/objectId');
const knowledge = require('../services/knowledge');

const transcriptUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => cb(null, /\.(vtt|srt|txt)$/i.test(file.originalname)),
});

// POST /api/knowledge/transcripts (multipart "file", optional "title")
router.post('/transcripts', authStudent, transcriptUpload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Attach a .vtt, .srt or .txt transcript (max 5 MB).' });
  const raw = req.file.buffer.toString('utf8');
  const text = /\.(vtt|srt)$/i.test(req.file.originalname) ? knowledge.fromVtt(raw) : raw;
  const title = String(req.body.title || req.file.originalname.replace(/\.[^.]+$/, '')).trim().slice(0, 300) || 'Meeting transcript';
  try {
    const src = await knowledge.addSource({ kind: 'transcript', title, text, filename: req.file.originalname, addedBy: `user:${req.user._id}`, user: req.user._id, approved: false });
    res.status(201).json({ _id: src._id, title: src.title, status: src.status, approved: src.approved });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    throw err;
  }
});

router.get('/mine', authStudent, async (req, res) => {
  res.json(await KnowledgeSource.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(100)
    .select('title kind origin status approved chunkCount createdAt error').lean());
});

// GET /api/knowledge/:id — read an approved source (search results link here)
router.get('/:id', requireObjectIds('id'), async (req, res) => {
  const src = await KnowledgeSource.findOne({ _id: req.params.id, approved: true, status: 'ready' }).select('title kind url origin createdAt meta').lean();
  if (!src) return res.status(404).json({ error: 'Not found.' });
  const chunks = await KnowledgeChunk.find({ source: src._id }).sort({ index: 1 }).select('index text').lean();
  res.json({ ...src, chunks });
});

module.exports = router;
