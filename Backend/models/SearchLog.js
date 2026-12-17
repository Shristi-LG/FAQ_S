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
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

searchLogSchema.index({ createdAt: -1 });
// Keep 180 days of search history.
searchLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: 180 * 24 * 60 * 60, name: 'ttl_180d' });

module.exports = mongoose.model('SearchLog', searchLogSchema);
