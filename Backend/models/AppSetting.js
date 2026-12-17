const mongoose = require('mongoose');

// Runtime-editable settings (admin → Features & Settings).
const appSettingSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    value: { type: mongoose.Schema.Types.Mixed, required: true },
    updatedBy: { type: String, default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model('AppSetting', appSettingSchema);
