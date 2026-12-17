/**
 * Notifications: in-app (+ live push over Socket.io), email and SMS.
 * Per-user, per-type channel preferences; email/SMS go through a retrying
 * outbox. Also subscribes to domain events (lib/events.js).
 */
const Notification = require('../models/Notification');
const NotificationSettings = require('../models/NotificationSettings');
const NotificationOutbox = require('../models/NotificationOutbox');
const User = require('../models/User');
const QueryVote = require('../models/QueryVote');
const Comment = require('../models/Comment');
const { TYPES } = require('../lib/notificationTypes');
const { emitToUser } = require('../lib/realtime');
const { sendMailStrict, emailConfigured } = require('./email');
const events = require('../lib/events');
const { describe } = require('../lib/badges');

const MAX_ATTEMPTS = 5;
const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function smsConfigured() {
  return !!(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM);
}

async function channelsFor(userId, type) {
  const defaults = TYPES[type]?.defaults || { inApp: true, email: false, sms: false };
  const settings = await NotificationSettings.findOne({ user: userId }).lean();
  return { ...defaults, ...(settings?.prefs?.[type] || {}), phone: settings?.phone || null };
}

/**
 * notify(userId, type, message, link?, { force: { email?: bool } })
 * force overrides user prefs for a channel (e.g. legacy code already emailed).
 */
async function notify(userId, type, message, link = null, opts = {}) {
  if (!userId) return null;
  const user = await User.findById(userId).select('email name isDeleted').lean();
  if (!user || user.isDeleted) return null;
  const ch = { ...(await channelsFor(userId, type)), ...(opts.force || {}) };

  let doc = null;
  if (ch.inApp) {
    doc = await Notification.create({ notifiedUser: userId, type, message, link, queryId: opts.queryId || null });
    emitToUser(userId, 'notification', { _id: doc._id, type, message, link, read: false, createdAt: doc.createdAt });
  }
  if (ch.email && emailConfigured()) {
    const url = link && process.env.CLIENT_URL ? `${process.env.CLIENT_URL.split(',')[0].trim()}${link}` : null;
    await enqueue('email', user.email, opts.subject || 'Update from Yaksha FAQ',
      `<p>Hi ${escapeHtml(user.name)},</p><p>${escapeHtml(message)}</p>${url ? `<p><a href="${url}">Open</a></p>` : ''}`);
  }
  if (ch.sms && ch.phone && smsConfigured()) {
    await enqueue('sms', ch.phone, null, `Yaksha: ${message}`.slice(0, 300));
  }
  return doc;
}

async function notifyMany(userIds, type, message, link = null, opts = {}) {
  const unique = [...new Set((userIds || []).map(String))];
  for (const id of unique) await notify(id, type, message, link, opts);
}

// ── Outbox ──────────────────────────────────────────────────────────────────
async function enqueue(channel, to, subject, body) {
  const item = await NotificationOutbox.create({ channel, to, subject, body });
  if (process.env.NODE_ENV !== 'test') setImmediate(() => deliver(item._id).catch(() => {}));
  return item;
}

async function sendSms(to, body) {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ To: to, From: process.env.TWILIO_FROM, Body: body }),
  });
  if (!res.ok) throw new Error(`Twilio ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

async function deliver(id) {
  const item = await NotificationOutbox.findOneAndUpdate(
    { _id: id, status: 'pending', nextAttemptAt: { $lte: new Date() } },
    { $inc: { attempts: 1 }, nextAttemptAt: new Date(Date.now() + 60 * 1000) }, // lease
    { returnDocument: 'after' }
  );
  if (!item) return;
  try {
    if (item.channel === 'email') await sendMailStrict(item.to, item.subject, item.body);
    else await sendSms(item.to, item.body);
    await NotificationOutbox.updateOne({ _id: item._id }, { status: 'sent', sentAt: new Date(), lastError: null });
  } catch (err) {
    const dead = item.attempts >= MAX_ATTEMPTS;
    await NotificationOutbox.updateOne({ _id: item._id }, {
      status: dead ? 'dead' : 'pending',
      lastError: err.message.slice(0, 500),
      nextAttemptAt: new Date(Date.now() + 2 ** item.attempts * 60 * 1000), // 2, 4, 8… min
    });
  }
}

/** Retry due deliveries (called on an interval by server.js). */
async function flushOutbox(limit = 50) {
  const due = await NotificationOutbox.find({ status: 'pending', nextAttemptAt: { $lte: new Date() } }).limit(limit).select('_id').lean();
  for (const d of due) await deliver(d._id);
  return due.length;
}

// ── Event subscriptions ("SpillTheTea") ─────────────────────────────────────
const trim = (s, n = 80) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

events.on('comment.created', async ({ comment, query, parent, author }) => {
  const link = `/forum/q/${query._id}`;
  const who = author?.name || 'Someone';
  const notified = new Set([String(author._id)]);
  if (parent && parent.authorModel === 'User' && !notified.has(String(parent.author))) {
    notified.add(String(parent.author));
    await notify(parent.author, 'comment_reply', `${who} replied to your comment on "${trim(query.title)}"`, link, { queryId: query._id });
  }
  if (!notified.has(String(query.submittedBy))) {
    await notify(query.submittedBy, 'new_reply', `${who} replied to your question "${trim(query.title)}"`, link, { queryId: query._id });
  }
});

events.on('comment.accepted', async ({ comment, query }) => {
  if (comment.authorModel !== 'User') return;
  await notify(comment.author, 'answer_accepted', `Your answer to "${trim(query.title)}" was accepted (+5 reputation).`, `/forum/q/${query._id}`, { queryId: query._id });
});

/**
 * query.answered { query, via } — via: admin | trusted | accepted_comment | ai.
 * admin/trusted answers are already emailed by the legacy routes, so only the
 * in-app channel is used for them here.
 */
events.on('query.answered', async ({ query, via }) => {
  const link = `/forum/q/${query._id}`;
  const legacyEmailed = via === 'admin' || via === 'trusted';
  const force = legacyEmailed ? { email: false } : {};
  if (via !== 'accepted_comment') {
    await notify(query.submittedBy, 'post_answered', `Your question "${trim(query.title)}" has an answer.`, link, { queryId: query._id, force, subject: 'Your question has been answered' });
  }
  const followers = await QueryVote.find({ queryId: query._id, registeredInterest: true, userId: { $ne: query.submittedBy } }).select('userId').lean();
  await notifyMany(followers.map((f) => f.userId), 'followed_answered', `A question you follow was answered: "${trim(query.title)}"`, link, { queryId: query._id, force, subject: 'A question you follow was answered' });
});

events.on('badge.awarded', ({ userId, badge }) => notify(userId, 'badge_awarded', `You earned the "${describe(badge).name}" badge!`, '/leaderboard'));
events.on('user.promoted_expert', ({ user }) => notify(user._id, 'expert_promoted', 'You have been promoted to Expert. Your answers are now marked verified.', `/u/${user._id}`));
events.on('content.removed', async ({ authorId, refType, refId }) => {
  let link = null;
  if (refType === 'comment') {
    const c = await Comment.findById(refId).select('query').lean();
    link = c ? `/forum/q/${c.query}` : null;
  }
  await notify(authorId, 'post_deleted', `Moderators removed your ${refType === 'query' ? 'question' : 'comment'} after community reports (−5 reputation).`, link);
});

module.exports = { notify, notifyMany, flushOutbox, deliver, channelsFor, smsConfigured };
