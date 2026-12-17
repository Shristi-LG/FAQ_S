const mongoose = require('mongoose');

const cronJobRunSchema = new mongoose.Schema(
  {
    job: { type: String, required: true },
    trigger: { type: String, enum: ['schedule', 'manual'], default: 'schedule' },
    status: { type: String, enum: ['running', 'success', 'failed'], default: 'running' },
    startedAt: { type: Date, default: Date.now },
    finishedAt: { type: Date, default: null },
    durationMs: { type: Number, default: null },
    result: { type: mongoose.Schema.Types.Mixed, default: null },
    error: { type: String, default: null },
  },
  { timestamps: false }
);

cronJobRunSchema.index({ job: 1, startedAt: -1 });
cronJobRunSchema.index({ startedAt: 1 }, { expireAfterSeconds: 60 * 24 * 60 * 60 });

module.exports = mongoose.model('CronJobRun', cronJobRunSchema);
