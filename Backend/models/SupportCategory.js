const mongoose = require('mongoose');

const fieldSchema = new mongoose.Schema({
  key: { type: String, required: true, match: /^[a-z][a-z0-9_]{0,39}$/ },
  label: { type: String, required: true, maxlength: 120 },
  type: { type: String, enum: ['text', 'textarea', 'select', 'date', 'email', 'number'], default: 'text' },
  required: { type: Boolean, default: false },
  options: { type: [String], default: [] },
  help: { type: String, maxlength: 300, default: '' },
}, { _id: false });

const supportCategorySchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, match: /^[a-z][a-z0-9_-]{1,39}$/ },
    name: { type: String, required: true, maxlength: 80 },
    description: { type: String, maxlength: 300, default: '' },
    // Shown before the form: what to check first, what to include.
    guidance: { type: String, maxlength: 3000, default: '' },
    icon: { type: String, default: 'help' },
    fields: { type: [fieldSchema], default: [] },
    active: { type: Boolean, default: true },
    order: { type: Number, default: 0 },
  },
  { timestamps: true }
);

module.exports = mongoose.model('SupportCategory', supportCategorySchema);
