const mongoose = require('mongoose');

// A Q&A pair the AI pulled out of a knowledge source, waiting for review.
const knowledgeInsightSchema = new mongoose.Schema(
  {
    source: { type: mongoose.Schema.Types.ObjectId, ref: 'KnowledgeSource', required: true },
    question: { type: String, required: true, maxlength: 500 },
    answer: { type: String, required: true, maxlength: 5000 },
    confidence: { type: Number, default: 0 },
    category: { type: String, default: null },
    status: { type: String, enum: ['pending', 'approved', 'rejected', 'promoted'], default: 'pending' },
    faq: { type: mongoose.Schema.Types.ObjectId, ref: 'FAQ', default: null },
    reviewedBy: { type: String, default: null },
  },
  { timestamps: true }
);
knowledgeInsightSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model('KnowledgeInsight', knowledgeInsightSchema);
