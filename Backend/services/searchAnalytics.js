const SearchLog = require('../models/SearchLog');
const UnresolvedSearch = require('../models/UnresolvedSearch');

function normalize(q) {
  return String(q || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300);
}

/** Installed as routes/search hooks.afterSearch — logs every search. */
async function logSearch({ req, q, results, latencyMs, semantic }) {
  const log = await SearchLog.create({
    query: q.slice(0, 500),
    normalized: normalize(q),
    resultsCount: results.length,
    topScore: results[0]?.confidence || 0,
    latencyMs,
    semantic,
    user: req.user?._id || null,
  });
  return String(log._id);
}

async function reportMissing({ q, note, userId }) {
  const normalized = normalize(q);
  if (normalized.length < 3) throw Object.assign(new Error('Search is too short to report.'), { status: 400 });
  const update = {
    $setOnInsert: { query: q.trim().slice(0, 500), normalized },
    $set: { lastReportedAt: new Date() },
    $inc: { reportCount: 1 },
  };
  if (note) update.$push = { notes: { text: String(note).slice(0, 500) } };
  if (userId) update.$addToSet = { reporters: userId };
  const existing = await UnresolvedSearch.findOne({ normalized });
  if (existing?.status === 'dismissed') update.$set.status = 'open'; // reopened by fresh demand
  return UnresolvedSearch.findOneAndUpdate({ normalized }, update, { upsert: true, returnDocument: 'after' });
}

const DAY = 24 * 60 * 60 * 1000;

async function searchStats(days = 30) {
  const since = new Date(Date.now() - days * DAY);
  const [totals, perDay, top, zero] = await Promise.all([
    SearchLog.aggregate([
      { $match: { createdAt: { $gte: since } } },
      { $group: { _id: null, total: { $sum: 1 }, zero: { $sum: { $cond: [{ $eq: ['$resultsCount', 0] }, 1, 0] } }, avgLatency: { $avg: '$latencyMs' }, clicks: { $sum: { $cond: [{ $ifNull: ['$clicked', false] }, 1, 0] } } } },
    ]),
    SearchLog.aggregate([
      { $match: { createdAt: { $gte: since } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, searches: { $sum: 1 }, zeroResults: { $sum: { $cond: [{ $eq: ['$resultsCount', 0] }, 1, 0] } } } },
      { $sort: { _id: 1 } },
    ]),
    SearchLog.aggregate([
      { $match: { createdAt: { $gte: since } } },
      { $group: { _id: '$normalized', count: { $sum: 1 }, avgResults: { $avg: '$resultsCount' } } },
      { $sort: { count: -1 } }, { $limit: 10 },
    ]),
    SearchLog.aggregate([
      { $match: { createdAt: { $gte: since }, resultsCount: 0 } },
      { $group: { _id: '$normalized', count: { $sum: 1 }, last: { $max: '$createdAt' } } },
      { $sort: { count: -1 } }, { $limit: 10 },
    ]),
  ]);
  const t = totals[0] || { total: 0, zero: 0, avgLatency: 0, clicks: 0 };
  return {
    total: t.total,
    zeroResultRate: t.total ? t.zero / t.total : 0,
    clickThroughRate: t.total ? t.clicks / t.total : 0,
    avgLatencyMs: Math.round(t.avgLatency || 0),
    perDay: perDay.map((d) => ({ date: d._id, searches: d.searches, zeroResults: d.zeroResults })),
    topQueries: top.map((d) => ({ query: d._id, count: d.count, avgResults: Number(d.avgResults.toFixed(1)) })),
    zeroResultQueries: zero.map((d) => ({ query: d._id, count: d.count, last: d.last })),
  };
}

module.exports = { normalize, logSearch, reportMissing, searchStats };
