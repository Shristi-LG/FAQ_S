const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema({
  from: { type: String, enum: ['user', 'admin', 'system'], required: true },
  authorName: { type: String, default: null },
  body: { type: String, required: true, maxlength: 10000 },
  attachments: { type: [String], default: [] }, // /uploads/images/... urls
  internal: { type: Boolean, default: false }, // admin-only note
  at: { type: Date, default: Date.now },
});

const supportRequestSchema = new mongoose.Schema(
  {
    number: { type: Number, required: true, unique: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    category: { type: mongoose.Schema.Types.ObjectId, ref: 'SupportCategory', required: true },
    subject: { type: String, required: true, maxlength: 200, trim: true },
    values: { type: mongoose.Schema.Types.Mixed, default: {} },
    status: { type: String, enum: ['open', 'in_progress', 'waiting_user', 'resolved', 'closed'], default: 'open' },
    priority: { type: String, enum: ['low', 'normal', 'high'], default: 'normal' },
    assignedTo: { type: String, default: null }, // admin email
    messages: { type: [messageSchema], default: [] },
    firstResponseAt: { type: Date, default: null },
    resolvedAt: { type: Date, default: null },
    lastActivityAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

supportRequestSchema.index({ user: 1, createdAt: -1 });
supportRequestSchema.index({ status: 1, lastActivityAt: -1 });

module.exports = mongoose.model('SupportRequest', supportRequestSchema);
