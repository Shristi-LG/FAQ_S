const mongoose = require('mongoose');

const adminSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    // Two-factor (TOTP). Secrets are sealed with lib/secretBox.
    totpEnabled: { type: Boolean, default: false },
    totpSecret: { type: String, default: null, select: false },
    totpPendingSecret: { type: String, default: null, select: false },
    totpLastStep: { type: Number, default: 0, select: false }, // blocks code reuse
    recoveryCodes: { type: [String], default: [], select: false }, // sha256 hashes
  },
  { timestamps: true }
);

module.exports = mongoose.model('Admin', adminSchema);
