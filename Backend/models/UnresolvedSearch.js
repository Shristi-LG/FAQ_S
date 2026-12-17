const mongoose = require('mongoose');

// "Report missing FAQ" — a search users could not answer, queued for admins.
const unresolvedSearchSchema = new mongoose.Schema(
  {
    query: { type: String, required: true, maxlength: 500 },
    normalized: { type: String, required: true, unique: true },
    reportCount: { type: Number, default: 1 },
    reporters: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    notes: [{ text: String, at: { type: Date, default: Date.now } }],
    status: { type: String, enum: ['open', 'promoted', 'dismissed'], default: 'open' },
    faq: { type: mongoose.Schema.Types.ObjectId, ref: 'FAQ', default: null },
    lastReportedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

unresolvedSearchSchema.index({ status: 1, reportCount: -1 });

module.exports = mongoose.model('UnresolvedSearch', unresolvedSearchSchema);
