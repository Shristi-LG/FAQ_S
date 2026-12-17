/**
 * Community Q&A: browse queries, threaded comments, votes, accepted answers,
 * bookmarks, reports and community stats.
 */
const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const { z } = require('zod');
const Query = require('../models/Query');
const QueryCache = require('../models/QueryCache');
const QueryVote = require('../models/QueryVote');
const Comment = require('../models/Comment');
const CommentVote = require('../models/CommentVote');
const Bookmark = require('../models/Bookmark');
const Report = require('../models/Report');
const FAQ = require('../models/FAQ');
const User = require('../models/User');
const authStudent = require('../middleware/authStudent');
const authAny = require('../middleware/authAny');
const { validate } = require('../lib/validate');
const { requireObjectIds } = require('../lib/objectId');
const { tierOf } = require('../lib/tiers');
const { emit } = require('../lib/events');
const { escapeRegex } = require('../services/search');

const HIDDEN_STATUSES = ['deleted', 'rejected'];
const PAGE_SIZE = 20;
const imageUrl = z.string().max(300).regex(/^\/uploads\/images\/[\w.-]+$/, 'Images must be uploaded first.');

const isOwner = (doc, user) => user && String(doc.submittedBy || doc.author) === String(user._id);

async function loadVisibleQuery(id) {
  const q = await Query.findById(id);
  if (!q || HIDDEN_STATUSES.includes(q.status)) return null;
  return q;
}

function publicComment(c, myVotes = new Map()) {
  const hidden = c.isDeleted || c.isHidden;
  const author = c.author && typeof c.author === 'object' ? c.author : null;
  return {
    _id: c._id,
    parent: c.parent,
    body: hidden ? (c.isDeleted ? '[deleted]' : '[hidden by moderators]') : c.body,
    imageUrls: hidden ? [] : c.imageUrls,
    author: c.authorModel === 'Admin'
      ? { _id: author?._id, name: author?.name || 'Admin', role: 'admin' }
      : { _id: author?._id, name: author?.name || 'Unknown', role: 'student', tier: tierOf(author) },
    upvotes: c.upvotes,
    downvotes: c.downvotes,
    score: c.upvotes - c.downvotes,
    isAccepted: c.isAccepted,
    isVerified: c.isVerified,
    isDeleted: c.isDeleted,
    isHidden: c.isHidden,
    editedAt: c.editedAt,
    createdAt: c.createdAt,
    myVote: myVotes.get(String(c._id)) || 0,
  };
}

// ── Browse ──────────────────────────────────────────────────────────────────

const listSchema = z.object({
  sort: z.enum(['new', 'top', 'unanswered', 'active']).default('new'),
  tag: z.string().trim().toLowerCase().max(40).optional(),
  category: z.string().regex(/^[a-f0-9]{24}$/i).optional(),
  q: z.string().trim().max(200).optional(),
  page: z.coerce.number().int().min(1).default(1),
});

// GET /api/community/queries
router.get('/queries', authAny, validate({ query: listSchema }), async (req, res) => {
  const { sort, tag, category, q, page } = req.validated.query;
  const filter = { status: { $nin: HIDDEN_STATUSES } };
  if (sort === 'unanswered') filter.status = { $in: ['posted', 'in_progress'] };
  if (tag) filter.tags = tag;
  if (category) filter.category = category;
  if (q) filter.title = new RegExp(escapeRegex(q), 'i');
  const sortBy = { new: { createdAt: -1 }, top: { voteCount: -1, createdAt: -1 }, unanswered: { voteCount: -1, createdAt: 1 }, active: { updatedAt: -1 } }[sort];

  const [items, total] = await Promise.all([
    Query.find(filter).sort(sortBy).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE)
      .populate('category', 'name slug').populate('submittedBy', 'name')
      .select('title tags status voteCount commentCount createdAt updatedAt category submittedBy acceptedComment answer isTrustedAnswer answerSource')
      .lean(),
    Query.countDocuments(filter),
  ]);
  res.json({ items, total, page, pages: Math.ceil(total / PAGE_SIZE) });
});

