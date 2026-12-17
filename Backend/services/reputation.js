/**
 * Reputation: points for helping others, badges at thresholds, expert
 * promotion by peer vote. Subscribes to community events (lib/events.js).
 *
 *   +2  your comment is upvoted          (reversed if the vote is removed)
 *   −1  your comment is downvoted        (reversed if the vote is removed)
 *   +2  someone upvotes your question    (reversed on un-vote)
 *   +5  your answer is accepted          (reversed if un-accepted)
 *   −5  your content is removed by moderators
 */
const User = require('../models/User');
const Comment = require('../models/Comment');
const ReputationLog = require('../models/ReputationLog');
const ExpertNomination = require('../models/ExpertNomination');
const { BADGES } = require('../lib/badges');
const events = require('../lib/events');

const RULES = {
  comment_upvote: 2,
  comment_downvote: -1,
  query_upvote: 2,
  answer_accepted: 5,
  content_removed: -5,
};
const EXPERT_VOTES_REQUIRED = parseInt(process.env.EXPERT_VOTES_REQUIRED) || 3;
const EXPERT_MIN_REPUTATION = parseInt(process.env.EXPERT_MIN_REPUTATION) || 50;

async function applyDelta(userId, delta) {
  // Clamp at zero without a read-modify-write race.
  const user = await User.findOneAndUpdate(
    { _id: userId, isDeleted: { $ne: true } },
    [{ $set: { reputation: { $max: [0, { $add: [{ $ifNull: ['$reputation', 0] }, delta] }] } } }],
    { returnDocument: 'after', updatePipeline: true }
  );
  if (user) {
    await events.emit('reputation.changed', { user, delta });
    await checkBadges(user);
  }
  return user;
}

/** Award points once per (user, reason, ref, actor). Returns true if applied. */
async function award(userId, reason, { refType = null, refId = null, actor = null, delta = RULES[reason], note = null } = {}) {
  if (!userId || !delta) return false;
  if (actor && String(actor) === String(userId)) return false; // no self-awards
  if (refId) {
    const existing = await ReputationLog.findOne({ user: userId, reason, refId, actor });
    if (existing && !existing.reversed) return false;
    if (existing) {
      existing.reversed = false;
      existing.delta = delta;
      await existing.save();
      await applyDelta(userId, delta);
      return true;
    }
  }
  await ReputationLog.create({ user: userId, delta, reason, refType, refId, actor, note });
  await applyDelta(userId, delta);
  return true;
}

/** Undo an earlier award (vote removed, answer un-accepted). */
async function reverse(userId, reason, { refId, actor = null }) {
  const log = await ReputationLog.findOneAndUpdate({ user: userId, reason, refId, actor, reversed: false }, { reversed: true });
  if (log) await applyDelta(userId, -log.delta);
  return !!log;
}

async function statsFor(user) {
  const [comments, accepted] = await Promise.all([
    Comment.countDocuments({ author: user._id, authorModel: 'User', isDeleted: false }),
    Comment.countDocuments({ author: user._id, authorModel: 'User', isAccepted: true }),
  ]);
  return { comments, accepted, reputation: user.reputation || 0, expert: !!user.expertPromoted };
}

/** Grant any newly-earned badges (badges are never taken away). */
async function checkBadges(userOrId) {
  const user = userOrId.badges ? userOrId : await User.findById(userOrId);
  if (!user) return [];
  const have = new Set((user.badges || []).map((b) => b.key));
  const stats = await statsFor(user);
  const earned = BADGES.filter((b) => !have.has(b.key) && b.test(stats)).map((b) => ({ key: b.key, awardedAt: new Date() }));
  if (earned.length) {
    await User.updateOne({ _id: user._id }, { $push: { badges: { $each: earned } } });
    for (const b of earned) await events.emit('badge.awarded', { userId: user._id, badge: b.key });
  }
  return earned.map((b) => b.key);
}

/** Peer nomination toggle. Promotes once enough trusted peers agree. */
async function nominate(candidateId, voter) {
  if (String(candidateId) === String(voter._id)) throw Object.assign(new Error("You can't nominate yourself."), { status: 400 });
  const { tierOf } = require('../lib/tiers');
  if (tierOf(voter) === 'new') throw Object.assign(new Error('Only trusted or expert members can nominate experts.'), { status: 403 });
  const candidate = await User.findById(candidateId);
  if (!candidate || candidate.isDeleted) throw Object.assign(new Error('User not found.'), { status: 404 });

  const removed = await ExpertNomination.findOneAndDelete({ candidate: candidateId, voter: voter._id });
  if (!removed) await ExpertNomination.create({ candidate: candidateId, voter: voter._id });
  const votes = await ExpertNomination.countDocuments({ candidate: candidateId });

  let promoted = false;
  if (!candidate.expertPromoted && votes >= EXPERT_VOTES_REQUIRED && (candidate.reputation || 0) >= EXPERT_MIN_REPUTATION) {
    candidate.expertPromoted = true;
    await candidate.save();
    await checkBadges(candidate);
    await events.emit('user.promoted_expert', { user: candidate, by: 'peers' });
    promoted = true;
  }
  return { nominated: !removed, votes, required: EXPERT_VOTES_REQUIRED, minReputation: EXPERT_MIN_REPUTATION, promoted };
}

// ── Event subscriptions ─────────────────────────────────────────────────────
const isUserAuthored = (c) => c && c.authorModel === 'User' && c.author;

events.on('comment.voted', async ({ comment, voter, prev, value }) => {
  if (!isUserAuthored(comment)) return;
  const ref = { refType: 'comment', refId: comment._id, actor: voter._id };
  if (prev === 1) await reverse(comment.author, 'comment_upvote', ref);
  if (prev === -1) await reverse(comment.author, 'comment_downvote', ref);
  if (value === 1) await award(comment.author, 'comment_upvote', ref);
  if (value === -1) await award(comment.author, 'comment_downvote', ref);
});
events.on('query.upvoted', ({ query, voter }) => award(query.submittedBy, 'query_upvote', { refType: 'query', refId: query._id, actor: voter._id }));
events.on('query.unvoted', ({ query, voter }) => reverse(query.submittedBy, 'query_upvote', { refId: query._id, actor: voter._id }));
events.on('comment.accepted', async ({ comment, query }) => {
  if (isUserAuthored(comment)) await award(comment.author, 'answer_accepted', { refType: 'comment', refId: comment._id, actor: query.submittedBy });
});
events.on('comment.unaccepted', async ({ comment, query }) => {
  if (isUserAuthored(comment)) await reverse(comment.author, 'answer_accepted', { refId: comment._id, actor: query.submittedBy });
});
events.on('comment.created', async ({ comment }) => {
  if (isUserAuthored(comment)) await checkBadges(comment.author);
});
events.on('content.removed', async ({ authorId, refType, refId }) => {
  if (authorId) await award(authorId, 'content_removed', { refType, refId, actor: null });
});

module.exports = { award, reverse, checkBadges, nominate, statsFor, RULES, EXPERT_VOTES_REQUIRED, EXPERT_MIN_REPUTATION };
