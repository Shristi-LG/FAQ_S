const mongoose = require('mongoose');

// User report on a query, comment or FAQ (spam, wrong, outdated…).
const reportSchema = new mongoose.Schema(
  {
    reporter: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    targetType: { type: String, enum: ['query', 'comment', 'faq'], required: true },
    target: { type: mongoose.Schema.Types.ObjectId, required: true },
    reason: { type: String, enum: ['spam', 'offensive', 'incorrect', 'outdated', 'duplicate', 'other'], required: true },
    details: { type: String, maxlength: 1000, default: null },
    status: { type: String, enum: ['open', 'resolved', 'dismissed'], default: 'open' },
    resolution: { type: String, default: null },
    resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
  },
  { timestamps: true }
);

reportSchema.index({ status: 1, createdAt: -1 });
reportSchema.index({ reporter: 1, targetType: 1, target: 1 }, { unique: true });

module.exports = mongoose.model('Report', reportSchema);
