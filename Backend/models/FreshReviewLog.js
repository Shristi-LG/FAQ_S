const mongoose = require('mongoose');

const freshReviewLogSchema = new mongoose.Schema(
  {
    faq: { type: mongoose.Schema.Types.ObjectId, ref: 'FAQ', required: true },
    action: { type: String, enum: ['flagged', 'verified', 'escalated', 'updated', 'vote'], required: true },
    by: { type: String, default: 'system' }, // system | peers | admin:<email> | user:<id>
    reviewCycle: { type: Number, default: 0 },
    details: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { timestamps: true }
);

freshReviewLogSchema.index({ faq: 1, createdAt: -1 });

module.exports = mongoose.model('FreshReviewLog', freshReviewLogSchema);
