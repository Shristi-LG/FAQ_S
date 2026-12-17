const mongoose = require('mongoose');

const goldenTicketSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    title: { type: String, required: true, maxlength: 200, trim: true },
    description: { type: String, required: true, maxlength: 5000, trim: true },
    spSpent: { type: Number, required: true, min: 1 },
    query: { type: mongoose.Schema.Types.ObjectId, ref: 'Query', default: null },
    status: { type: String, enum: ['open', 'resolved', 'rejected'], default: 'open' },
    resolutionNote: { type: String, default: null, maxlength: 5000 },
    resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
    resolvedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

goldenTicketSchema.index({ status: 1, spSpent: -1, createdAt: 1 });
goldenTicketSchema.index({ user: 1, createdAt: -1 });

module.exports = mongoose.model('GoldenTicket', goldenTicketSchema);
