const mongoose = require('mongoose');

// Admin overrides of a job's interval / enabled state.
const cronScheduleSchema = new mongoose.Schema(
  {
    job: { type: String, required: true, unique: true },
    everyMinutes: { type: Number, default: null, min: 1 },
    enabled: { type: Boolean, default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model('CronSchedule', cronScheduleSchema);
