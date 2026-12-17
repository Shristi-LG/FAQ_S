/**
 * Backfill FAQ embeddings for semantic search.
 *   node scripts/embedFaqs.js          (only FAQs missing a vector)
 *   node scripts/embedFaqs.js --all    (recompute every FAQ)
 */
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') });
const mongoose = require('mongoose');
const FAQ = require('../models/FAQ');
const { backfillFaqEmbeddings } = require('../services/search');

(async () => {
  await mongoose.connect(process.env.MONGODB_URI);
  if (process.argv.includes('--all')) await FAQ.updateMany({}, { $unset: { embedding: 1 } });
  await backfillFaqEmbeddings(console.log);
  await mongoose.disconnect();
})().catch((err) => { console.error(err); process.exit(1); });
