const mongoose = require('mongoose');

// One item of the welcome checklist ("journey") or a welcome resource.
const onboardingStepSchema = new mongoose.Schema(
  {
    kind: { type: String, enum: ['step', 'resource'], default: 'step' },
    title: { type: String, required: true, maxlength: 150 },
    description: { type: String, maxlength: 1000, default: '' },
    actionLabel: { type: String, maxlength: 60, default: '' },
    actionUrl: { type: String, maxlength: 500, default: '' }, // internal path or https URL
    icon: { type: String, default: 'check_circle' },
    batch: { type: mongoose.Schema.Types.ObjectId, ref: 'Batch', default: null }, // null = everyone
    order: { type: Number, default: 0 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);
onboardingStepSchema.index({ kind: 1, order: 1 });

module.exports = mongoose.model('OnboardingStep', onboardingStepSchema);