// GET /api/community/queries/:id — question + full thread
router.get('/queries/:id', authAny, requireObjectIds('id'), async (req, res) => {
  const query = await Query.findById(req.params.id)
    .populate('category', 'name slug').populate('submittedBy', 'name').lean();
  if (!query || HIDDEN_STATUSES.includes(query.status)) return res.status(404).json({ error: 'Query not found.' });

  const comments = await Comment.find({ query: query._id }).sort({ isAccepted: -1, createdAt: 1 })
    .populate('author', 'name confidenceScore expertPromoted').lean();
  let myVotes = new Map();
  let bookmarked = false;
  let upvoted = false;
  if (req.user) {
    const [votes, bm, qv] = await Promise.all([
      CommentVote.find({ user: req.user._id, comment: { $in: comments.map((c) => c._id) } }).lean(),
      Bookmark.exists({ user: req.user._id, targetType: 'query', target: query._id }),
      QueryVote.exists({ userId: req.user._id, queryId: query._id }),
    ]);
    myVotes = new Map(votes.map((v) => [String(v.comment), v.value]));
    bookmarked = !!bm;
    upvoted = !!qv;
  }
  res.json({
    query: { ...query, embedding: undefined, isMine: isOwner(query, req.user) || false },
    comments: comments.map((c) => ({ ...publicComment(c, myVotes), isMine: !!req.user && String(c.author?._id) === String(req.user._id) })),
    bookmarked,
    upvoted,
  });
});

// POST /api/community/queries/:id/upvote — toggle (also "notify me")
router.post('/queries/:id/upvote', authStudent, requireObjectIds('id'), async (req, res) => {
  const query = await loadVisibleQuery(req.params.id);
  if (!query) return res.status(404).json({ error: 'Query not found.' });
  if (isOwner(query, req.user)) return res.status(400).json({ error: "You can't upvote your own question." });

  const existing = await QueryVote.findOne({ userId: req.user._id, queryId: query._id });
  if (existing) {
    await existing.deleteOne();
    const q = await Query.findByIdAndUpdate(query._id, { $inc: { voteCount: -1 } }, { returnDocument: 'after' });
    await QueryCache.updateOne({ queryId: query._id }, { $inc: { upvotes: -1 } });
    await emit('query.unvoted', { query: q, voter: req.user });
    return res.json({ upvoted: false, voteCount: q.voteCount });
  }
  await QueryVote.create({ userId: req.user._id, queryId: query._id, notifyEmail: true, registeredInterest: true });
  const q = await Query.findByIdAndUpdate(query._id, { $inc: { voteCount: 1 } }, { returnDocument: 'after' });
  await QueryCache.updateOne({ queryId: query._id }, { $inc: { upvotes: 1 } });
  await emit('query.upvoted', { query: q, voter: req.user });
  res.json({ upvoted: true, voteCount: q.voteCount });
});

// ── Comments ────────────────────────────────────────────────────────────────

const commentSchema = z.object({
  body: z.string().trim().min(2, 'Comment is too short.').max(5000),
  parentId: z.string().regex(/^[a-f0-9]{24}$/i).nullable().optional(),
  imageUrls: z.array(imageUrl).max(4).optional(),
});

// POST /api/community/queries/:id/comments
router.post('/queries/:id/comments', authAny, requireObjectIds('id'), validate({ body: commentSchema }), async (req, res) => {
  const query = await loadVisibleQuery(req.params.id);
  if (!query) return res.status(404).json({ error: 'Query not found.' });

  let parent = null;
  if (req.body.parentId) {
    parent = await Comment.findOne({ _id: req.body.parentId, query: query._id });
    if (!parent) return res.status(400).json({ error: 'Parent comment not found in this thread.' });
  }
  const byAdmin = !!req.admin;
  const author = byAdmin ? req.admin : req.user;
  const comment = await Comment.create({
    query: query._id,
    parent: parent?._id || null,
    author: author._id,
    authorModel: byAdmin ? 'Admin' : 'User',
    body: req.body.body,
    imageUrls: req.body.imageUrls || [],
    isVerified: byAdmin || tierOf(req.user) === 'expert',
  });
  await Query.updateOne({ _id: query._id }, { $inc: { commentCount: 1 }, $currentDate: { updatedAt: true } });
  await emit('comment.created', { comment, query, parent, author, byAdmin });

  const populated = await Comment.findById(comment._id).populate('author', 'name confidenceScore expertPromoted').lean();
  res.status(201).json({ ...publicComment(populated), isMine: true });
});

