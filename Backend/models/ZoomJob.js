const mongoose = require('mongoose');

// One transcript download from a Zoom "recording.completed" webhook.
// Failed jobs retry with backoff; after MAX attempts they become "dead"
// (the dead-letter queue admins can inspect and retry).
const zoomJobSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    meetingId: { type: String, required: true },
    topic: { type: String, default: 'Zoom meeting' },
    startTime: { type: Date, default: null },
    downloadUrl: { type: String, required: true },
    downloadToken: { type: String, default: null, select: false }, // sealed, short-lived
    status: { type: String, enum: ['pending', 'processing', 'done', 'dead'], default: 'pending' },
    attempts: { type: Number, default: 0 },
    nextAttemptAt: { type: Date, default: Date.now },
    lastError: { type: String, default: null },
    source: { type: mongoose.Schema.Types.ObjectId, ref: 'KnowledgeSource', default: null },
  },
  { timestamps: true }
);
zoomJobSchema.index({ status: 1, nextAttemptAt: 1 });
zoomJobSchema.index({ meetingId: 1, downloadUrl: 1 }, { unique: true });

module.exports = mongoose.model('ZoomJob', zoomJobSchema);
