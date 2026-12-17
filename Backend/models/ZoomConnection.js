const mongoose = require('mongoose');

const zoomConnectionSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    zoomUserId: { type: String, required: true, index: true },
    zoomEmail: { type: String, default: null },
    accessToken: { type: String, required: true, select: false },  // sealed
    refreshToken: { type: String, required: true, select: false }, // sealed
    expiresAt: { type: Date, required: true },
    scope: { type: String, default: '' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('ZoomConnection', zoomConnectionSchema);
