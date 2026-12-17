const mongoose = require('mongoose');

const searchLogSchema = new mongoose.Schema(
  {
    query: { type: String, required: true, maxlength: 500 },
    normalized: { type: String, required: true, index: true },
    resultsCount: { type: Number, default: 0 },
    topScore: { type: Number, default: 0 },
    latencyMs: { type: Number, default: 0 },
    semantic: { type: Boolean, default: false },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    clicked: { type: mongoose.Schema.Types.Mixed, default: null }, // { id, type } of first clicked result
    // Search-as-you-type: keystroke searches by the same searcher are merged
    // into one entry. searcher = user id, or a hash of IP + user agent.
    searcher: { type: String, default: null },
    lastAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

searchLogSchema.index({ createdAt: -1 });
searchLogSchema.index({ searcher: 1, lastAt: -1 });
// Keep 180 days of search history.
searchLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: 180 * 24 * 60 * 60, name: 'ttl_180d' });

module.exports = mongoose.model('SearchLog', searchLogSchema);
