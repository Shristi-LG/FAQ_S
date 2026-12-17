const mongoose = require('mongoose');

const aiApiCallSchema = new mongoose.Schema(
  {
    pipeline: { type: String, required: true },
    provider: { type: String, required: true },
    model: { type: String, required: true },
    status: { type: String, enum: ['ok', 'refused', 'error'], required: true },
    inputTokens: { type: Number, default: 0 },
    outputTokens: { type: Number, default: 0 },
    latencyMs: { type: Number, default: 0 },
    error: { type: String, default: null },
    ref: { type: String, default: null }, // e.g. query id / faq id
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

aiApiCallSchema.index({ createdAt: -1 });
aiApiCallSchema.index({ pipeline: 1, createdAt: -1 });
aiApiCallSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 });

module.exports = mongoose.model('AiApiCall', aiApiCallSchema);
