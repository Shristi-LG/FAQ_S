const mongoose = require('mongoose');

// A reply in a query's discussion thread. parent=null → top-level answer.
const commentSchema = new mongoose.Schema(
  {
    query: { type: mongoose.Schema.Types.ObjectId, ref: 'Query', required: true },
    parent: { type: mongoose.Schema.Types.ObjectId, ref: 'Comment', default: null },
    author: { type: mongoose.Schema.Types.ObjectId, refPath: 'authorModel', default: null },
    authorModel: { type: String, enum: ['User', 'Admin'], default: 'User' },
    body: { type: String, required: true, maxlength: 5000 },
    imageUrls: { type: [String], default: [] },
    upvotes: { type: Number, default: 0 },
    downvotes: { type: Number, default: 0 },
    isAccepted: { type: Boolean, default: false },
    // Written by an admin or an expert-tier user at the time of posting.
    isVerified: { type: Boolean, default: false },
    editedAt: { type: Date, default: null },
    isDeleted: { type: Boolean, default: false },
    isHidden: { type: Boolean, default: false }, // hidden by moderators
  },
  { timestamps: true }
);

commentSchema.virtual('score').get(function () { return this.upvotes - this.downvotes; });
commentSchema.index({ query: 1, createdAt: 1 });
commentSchema.index({ author: 1 });

module.exports = mongoose.model('Comment', commentSchema);
