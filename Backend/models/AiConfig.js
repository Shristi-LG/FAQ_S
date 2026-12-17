const mongoose = require('mongoose');

// Per-pipeline model settings, editable from the admin dashboard.
const aiConfigSchema = new mongoose.Schema(
  {
    pipeline: { type: String, required: true, unique: true }, // ask | auto_answer | faq_audit | extract
    provider: { type: String, enum: ['anthropic', 'openai', 'xai', 'minimax'], default: 'anthropic' },
    model: { type: String, default: null },
    effort: { type: String, enum: ['low', 'medium', 'high', 'xhigh', 'max'], default: 'medium' },
    maxTokens: { type: Number, default: 4000, min: 256, max: 64000 },
    systemPromptExtra: { type: String, maxlength: 4000, default: '' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('AiConfig', aiConfigSchema);
