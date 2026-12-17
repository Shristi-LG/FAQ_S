const mongoose = require('mongoose');

// In-app notification. Referenced by routes/cache.js since the first version,
// but the model file was missing — requiring it crashed the server on boot.
const notificationSchema = new mongoose.Schema(
  {
    notifiedUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, required: true },
    message: { type: String, required: true },
    link: { type: String, default: null },
    queryId: { type: mongoose.Schema.Types.ObjectId, ref: 'Query', default: null },
    read: { type: Boolean, default: false },
  },
  { timestamps: true }
);

notificationSchema.index({ notifiedUser: 1, read: 1, createdAt: -1 });

module.exports = mongoose.model('Notification', notificationSchema);
