const express = require('express');
const router = express.Router();
const ZoomConnection = require('../models/ZoomConnection');
const ZoomJob = require('../models/ZoomJob');
const authStudent = require('../middleware/authStudent');
const { isEnabled } = require('../lib/config');
const zoom = require('../services/zoom');

const clientUrl = () => (process.env.CLIENT_URL || 'http://localhost:5173').split(',')[0].trim();

// Zoom calls this; it must answer even when signed out. Signature-checked.
router.post('/webhook', async (req, res) => {
  if (!zoom.configured()) return res.status(404).end();
  if (!zoom.verifySignature(req.rawBody, req.get('x-zm-request-timestamp'), req.get('x-zm-signature'))) {
    return res.status(401).json({ error: 'Bad signature.' });
  }
  const { event, payload } = req.body || {};
  if (event === 'endpoint.url_validation') return res.json(zoom.urlValidation(payload?.plainToken || ''));
  if (event === 'recording.completed' && (await isEnabled('zoom'))) {
    const r = await zoom.onRecordingCompleted(req.body);
    return res.json(r);
  }
  res.json({ ignored: event });
});

router.use(async (req, res, next) => {
  if (!(await isEnabled('zoom'))) return res.status(404).json({ error: 'This feature is turned off.' });
  next();
});

router.get('/status', authStudent, async (req, res) => {
  const conn = await ZoomConnection.findOne({ user: req.user._id }).lean();
  const jobs = conn ? await ZoomJob.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(10).select('topic status attempts lastError createdAt source').lean() : [];
  res.json({ configured: zoom.configured(), connected: !!conn, zoomEmail: conn?.zoomEmail || null, jobs });
});

router.get('/connect', authStudent, (req, res) => {
  if (!zoom.configured()) return res.status(503).json({ error: 'Zoom is not configured on this server.' });
  res.json({ url: zoom.authorizeUrl(req.user._id) });
});

// Zoom redirects the browser here after consent.
router.get('/callback', async (req, res) => {
  try {
    await zoom.handleCallback(String(req.query.code || ''), String(req.query.state || ''));
    res.redirect(`${clientUrl()}/account?zoom=connected#zoom`);
  } catch (err) {
    res.redirect(`${clientUrl()}/account?zoom=error&reason=${encodeURIComponent(err.message)}#zoom`);
  }
});

router.delete('/connection', authStudent, async (req, res) => {
  await ZoomConnection.deleteOne({ user: req.user._id });
  res.json({ message: 'Zoom disconnected.' });
});

module.exports = router;
