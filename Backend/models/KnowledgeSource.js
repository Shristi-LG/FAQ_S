const mongoose = require('mongoose');

const knowledgeSourceSchema = new mongoose.Schema(
  {
    kind: { type: String, enum: ['document', 'webpage', 'transcript'], required: true },
    title: { type: String, required: true, maxlength: 300 },
    url: { type: String, default: null }, // web pages
    filename: { type: String, default: null },
    origin: { type: String, enum: ['upload', 'web', 'zoom'], default: 'upload' },
    addedBy: { type: String, required: true }, // admin:<email> | user:<id>
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    // Admin uploads are approved immediately; user uploads wait for review.
    approved: { type: Boolean, default: false },
    status: { type: String, enum: ['pending', 'processing', 'ready', 'failed'], default: 'pending' },
    error: { type: String, default: null },
    text: { type: String, default: '', select: false },
    charCount: { type: Number, default: 0 },
    chunkCount: { type: Number, default: 0 },
    extractedAt: { type: Date, default: null },
    meta: { type: mongoose.Schema.Types.Mixed, default: null }, // e.g. zoom meeting id, date
  },
  { timestamps: true }
);

knowledgeSourceSchema.index({ createdAt: -1 });

module.exports = mongoose.model('KnowledgeSource', knowledgeSourceSchema);