async function loadOwnComment(req, res) {
  const comment = await Comment.findById(req.params.id);
  if (!comment || comment.isDeleted) { res.status(404).json({ error: 'Comment not found.' }); return null; }
  const me = req.admin || req.user;
  const mine = String(comment.author) === String(me._id) && comment.authorModel === (req.admin ? 'Admin' : 'User');
  if (!mine) { res.status(403).json({ error: 'Not your comment.' }); return null; }
  return comment;
}

// PATCH /api/community/comments/:id { body } — edit own comment
router.patch('/comments/:id', authAny, requireObjectIds('id'), validate({ body: commentSchema.pick({ body: true }) }), async (req, res) => {
  const comment = await loadOwnComment(req, res);
  if (!comment) return;
  if (comment.isAccepted) return res.status(403).json({ error: 'Accepted answers are locked and cannot be edited.' });
  if (comment.isVerified) {
    const q = await Query.findById(comment.query).lean();
    if (q?.acceptedComment) return res.status(403).json({ error: 'Verified answers are locked once the question is resolved.' });
  }
  comment.body = req.body.body;
  comment.editedAt = new Date();
  await comment.save();
  res.json({ message: 'Comment updated.', body: comment.body, editedAt: comment.editedAt });
});

// DELETE /api/community/comments/:id — soft-delete own comment
router.delete('/comments/:id', authAny, requireObjectIds('id'), async (req, res) => {
  const comment = await loadOwnComment(req, res);
  if (!comment) return;
  if (comment.isAccepted) return res.status(403).json({ error: 'Accepted answers cannot be deleted.' });
  comment.isDeleted = true;
  await comment.save();
  await Query.updateOne({ _id: comment.query }, { $inc: { commentCount: -1 } });
  await emit('comment.deleted', { comment });
  res.json({ message: 'Comment deleted.' });
});

// POST /api/community/comments/:id/vote { value: 1 | -1 | 0 }
router.post('/comments/:id/vote', authStudent, requireObjectIds('id'), validate({ body: z.object({ value: z.union([z.literal(1), z.literal(-1), z.literal(0)]) }) }), async (req, res) => {
  const comment = await Comment.findById(req.params.id);
  if (!comment || comment.isDeleted || comment.isHidden) return res.status(404).json({ error: 'Comment not found.' });
  if (comment.authorModel === 'User' && String(comment.author) === String(req.user._id)) {
    return res.status(400).json({ error: "You can't vote on your own comment." });
  }
  const { value } = req.body;
  const existing = await CommentVote.findOne({ user: req.user._id, comment: comment._id });
  const prev = existing?.value || 0;
  if (prev === value) return res.json({ myVote: value, upvotes: comment.upvotes, downvotes: comment.downvotes });

  const inc = { upvotes: 0, downvotes: 0 };
  if (prev === 1) inc.upvotes -= 1;
  if (prev === -1) inc.downvotes -= 1;
  if (value === 1) inc.upvotes += 1;
  if (value === -1) inc.downvotes += 1;

  if (value === 0) await existing.deleteOne();
  else if (existing) { existing.value = value; await existing.save(); }
  else await CommentVote.create({ user: req.user._id, comment: comment._id, value });

  const updated = await Comment.findByIdAndUpdate(comment._id, { $inc: inc }, { returnDocument: 'after' });
  await emit('comment.voted', { comment: updated, voter: req.user, prev, value });
  res.json({ myVote: value, upvotes: updated.upvotes, downvotes: updated.downvotes });
});

