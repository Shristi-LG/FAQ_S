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

    // ── Reputation (community points; separate from the trust gate above) ──
    reputation: { type: Number, default: 0, min: 0 },
    badges: { type: [{ key: String, awardedAt: { type: Date, default: Date.now }, _id: false }], default: [] },
    expertPromoted: { type: Boolean, default: false }, // by peer vote or admin

    // ── Golden Ticket ───────────────────────────────────────────────────────
    // null = starting grant not yet given (granted lazily on first use).
    spurtiPoints: { type: Number, default: null, min: 0 },
    lastGoldenAt: { type: Date, default: null },

    // ── Moderation ──────────────────────────────────────────────────────────
    bannedAt: { type: Date, default: null },
    banReason: { type: String, default: null },
    suspendedUntil: { type: Date, default: null },
    warningCount: { type: Number, default: 0 },

    // ── Soft delete (anonymisation) ─────────────────────────────────────────
    isDeleted: { type: Boolean, default: false },
    deletedAt: { type: Date, default: null },

    // Bumped on ban / delete / "log out everywhere" to kill every live session.
    batch: { type: mongoose.Schema.Types.ObjectId, ref: 'Batch', default: null },
    onboarding: {
      completed: { type: [mongoose.Schema.Types.ObjectId], default: [] },
      dismissedAt: { type: Date, default: null },
    },
    tokenVersion: { type: Number, default: 0 },
  },
  { timestamps: true }
);

userSchema.virtual('confidenceTier').get(function () {
  if (this.expertPromoted || this.confidenceScore >= 10) return 'expert';
  if (this.confidenceScore >= 3)  return 'trusted';
  return 'new';
});

userSchema.set('toJSON', { virtuals: true });
userSchema.set('toObject', { virtuals: true });

module.exports = mongoose.model('User', userSchema);
