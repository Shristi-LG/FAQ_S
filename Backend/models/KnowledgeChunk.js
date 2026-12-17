const mongoose = require('mongoose');

const knowledgeChunkSchema = new mongoose.Schema({
  source: { type: mongoose.Schema.Types.ObjectId, ref: 'KnowledgeSource', required: true, index: true },
  index: { type: Number, required: true },
  title: { type: String, required: true },
  text: { type: String, required: true },
  approved: { type: Boolean, default: false },
  embedding: { type: [Number], default: [], select: false },
});
knowledgeChunkSchema.index({ title: 'text', text: 'text' });

module.exports = mongoose.model('KnowledgeChunk', knowledgeChunkSchema);
