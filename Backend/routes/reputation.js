const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const { z } = require('zod');
const User = require('../models/User');
const Comment = require('../models/Comment');
const ReputationLog = require('../models/ReputationLog');
const ExpertNomination = require('../models/ExpertNomination');
const authStudent = require('../middleware/authStudent');
const authAny = require('../middleware/authAny');
const { validate } = require('../lib/validate');
const { requireObjectIds } = require('../lib/objectId');
const { tierOf } = require('../lib/tiers');
const { describe } = require('../lib/badges');
const { nominate, EXPERT_VOTES_REQUIRED, EXPERT_MIN_REPUTATION } = require('../services/reputation');

const VISIBLE = { isDeleted: { $ne: true }, bannedAt: null };
const DAY = 24 * 60 * 60 * 1000;

// GET /api/reputation/leaderboard?period=all|month|week&limit=
router.get('/leaderboard', authAny, validate({ query: z.object({
  period: z.enum(['all', 'month', 'week']).default('all'),
  limit: z.coerce.number().int().min(1).max(100).default(25),
}) }), async (req, res) => {
  const { period, limit } = req.validated.query;
  let rows;
  if (period === 'all') {
    const users = await User.find({ ...VISIBLE, reputation: { $gt: 0 } }).sort({ reputation: -1, createdAt: 1 }).limit(limit)
      .select('name reputation badges confidenceScore expertPromoted').lean();
    rows = users.map((u) => ({ _id: u._id, name: u.name, points: u.reputation, reputation: u.reputation, tier: tierOf(u), badges: u.badges.map((b) => describe(b.key)) }));
  } else {
    const since = new Date(Date.now() - (period === 'week' ? 7 : 30) * DAY);
    const agg = await ReputationLog.aggregate([
      { $match: { createdAt: { $gte: since }, reversed: false } },
      { $group: { _id: '$user', points: { $sum: '$delta' } } },
      { $match: { points: { $gt: 0 } } },
      { $sort: { points: -1 } }, { $limit: limit * 2 },
    ]);
    const users = await User.find({ _id: { $in: agg.map((a) => a._id) }, ...VISIBLE }).select('name reputation badges confidenceScore expertPromoted').lean();
    const byId = new Map(users.map((u) => [String(u._id), u]));
    rows = agg.filter((a) => byId.has(String(a._id))).slice(0, limit).map((a) => {
      const u = byId.get(String(a._id));
      return { _id: u._id, name: u.name, points: a.points, reputation: u.reputation, tier: tierOf(u), badges: u.badges.map((b) => describe(b.key)) };
    });
  }
  res.json(rows.map((r, i) => ({ rank: i + 1, ...r })));
});

async function profile(userId, viewer) {
  const user = await User.findOne({ _id: userId, isDeleted: { $ne: true } }).lean();
  if (!user) return null;
  const [accepted, answers, rank, nominations, nominatedByMe] = await Promise.all([
    Comment.countDocuments({ author: user._id, authorModel: 'User', isAccepted: true }),
    Comment.countDocuments({ author: user._id, authorModel: 'User', isDeleted: false }),
    User.countDocuments({ ...VISIBLE, reputation: { $gt: user.reputation || 0 } }),
    ExpertNomination.countDocuments({ candidate: user._id }),
    viewer ? ExpertNomination.exists({ candidate: user._id, voter: viewer._id }) : null,
  ]);
  return {
    _id: user._id,
    name: user.name,
    reputation: user.reputation || 0,
    tier: tierOf(user),
    expertPromoted: !!user.expertPromoted,
    badges: (user.badges || []).map((b) => ({ ...describe(b.key), awardedAt: b.awardedAt })),
    accepted,
    answers,
    rank: rank + 1,
    memberSince: user.createdAt,
    expertNominations: { votes: nominations, required: EXPERT_VOTES_REQUIRED, minReputation: EXPERT_MIN_REPUTATION, byMe: !!nominatedByMe },
  };
}

// GET /api/reputation/me — my profile + points history
router.get('/me', authStudent, async (req, res) => {
  const [me, history] = await Promise.all([
    profile(req.user._id, null),
    ReputationLog.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(50).lean(),
  ]);
  res.json({ ...me, history });
});

// GET /api/reputation/users/:id — public profile
router.get('/users/:id', authAny, requireObjectIds('id'), async (req, res) => {
  const p = await profile(req.params.id, req.user);
  if (!p) return res.status(404).json({ error: 'User not found.' });
  res.json(p);
});

// POST /api/reputation/users/:id/nominate — toggle expert nomination
router.post('/users/:id/nominate', authStudent, requireObjectIds('id'), async (req, res) => {
  res.json(await nominate(req.params.id, req.user));
});

// GET /api/reputation/badges — catalogue
router.get('/badges', (req, res) => {
  res.json(require('../lib/badges').BADGES.map((b) => describe(b.key)));
});

module.exports = router;
module.exports.mongoose = mongoose;