// POST /api/community/comments/:id/accept — asker accepts (or un-accepts) an answer
router.post('/comments/:id/accept', authStudent, requireObjectIds('id'), async (req, res) => {
  const comment = await Comment.findById(req.params.id);
  if (!comment || comment.isDeleted || comment.isHidden) return res.status(404).json({ error: 'Comment not found.' });
  const query = await loadVisibleQuery(comment.query);
  if (!query) return res.status(404).json({ error: 'Query not found.' });
  if (!isOwner(query, req.user)) return res.status(403).json({ error: 'Only the person who asked can accept an answer.' });
  if (comment.authorModel === 'User' && String(comment.author) === String(req.user._id)) {
    return res.status(400).json({ error: "You can't accept your own comment." });
  }

  // Toggle off
  if (comment.isAccepted) {
    comment.isAccepted = false;
    await comment.save();
    Object.assign(query, { acceptedComment: null, status: 'posted', adminStatus: 'pending', answer: null, answeredBy: null, answeredByModel: null, isTrustedAnswer: false, askerSatisfied: null, answerSource: null });
    await query.save();
    await QueryCache.updateOne({ queryId: query._id }, { answer: null, answerStatus: 'pending' });
    await emit('comment.unaccepted', { comment, query });
    return res.json({ accepted: false });
  }

  // Move acceptance from a previous comment, if any
  const previous = query.acceptedComment ? await Comment.findById(query.acceptedComment) : null;
  if (previous) {
    previous.isAccepted = false;
    await previous.save();
    await emit('comment.unaccepted', { comment: previous, query });
  }
  comment.isAccepted = true;
  await comment.save();
  Object.assign(query, {
    acceptedComment: comment._id,
    answer: comment.body,
    answeredBy: comment.author,
    answeredByModel: comment.authorModel,
    isTrustedAnswer: comment.authorModel === 'User',
    askerSatisfied: true,
    status: 'answered',
    adminStatus: 'answered',
    answerSource: 'human',
  });
  await query.save();
  await QueryCache.updateOne({ queryId: query._id }, { answer: comment.body, answerStatus: 'answered' });
  await emit('comment.accepted', { comment, query });
  await emit('query.answered', { query, answer: comment.body, official: comment.authorModel === 'Admin', via: 'accepted_comment' });
  res.json({ accepted: true });
});

// ── Bookmarks ───────────────────────────────────────────────────────────────

const bookmarkSchema = z.object({
  targetType: z.enum(['faq', 'query']),
  targetId: z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid targetId.'),
});

// POST /api/community/bookmarks — toggle
router.post('/bookmarks', authStudent, validate({ body: bookmarkSchema }), async (req, res) => {
  const { targetType, targetId } = req.body;
  const Model = targetType === 'faq' ? FAQ : Query;
  if (!(await Model.exists({ _id: targetId }))) return res.status(404).json({ error: 'Not found.' });
  const key = { user: req.user._id, targetType, target: targetId };
  const removed = await Bookmark.findOneAndDelete(key);
  if (removed) return res.json({ bookmarked: false });
  await Bookmark.create(key);
  res.status(201).json({ bookmarked: true });
});

// GET /api/community/bookmarks — saved items, newest first
router.get('/bookmarks', authStudent, async (req, res) => {
  const marks = await Bookmark.find({ user: req.user._id }).sort({ createdAt: -1 }).lean();
  const faqIds = marks.filter((m) => m.targetType === 'faq').map((m) => m.target);
  const queryIds = marks.filter((m) => m.targetType === 'query').map((m) => m.target);
  const [faqs, queries] = await Promise.all([
    FAQ.find({ _id: { $in: faqIds } }).select('question answer category displayNumber').lean(),
    Query.find({ _id: { $in: queryIds }, status: { $nin: HIDDEN_STATUSES } }).select('title answer status voteCount commentCount').lean(),
  ]);
  const byId = new Map([...faqs, ...queries].map((d) => [String(d._id), d]));
  res.json(marks
    .filter((m) => byId.has(String(m.target)))
    .map((m) => ({ _id: m._id, targetType: m.targetType, savedAt: m.createdAt, item: byId.get(String(m.target)) })));
});

