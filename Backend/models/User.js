const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    // Trust gate: ≥3 trusted (answers post directly), ≥10 expert.
    confidenceScore: { type: Number, default: 0, min: 0 },
    active: { type: Boolean, default: true },
    requirePasswordReset: { type: Boolean, default: false },

    // ── Moderation ──────────────────────────────────────────────────────────
    bannedAt: { type: Date, default: null },
    banReason: { type: String, default: null },
    suspendedUntil: { type: Date, default: null },
    warningCount: { type: Number, default: 0 },

    // ── Soft delete (anonymisation) ─────────────────────────────────────────
    isDeleted: { type: Boolean, default: false },
    deletedAt: { type: Date, default: null },

    // Bumped on ban / delete / "log out everywhere" to kill every live session.
    tokenVersion: { type: Number, default: 0 },
  },
  { timestamps: true }
);

userSchema.virtual('confidenceTier').get(function () {
  if (this.confidenceScore >= 10) return 'expert';
  if (this.confidenceScore >= 3)  return 'trusted';
  return 'new';
});

userSchema.set('toJSON', { virtuals: true });
userSchema.set('toObject', { virtuals: true });

module.exports = mongoose.model('User', userSchema);
