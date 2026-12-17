const mongoose = require('mongoose');

// A cohort (e.g. "Summer 2026"). FAQs with batch=null are shared by all.
const batchSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, match: /^[a-z0-9][a-z0-9-]{1,39}$/ },
    name: { type: String, required: true, maxlength: 80 },
    description: { type: String, maxlength: 500, default: '' },
    startDate: { type: Date, default: null },
    endDate: { type: Date, default: null },
    status: { type: String, enum: ['active', 'archived'], default: 'active' },
    isDefault: { type: Boolean, default: false },
    order: { type: Number, default: 0 },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Batch', batchSchema);
