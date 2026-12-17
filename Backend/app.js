const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const cookieParser = require('cookie-parser');
const path = require('path');
const rateLimit = require('express-rate-limit');

const isTest = process.env.NODE_ENV === 'test';

// ─── Rate Limiters ─────────────────────────────────────────────────────────
// All limiters are disabled under NODE_ENV=test so integration tests can run
// many requests from one IP.
function limiter(opts) {
  return rateLimit({ standardHeaders: true, legacyHeaders: false, ...opts, skip: (req) => isTest || (opts.skip ? opts.skip(req) : false) });
}

const generalLimiter = limiter({
  windowMs: 15 * 60 * 1000,
  max: 200,
  message: 'Too many requests from this IP, please try again later',
  skip: (req) => req.method === 'GET',
});
const authLimiter = limiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { error: 'Too many login attempts. Try again in 15 minutes.' },
});
const similarityLimiter = limiter({ windowMs: 60 * 1000, max: 60 });
const postLimiter = limiter({
  windowMs: 60 * 1000,
  max: 5,
  message: 'Too many POST requests, please try again later',
  skip: (req) => req.method !== 'POST',
});
const searchLimiter = limiter({ windowMs: 60 * 1000, max: 120 });
const communityLimiter = limiter({ windowMs: 60 * 1000, max: 60, skip: (req) => req.method === 'GET' });
const uploadLimiter = limiter({ windowMs: 60 * 60 * 1000, max: 30, skip: (req) => req.method === 'GET' });
const aiLimiter = limiter({ windowMs: 60 * 1000, max: 20 });

// Event subscribers (reputation, notifications, …) register on require.
function loadSubscribers() {
  require('./services/reputation');
  require('./services/notify');
  require('./services/golden');
  require('./services/freshness');
  require('./services/ai/autoAnswer');
  require('./services/ai/faqAudit');
  require('./services/knowledge');
  require('./services/zoom');
}

function createApp() {
  loadSubscribers();
  const app = express();
  app.set('trust proxy', 1);

  // ─── Core Middleware ──────────────────────────────────────────────────────
  // rawBody is kept for webhook signature checks (Zoom).
  app.use(express.json({ limit: '1mb', verify: (req, res, buf) => { if (req.originalUrl.startsWith('/api/zoom/webhook')) req.rawBody = buf.toString('utf8'); } }));
  app.use(cookieParser());
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cors({
    origin(origin, callback) {
      const configuredOrigins = (process.env.CLIENT_URL || 'http://localhost:5173')
        .split(',')
        .map((url) => url.trim())
        .filter(Boolean);
      const devOrigins = ['http://localhost:5173', 'http://localhost:5174', 'http://localhost:5175'];
      const allowedOrigins = new Set([
        ...configuredOrigins,
        ...(process.env.NODE_ENV === 'production' ? [] : devOrigins),
      ]);
      if (!origin) return callback(null, true);
      if (allowedOrigins.has(origin)) return callback(null, true);
      return callback(new Error('Not allowed by CORS'));
    },
    credentials: true,
  }));

  if (!isTest) {
    morgan.token('sanitized-url', (req) => req.originalUrl.replace(/token=\w+/gi, 'token=***'));
    app.use(morgan(':method :sanitized-url :status :response-time ms'));
  }

  // ─── No-cache + Rate limit for all /api routes ────────────────────────────
  app.use('/api', generalLimiter);
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
    res.set('Pragma', 'no-cache');
    res.set('Expires', '0');
    next();
  });

  // Uploaded files (images, documents) are served read-only.
  app.use('/uploads', express.static(path.resolve(__dirname, 'uploads'), { fallthrough: false, index: false }));

  // ─── Routes ───────────────────────────────────────────────────────────────
  app.use('/api/health',                           require('./routes/health'));
  app.use('/api/faqs',        postLimiter,         require('./routes/faq'));
  app.use('/api/search',      searchLimiter,       require('./routes/search'));
  app.use('/api/auth/login',  authLimiter);
  app.use('/api/auth',                             require('./routes/auth'));
  app.use('/api/admin/auth/login', authLimiter);
  app.use('/api/admin/auth',                       require('./routes/admin.auth'));
  app.use('/api/categories',                       require('./routes/categories'));
  app.use('/api/queries',                          require('./routes/queries'));
  app.use('/api/similarity',  similarityLimiter,   require('./routes/similarity'));
  app.use('/api/cache',                            require('./routes/cache'));
  app.use('/api/drafts',                           require('./routes/drafts'));
  app.use('/api/answers',                          require('./routes/answers'));
  app.use('/api/community',   communityLimiter,        require('./routes/community'));
  app.use('/api/golden',      communityLimiter,    require('./routes/golden'));
  app.get('/api/features', async (req, res) => res.json(await require('./lib/config').allFlags()));
  app.use('/api/ask-ai',      aiLimiter,          require('./routes/ai'));
  app.use('/api/knowledge',   uploadLimiter,       require('./routes/knowledge'));
  app.use('/api/zoom',                             require('./routes/zoom'));
  app.use('/api',                                  require('./routes/batches'));
  app.use('/api/support',     communityLimiter,    require('./routes/support'));
  app.use('/api/freshness',   communityLimiter,    require('./routes/freshness'));
  app.use('/api/notifications',                    require('./routes/notifications'));
  app.use('/api/reputation',                       require('./routes/reputation'));
  app.use('/api/uploads',     uploadLimiter,        require('./routes/uploads'));
  app.use('/api/admin',                            require('./lib/audit').auditAdminMutations);
  app.use('/api/admin',                            require('./routes/admin.moderation'));
  app.use('/api/admin',                            require('./routes/admin.reports'));
  app.use('/api/admin',                            require('./routes/admin.platform'));
  app.use('/api/admin',                            require('./routes/admin.review'));
  app.use('/api/admin',                            require('./routes/admin.ai'));
  app.use('/api/admin',                            require('./routes/admin.support'));
  app.use('/api/admin',                            require('./routes/admin.knowledge'));
  app.use('/api/admin',                            require('./routes/admin.batches'));
  app.use('/api/admin',                            require('./routes/admin.content'));
  app.use('/api/admin',                            require('./routes/admin.queries'));

  // Legacy health path kept for existing uptime checks.
  app.get('/health', (req, res) => {
    res.json({ status: 'ok', service: 'faq-unified-backend', env: process.env.NODE_ENV || 'development' });
  });

  // ─── 404 ──────────────────────────────────────────────────────────────────
  app.use((req, res) => {
    res.status(404).json({ error: 'Endpoint not found' });
  });

  // ─── Error Handler ────────────────────────────────────────────────────────
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.status === 429) return res.status(429).json({ error: 'Too many requests' });
    if (err.message === 'Not allowed by CORS') return res.status(403).json({ error: 'CORS policy violation' });
    if (err.name === 'MulterError') return res.status(400).json({ error: err.message });
    if (err.name === 'CastError') return res.status(400).json({ error: 'Invalid ID.' });
    if (process.env.NODE_ENV === 'development') console.error(err);
    const status = err.status || err.statusCode || 500;
    return res.status(status).json({ error: status >= 500 && process.env.NODE_ENV === 'production' ? 'Internal server error' : err.message || 'Internal server error' });
  });

  return app;
}

module.exports = { createApp, limiters: { searchLimiter, aiLimiter, postLimiter, communityLimiter } };
