const mongoose = require('mongoose');
const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.resolve(__dirname, '.env') });

// ─── Env Validation ────────────────────────────────────────────────────────
function validateEnv() {
  const required = ['MONGODB_URI', 'CLIENT_URL', 'JWT_STUDENT_SECRET', 'JWT_ADMIN_SECRET'];
  for (const key of required) {
    if (!process.env[key]) {
      console.error(`❌ Missing required env var: ${key}`);
      process.exit(1);
    }
  }
  console.log('✅ Environment variables validated');
}
validateEnv();

const { createApp } = require('./app');
const app = createApp();

// ─── DB + Server Start ─────────────────────────────────────────────────────
const PORT = process.env.PORT || 5002;
const MONGODB_URI = process.env.MONGODB_URI;

if (MONGODB_URI.includes('your_mongodb_cluster_connection_string_here')) {
  console.warn('⚠️  WARNING: MONGODB_URI is not set properly. Connection will fail.');
  process.exit(1);
}

mongoose.connect(MONGODB_URI, {
  serverSelectionTimeoutMS: 5000,
  retryWrites: true,
  w: 'majority',
})
  .then(() => {
    console.log('✅ MongoDB connected securely');
    const server = require('http').createServer(app);
    require('./lib/socket').attach(server);
    server.listen(PORT, () => {
      console.log(`✅ Unified backend running on port ${PORT}`);
      console.log(`🔒 Environment: ${process.env.NODE_ENV || 'development'}`);
    });
    // Scheduled jobs (freshness, AI pipelines, retries…)
    require('./services/cron').start();
    // Retry pending email/SMS deliveries every minute.
    setInterval(() => require('./services/notify').flushOutbox().catch(() => {}), 60 * 1000).unref();
    // Background: embed any FAQs that don't have a vector yet.
    require('./services/search').backfillFaqEmbeddings((m) => console.log(`🔎 ${m}`)).catch((e) => console.warn('Embedding backfill failed:', e.message));
  })
  .catch((err) => {
    console.error('❌ MongoDB connection error:', err.message);
    process.exit(1);
  });
