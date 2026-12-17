const mongoose = require('mongoose');

const freshReviewVoteSchema = new mongoose.Schema(
  {
    faq: { type: mongoose.Schema.Types.ObjectId, ref: 'FAQ', required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    reviewCycle: { type: Number, required: true },
    vote: { type: String, enum: ['still_accurate', 'needs_update'], required: true },
    comment: { type: String, maxlength: 1000, default: null },
  },
  { timestamps: true }
);

freshReviewVoteSchema.index({ faq: 1, user: 1, reviewCycle: 1 }, { unique: true });
freshReviewVoteSchema.index({ faq: 1, reviewCycle: 1 });

module.exports = mongoose.model('FreshReviewVote', freshReviewVoteSchema);
