const mongoose = require('mongoose');

// Ledger of Spurti Point movements and ticket actions.
const goldenTicketLogSchema = new mongoose.Schema(
  {
    action: { type: String, enum: ['submitted', 'resolved', 'rejected', 'sp_earned', 'sp_granted', 'sp_refunded', 'sp_starting'], required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    ticket: { type: mongoose.Schema.Types.ObjectId, ref: 'GoldenTicket', default: null },
    sp: { type: Number, default: 0 }, // signed change to the user's balance
    balanceAfter: { type: Number, default: null },
    admin: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
    note: { type: String, default: null },
  },
  { timestamps: true }
);

goldenTicketLogSchema.index({ createdAt: -1 });
goldenTicketLogSchema.index({ user: 1, createdAt: -1 });

module.exports = mongoose.model('GoldenTicketLog', goldenTicketLogSchema);