// GET /api/community/bookmarks/ids — for showing saved state in lists
router.get('/bookmarks/ids', authStudent, async (req, res) => {
  const marks = await Bookmark.find({ user: req.user._id }).select('targetType target').lean();
  res.json(marks.map((m) => `${m.targetType}:${m.target}`));
});

// ── Reports ─────────────────────────────────────────────────────────────────

const OUTDATED_AUTO_FLAG = 3;

// POST /api/community/reports { targetType, targetId, reason, details }
router.post('/reports', authStudent, validate({ body: z.object({
  targetType: z.enum(['query', 'comment', 'faq']),
  targetId: z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid targetId.'),
  reason: z.enum(['spam', 'offensive', 'incorrect', 'outdated', 'duplicate', 'other']),
  details: z.string().trim().max(1000).optional(),
}) }), async (req, res) => {
  const { targetType, targetId, reason, details } = req.body;
  const Model = { query: Query, comment: Comment, faq: FAQ }[targetType];
  if (!(await Model.exists({ _id: targetId }))) return res.status(404).json({ error: 'Not found.' });
  try {
    await Report.create({ reporter: req.user._id, targetType, target: targetId, reason, details: details || null });
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: 'You already reported this.' });
    throw err;
  }
  // Enough "outdated" reports on an FAQ send it to the review queue.
  if (targetType === 'faq' && (reason === 'outdated' || reason === 'incorrect')) {
    const n = await Report.countDocuments({ targetType: 'faq', target: targetId, reason: { $in: ['outdated', 'incorrect'] }, status: 'open' });
    if (n >= OUTDATED_AUTO_FLAG) {
      await FAQ.updateOne({ _id: targetId, reviewStatus: 'ok' }, {
        reviewStatus: 'pending_review', flagType: 'community', flagReason: `${n} users reported this FAQ as outdated or incorrect.`, flaggedAt: new Date(), $inc: { reviewCycle: 1 },
      });
    }
  }
  await emit('report.created', { targetType, targetId, reason, reporter: req.user });
  res.status(201).json({ message: 'Thanks — moderators will take a look.' });
});

// ── Stats ───────────────────────────────────────────────────────────────────

// GET /api/community/stats
router.get('/stats', authAny, async (req, res) => {
  const visible = { status: { $nin: HIDDEN_STATUSES } };
  const [total, answered, comments, topTags, contributors] = await Promise.all([
    Query.countDocuments(visible),
    Query.countDocuments({ status: { $in: ['answered', 'faq_promoted'] } }),
    Comment.countDocuments({ isDeleted: false }),
    Query.aggregate([{ $match: visible }, { $unwind: '$tags' }, { $group: { _id: '$tags', n: { $sum: 1 } } }, { $sort: { n: -1 } }, { $limit: 10 }]),
    Comment.aggregate([
      { $match: { isAccepted: true, authorModel: 'User' } },
      { $group: { _id: '$author', accepted: { $sum: 1 } } }, { $sort: { accepted: -1 } }, { $limit: 5 },
    ]),
  ]);
  const users = await User.find({ _id: { $in: contributors.map((c) => c._id) }, isDeleted: { $ne: true } }).select('name').lean();
  const names = new Map(users.map((u) => [String(u._id), u.name]));
  res.json({
    questions: total,
    answered,
    answerRate: total ? answered / total : 0,
    comments,
    topTags: topTags.map((t) => ({ tag: t._id, count: t.n })),
    topContributors: contributors.filter((c) => names.has(String(c._id))).map((c) => ({ _id: c._id, name: names.get(String(c._id)), accepted: c.accepted })),
  });
});

module.exports = router;
module.exports.publicComment = publicComment;
module.exports.mongoose = mongoose;
