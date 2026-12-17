/**
 * Image uploads for queries and comments. Files land in Backend/uploads/images
 * with random names and are served read-only from /uploads/images/<name>.
 */
const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const authAny = require('../middleware/authAny');

const IMAGE_DIR = path.resolve(__dirname, '..', 'uploads', 'images');
fs.mkdirSync(IMAGE_DIR, { recursive: true });

const TYPES = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/gif': '.gif', 'image/webp': '.webp' };
// File signatures, so a renamed script can't pass as an image.
const MAGIC = [
  [0x89, 0x50, 0x4e, 0x47], // png
  [0xff, 0xd8, 0xff],       // jpeg
  [0x47, 0x49, 0x46, 0x38], // gif
  [0x52, 0x49, 0x46, 0x46], // webp (RIFF)
];

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => cb(null, !!TYPES[file.mimetype]),
});

// POST /api/uploads/image (multipart field "image") → { url }
router.post('/image', authAny, upload.single('image'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Attach a PNG, JPEG, GIF or WebP image (max 5 MB).' });
  const head = [...req.file.buffer.subarray(0, 4)];
  if (!MAGIC.some((sig) => sig.every((b, i) => head[i] === b))) {
    return res.status(400).json({ error: 'File is not a valid image.' });
  }
  const name = `${crypto.randomUUID()}${TYPES[req.file.mimetype]}`;
  await fs.promises.writeFile(path.join(IMAGE_DIR, name), req.file.buffer);
  res.status(201).json({ url: `/uploads/images/${name}` });
});

module.exports = router;
