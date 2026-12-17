/**
 * FAQ freshness: each FAQ has a tier with a review interval. A daily job
 * flags FAQs not verified within their interval; peers then vote
 * "still accurate" / "needs update" — enough agreement re-verifies the FAQ,
 * otherwise it escalates to a moderator.
 */
const FAQ = require('../models/FAQ');
const FreshReviewVote = require('../models/FreshReviewVote');
const FreshReviewLog = require('../models/FreshReviewLog');
const User = require('../models/User');
const { getSetting } = require('../lib/config');
const cron = require('./cron');

const DAY = 24 * 60 * 60 * 1000;
const INTERVAL_DAYS = {
  evergreen: parseInt(process.env.FRESHNESS_EVERGREEN_DAYS) || 365,
  seasonal: parseInt(process.env.FRESHNESS_SEASONAL_DAYS) || 90,
  volatile: parseInt(process.env.FRESHNESS_VOLATILE_DAYS) || 30,
};

const httpError = (status, message) => Object.assign(new Error(message), { status });

/** Put an FAQ into review (idempotent while already in review). */
async function flag(faqId, { flagType, reason, by = 'system' }) {
  const faq = await FAQ.findOneAndUpdate(
    { _id: faqId, reviewStatus: 'ok' },
    { reviewStatus: 'pending_review', flagType, flagReason: reason, flaggedAt: new Date(), $inc: { reviewCycle: 1 } },
    { returnDocument: 'after' }
  );
  if (faq) await FreshReviewLog.create({ faq: faq._id, action: 'flagged', by, reviewCycle: faq.reviewCycle, details: { flagType, reason } });
  return faq;
}

async function flagStale(now = new Date()) {
  let flagged = 0;
  for (const [tier, days] of Object.entries(INTERVAL_DAYS)) {
    const cutoff = new Date(now.getTime() - days * DAY);
    const stale = await FAQ.find({
      reviewStatus: 'ok',
      $or: [{ freshnessTier: tier }, ...(tier === 'evergreen' ? [{ freshnessTier: { $exists: false } }] : [])],
      $and: [{ $or: [{ lastVerifiedAt: { $lt: cutoff } }, { lastVerifiedAt: null, createdAt: { $lt: cutoff } }] }],
    }).select('_id').lean();
    for (const f of stale) {
      if (await flag(f._id, { flagType: 'auto', reason: `Not verified in the last ${days} days (${tier}).` })) flagged += 1;
    }
  }
  if (flagged) {
    // Let experts know there's something to review.
    const { notifyMany } = require('./notify');
    const experts = await User.find({ expertPromoted: true, isDeleted: { $ne: true } }).select('_id').lean();
    await notifyMany(experts.map((e) => e._id), 'faq_review', `${flagged} FAQ${flagged > 1 ? 's need' : ' needs'} a freshness check.`, '/faq/review');
  }
  return { flagged };
}

async function verify(faqId, by) {
  const faq = await FAQ.findOneAndUpdate(
    { _id: faqId },
    { reviewStatus: 'ok', flagType: null, flagReason: null, flaggedAt: null, lastVerifiedAt: new Date() },
    { returnDocument: 'after' }
  );
  if (!faq) throw httpError(404, 'FAQ not found.');
  await FreshReviewLog.create({ faq: faq._id, action: 'verified', by, reviewCycle: faq.reviewCycle });
  await require('./faqService').closeContentReports(faq._id, 'faq_verified');
  return faq;
}

async function escalate(faqId, by, reason) {
  const faq = await FAQ.findOneAndUpdate({ _id: faqId }, { reviewStatus: 'escalated', flagReason: reason || 'Escalated for moderator review.' }, { returnDocument: 'after' });
  if (!faq) throw httpError(404, 'FAQ not found.');
  await FreshReviewLog.create({ faq: faq._id, action: 'escalated', by, reviewCycle: faq.reviewCycle, details: { reason } });
  return faq;
}

async function tally(faq) {
  const votes = await FreshReviewVote.aggregate([
    { $match: { faq: faq._id, reviewCycle: faq.reviewCycle } },
    { $group: { _id: '$vote', n: { $sum: 1 } } },
  ]);
  const t = { still_accurate: 0, needs_update: 0 };
  for (const v of votes) t[v._id] = v.n;
  return t;
}

async function vote(faqId, user, choice, comment) {
  const faq = await FAQ.findById(faqId);
  if (!faq) throw httpError(404, 'FAQ not found.');
  if (faq.reviewStatus !== 'pending_review') throw httpError(400, 'This FAQ is not open for review.');
  try {
    await FreshReviewVote.create({ faq: faq._id, user: user._id, reviewCycle: faq.reviewCycle, vote: choice, comment: comment || null });
  } catch (err) {
    if (err.code === 11000) throw httpError(409, 'You already reviewed this FAQ.');
    throw err;
  }
  await FreshReviewLog.create({ faq: faq._id, action: 'vote', by: `user:${user._id}`, reviewCycle: faq.reviewCycle, details: { vote: choice } });

  const t = await tally(faq);
  const [toVerify, toEscalate] = await Promise.all([getSetting('freshness.votesToVerify'), getSetting('freshness.votesToEscalate')]);
  let outcome = null;
  if (t.needs_update >= toEscalate) {
    await escalate(faq._id, 'peers', `${t.needs_update} reviewers said this FAQ needs an update.`);
    outcome = 'escalated';
  } else if (t.still_accurate >= toVerify) {
    await verify(faq._id, 'peers');
    outcome = 'verified';
  }
  return { tally: t, outcome };
}

cron.register({
  name: 'faq_freshness',
  label: 'Flag FAQs past their review interval',
  everyMinutes: 24 * 60,
  feature: 'faq_freshness',
  handler: () => flagStale(),
});

module.exports = { flag, flagStale, verify, escalate, vote, tally, INTERVAL_DAYS };
