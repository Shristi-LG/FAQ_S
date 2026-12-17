/**
 * Golden Ticket — spend Spurti Points (SP) to push an urgent question to the
 * top of the admin queue. Higher SP = higher priority.
 *
 * Rules: SP is consumed on submission; one submission per cooldown window
 * (default 48h) whatever the outcome; admins resolve or reject, with no
 * refund or penalty. Users earn SP alongside reputation.
 */
const User = require('../models/User');
const GoldenTicket = require('../models/GoldenTicket');
const GoldenTicketLog = require('../models/GoldenTicketLog');
const { getSetting } = require('../lib/config');
const { emitToAdmins, broadcast } = require('../lib/realtime');
const events = require('../lib/events');

const HOUR = 60 * 60 * 1000;
const httpError = (status, message, extra = {}) => Object.assign(new Error(message), { status, ...extra });

/** Give the one-time starting balance the first time a user touches SP. */
async function ensureStartingSp(userId) {
  const starting = await getSetting('golden.startingSp');
  const user = await User.findOneAndUpdate({ _id: userId, spurtiPoints: null }, { spurtiPoints: starting }, { returnDocument: 'after' });
  if (user) await GoldenTicketLog.create({ action: 'sp_starting', user: userId, sp: starting, balanceAfter: starting });
  return user || User.findById(userId);
}

async function status(userId) {
  const user = await ensureStartingSp(userId);
  const [minSp, maxSp, cooldownHours] = await Promise.all([getSetting('golden.minSp'), getSetting('golden.maxSp'), getSetting('golden.cooldownHours')]);
  const nextAllowedAt = user.lastGoldenAt ? new Date(new Date(user.lastGoldenAt).getTime() + cooldownHours * HOUR) : null;
  const coolingDown = nextAllowedAt && nextAllowedAt > new Date();
  return {
    spurtiPoints: user.spurtiPoints,
    minSp,
    maxSp,
    cooldownHours,
    nextAllowedAt: coolingDown ? nextAllowedAt : null,
    canSubmit: !coolingDown && user.spurtiPoints >= minSp,
  };
}

/**
 * Atomic spend: the balance check, the cooldown check and the deduction are
 * one conditional update, so concurrent submissions can't overspend.
 */
async function submit(user, { title, description, sp, queryId = null }) {
  await ensureStartingSp(user._id);
  const [minSp, maxSp, cooldownHours] = await Promise.all([getSetting('golden.minSp'), getSetting('golden.maxSp'), getSetting('golden.cooldownHours')]);
  if (sp < minSp || sp > maxSp) throw httpError(400, `Spend between ${minSp} and ${maxSp} SP.`);

  const now = new Date();
  const cutoff = new Date(now.getTime() - cooldownHours * HOUR);
  const updated = await User.findOneAndUpdate(
    { _id: user._id, spurtiPoints: { $gte: sp }, $or: [{ lastGoldenAt: null }, { lastGoldenAt: { $lte: cutoff } }] },
    { $inc: { spurtiPoints: -sp }, $set: { lastGoldenAt: now } },
    { returnDocument: 'after' }
  );
  if (!updated) {
    const fresh = await User.findById(user._id).lean();
    if (fresh.lastGoldenAt && new Date(fresh.lastGoldenAt) > cutoff) {
      const nextAllowedAt = new Date(new Date(fresh.lastGoldenAt).getTime() + cooldownHours * HOUR);
      throw httpError(429, `You can submit another Golden Ticket after ${nextAllowedAt.toUTCString()}.`, { code: 'COOLDOWN', nextAllowedAt });
    }
    throw httpError(400, `Not enough Spurti Points (you have ${fresh.spurtiPoints}).`, { code: 'INSUFFICIENT_SP' });
  }

  let ticket;
  try {
    ticket = await GoldenTicket.create({ user: user._id, title, description, spSpent: sp, query: queryId });
  } catch (err) {
    // Roll back the spend if the ticket couldn't be stored.
    await User.updateOne({ _id: user._id }, { $inc: { spurtiPoints: sp }, $set: { lastGoldenAt: null } });
    throw err;
  }
  await GoldenTicketLog.create({ action: 'submitted', user: user._id, ticket: ticket._id, sp: -sp, balanceAfter: updated.spurtiPoints });
  emitToAdmins('golden.new', { _id: ticket._id, title, spSpent: sp });
  broadcast('golden.queue', { changed: true });
  await events.emit('golden.submitted', { ticket, user });
  return { ticket, balance: updated.spurtiPoints };
}

async function decide(ticketId, admin, outcome, note) {
  const ticket = await GoldenTicket.findOneAndUpdate(
    { _id: ticketId, status: 'open' },
    { status: outcome, resolutionNote: note || null, resolvedBy: admin._id, resolvedAt: new Date() },
    { returnDocument: 'after' }
  );
  if (!ticket) throw httpError(404, 'Open ticket not found.');
  await GoldenTicketLog.create({ action: outcome, user: ticket.user, ticket: ticket._id, admin: admin._id, note: note || null });
  broadcast('golden.queue', { changed: true });
  const { notify } = require('./notify');
  await notify(ticket.user, 'golden_ticket_update',
    outcome === 'resolved' ? `Your Golden Ticket "${ticket.title}" was resolved${note ? `: ${note}` : '.'}` : `Your Golden Ticket "${ticket.title}" was declined${note ? `: ${note}` : '.'}`,
    `/golden/ticket/${ticket._id}`, { subject: 'Golden Ticket update' });
  return ticket;
}

async function grant(userId, delta, { action = 'sp_granted', admin = null, note = null } = {}) {
  await ensureStartingSp(userId);
  const user = await User.findOneAndUpdate(
    { _id: userId },
    [{ $set: { spurtiPoints: { $max: [0, { $add: [{ $ifNull: ['$spurtiPoints', 0] }, delta] }] } } }],
    { returnDocument: 'after', updatePipeline: true }
  );
  if (!user) throw httpError(404, 'User not found.');
  await GoldenTicketLog.create({ action, user: userId, sp: delta, balanceAfter: user.spurtiPoints, admin, note });
  return user.spurtiPoints;
}

// Earn SP alongside positive reputation.
events.on('reputation.changed', async ({ user, delta }) => {
  if (delta <= 0) return;
  const rate = await getSetting('golden.spPerReputation');
  const sp = Math.floor(delta * rate);
  if (sp > 0) await grant(user._id, sp, { action: 'sp_earned', note: `+${delta} reputation` });
});

module.exports = { status, submit, decide, grant, ensureStartingSp };
