const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const pkg = require('../package.json');

const DB_STATES = ['disconnected', 'connected', 'connecting', 'disconnecting'];
const startedAt = new Date();

// GET /api/health — liveness + DB state + build info
router.get('/', (req, res) => {
  const db = DB_STATES[mongoose.connection.readyState] || 'unknown';
  res.status(db === 'connected' ? 200 : 503).json({
    status: db === 'connected' ? 'ok' : 'degraded',
    db,
    version: pkg.version,
    commit: process.env.GIT_COMMIT || null,
    env: process.env.NODE_ENV || 'development',
    uptimeSeconds: Math.round(process.uptime()),
    startedAt,
    time: new Date(),
  });
});

module.exports = router;
