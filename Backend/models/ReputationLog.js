const mongoose = require('mongoose');

/**
 * One row per (user, reason, ref, actor). A row is "active" until reversed —
 * re-voting re-activates it instead of adding a second award, so toggling a
 * vote can never farm points.
 */
const reputationLogSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    delta: { type: Number, required: true },
    reason: { type: String, required: true },
    refType: { type: String, default: null },
    refId: { type: mongoose.Schema.Types.ObjectId, default: null },
    actor: { type: mongoose.Schema.Types.ObjectId, default: null }, // who caused it (voter, asker, admin)
    reversed: { type: Boolean, default: false },
    note: { type: String, default: null },
  },
  { timestamps: true }
);

reputationLogSchema.index({ user: 1, reason: 1, refId: 1, actor: 1 }, { unique: true, partialFilterExpression: { refId: { $type: 'objectId' } } });
reputationLogSchema.index({ user: 1, createdAt: -1 });
reputationLogSchema.index({ createdAt: -1 });

module.exports = mongoose.model('ReputationLog', reputationLogSchema);
