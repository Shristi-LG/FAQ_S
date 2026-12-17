const crypto = require('crypto');
const SearchLog = require('../models/SearchLog');
const UnresolvedSearch = require('../models/UnresolvedSearch');

function normalize(q) {
  return String(q || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300);
}

// Keystroke searches closer together than this are one search being typed.
const TYPING_WINDOW_MS = 20 * 1000;

function searcherKey(req) {
  if (req.user?._id) return `u:${req.user._id}`;
  const raw = `${req.ip || ''}|${req.get?.('user-agent') || ''}`;
  return `a:${crypto.createHash('sha256').update(raw).digest('hex').slice(0, 24)}`;
}

/**
 * Installed as routes/search hooks.afterSearch — logs every search.
 * The FAQ page searches as you type, so "when do", "when do i get my sti",
 * "when do i get my stipend" from one person within a few seconds update a
 * single entry (the final query) instead of logging every fragment.
 */
async function logSearch({ req, q, results, latencyMs, semantic }) {
  const now = new Date();
  const normalized = normalize(q);
  const searcher = searcherKey(req);
  const fields = {
    query: q.slice(0, 500),
    normalized,
    resultsCount: results.length,
    topScore: results[0]?.confidence || 0,
    latencyMs,
    semantic,
    user: req.user?._id || null,
    searcher,
    lastAt: now,
  };

  const prev = await SearchLog.findOne({ searcher, lastAt: { $gte: new Date(now - TYPING_WINDOW_MS) } }).sort({ lastAt: -1 });
  const sameTyping = prev && !prev.clicked && (normalized.startsWith(prev.normalized) || prev.normalized.startsWith(normalized));
  if (sameTyping) {
    await SearchLog.updateOne({ _id: prev._id }, fields);
    return String(prev._id);
  }
  const log = await SearchLog.create(fields);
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
