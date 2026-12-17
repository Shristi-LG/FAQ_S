const mongoose = require('mongoose');

const moderationLogSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    action: { type: String, enum: ['ban', 'unban', 'suspend', 'unsuspend', 'warn', 'delete'], required: true },
    reason: { type: String, default: null },
    until: { type: Date, default: null },
    admin: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
  },
  { timestamps: true }
);

moderationLogSchema.index({ user: 1, createdAt: -1 });

module.exports = mongoose.model('ModerationLog', moderationLogSchema);
