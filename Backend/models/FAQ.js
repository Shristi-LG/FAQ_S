const mongoose = require('mongoose');

const faqSchema = new mongoose.Schema({
  question: { type: String, required: true },               // The FAQ question text (e.g., "What is VINS?")
  answer: { type: String, required: true },                 // Official admin-written answer
  category: { type: String, required: true },               // e.g. "ABOUT THE INTERNSHIP", "VIBE PLATFORM"
  moduleNumber: { type: Number, required: true },           // Module number 1-13 for proper ordering
  questionNumber: { type: Number, required: true },         // Question number within module (e.g., 1, 2, 3... 10)
  sectionId: { type: String, required: true },              // e.g. "q-1-1" for anchor links
  displayNumber: { type: String, required: true },          // e.g. "1.1" for display in UI
  helpfulCount: { type: Number, default: 0 },               // Sourced from "This answered my question" yes clicks
  resolvedViaEscalation: { type: Boolean, default: false }, // true if this entered FAQ via Page 3
  peerFootnote: {                                           // Optional 200-char community note
    text: String,
    authorName: String,
    approvedByAdmin: { type: Boolean, default: false }
  },
  gapScore: { type: Number, default: 0 },                   // Computed nightly by gapTracker.js
  phase: { type: [String], default: [] },                   // e.g. ["may", "june"] for deadline surfacing
  popularBadge: { type: Boolean, default: false },          // Admin-toggled, shows 🔥 badge
  tags: { type: [String], default: [] },
  freshnessTier: { type: String, enum: ['evergreen', 'seasonal', 'volatile'], default: 'evergreen' },
  lastVerifiedAt: { type: Date, default: Date.now },
  batch: { type: mongoose.Schema.Types.ObjectId, ref: 'Batch', default: null },
  // Review workflow: ok → pending_review (stale / reported / AI audit) → ok or escalated
  reviewStatus: { type: String, enum: ['ok', 'pending_review', 'escalated'], default: 'ok' },
  aiAudit: { type: mongoose.Schema.Types.Mixed, default: null },
  lastAuditedAt: { type: Date, default: null },
  flagType: { type: String, enum: [null, 'auto', 'community', 'ai_audit', 'manual'], default: null },
  flagReason: { type: String, default: null },
  reviewCycle: { type: Number, default: 0 },
  flaggedAt: { type: Date, default: null },

  // 384-dim MiniLM embedding (services/embeddings.js). Excluded from normal
  // reads; Atlas users can put a vector index on it (ATLAS_VECTOR_INDEX).
  embedding: { type: [Number], default: undefined, select: false },
}, { timestamps: true });

faqSchema.index(
  { question: 'text', answer: 'text', category: 'text', tags: 'text' },
  { weights: { question: 10, tags: 5, category: 3, answer: 1 }, name: 'faq_text' }
);

module.exports = mongoose.model('FAQ', faqSchema);
