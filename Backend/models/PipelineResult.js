const mongoose = require('mongoose');

// Output of the auto-answer pipeline for one query.
const pipelineResultSchema = new mongoose.Schema(
  {
    query: { type: mongoose.Schema.Types.ObjectId, ref: 'Query', required: true },
    pipeline: { type: String, default: 'auto_answer' },
    answer: { type: String, default: null },
    confidence: { type: Number, default: 0 },
    reasoning: { type: String, default: null },
    sources: { type: [mongoose.Schema.Types.Mixed], default: [] },
    decision: { type: String, enum: ['posted', 'review', 'escalated', 'failed'], required: true },
    // For decision=review: what a human did with it.
    reviewStatus: { type: String, enum: ['pending', 'approved', 'rejected', null], default: null },
    reviewedBy: { type: String, default: null },
    error: { type: String, default: null },
  },
  { timestamps: true }
);

pipelineResultSchema.index({ query: 1, createdAt: -1 });
pipelineResultSchema.index({ decision: 1, reviewStatus: 1 });
pipelineResultSchema.index({ createdAt: 1 }, { expireAfterSeconds: 30 * 24 * 60 * 60 });

module.exports = mongoose.model('PipelineResult', pipelineResultSchema);
