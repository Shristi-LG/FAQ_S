const mongoose = require('mongoose');

// Daily question counter for signed-out Ask-AI visitors (keyed by hashed IP).
const aiUsageSchema = new mongoose.Schema({
  key: { type: String, required: true },
  day: { type: String, required: true }, // YYYY-MM-DD (UTC)
  count: { type: Number, default: 0 },
  createdAt: { type: Date, default: Date.now, expires: 2 * 24 * 60 * 60 },
});
aiUsageSchema.index({ key: 1, day: 1 }, { unique: true });

module.exports = mongoose.model('AiUsage', aiUsageSchema);
