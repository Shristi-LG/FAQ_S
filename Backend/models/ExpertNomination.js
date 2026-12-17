const mongoose = require('mongoose');

// Peer vote to promote a user to Expert.
const expertNominationSchema = new mongoose.Schema(
  {
    candidate: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    voter: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

expertNominationSchema.index({ candidate: 1, voter: 1 }, { unique: true });

module.exports = mongoose.model('ExpertNomination', expertNominationSchema);
