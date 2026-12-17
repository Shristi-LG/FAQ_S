const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { signStudentToken, isRevoked } = require('../lib/tokens');

/** Why a user may not use the platform right now, or null if they may. */
function accessBlock(user) {
  if (!user || user.isDeleted) return { status: 401, error: 'User not found.' };
  if (user.bannedAt) return { status: 403, error: `Your account has been banned${user.banReason ? `: ${user.banReason}` : '.'}`, code: 'BANNED' };
  if (user.suspendedUntil && new Date(user.suspendedUntil) > new Date()) {
    return { status: 403, error: `Your account is suspended until ${new Date(user.suspendedUntil).toUTCString()}.`, code: 'SUSPENDED' };
  }
  if (!user.active) return { status: 403, error: 'Your account has been deactivated. Contact your admin.' };
  return null;
}

/** Resolve the student from the cookie. Returns { user } or { status, error }. */
async function resolveStudent(req) {
  const token = req.cookies?.studentToken;
  if (!token) return { status: 401, error: 'Not authenticated. Please log in.' };

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_STUDENT_SECRET);
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return { status: 401, error: 'Session expired due to inactivity. Please log in again.', code: 'TOKEN_EXPIRED' };
    }
    return { status: 401, error: 'Invalid token.' };
  }
  if (await isRevoked(payload.jti)) return { status: 401, error: 'Session has been logged out.' };

  const user = await User.findById(payload.userId).select('-passwordHash').lean({ virtuals: true });
  const block = accessBlock(user);
  if (block) return block;
  if ((payload.tv || 0) !== (user.tokenVersion || 0)) return { status: 401, error: 'Session is no longer valid. Please log in again.' };
  return { user };
}

function refreshCookie(res, user) {
  const inactivityMs = (parseInt(process.env.JWT_INACTIVITY_MINUTES) || 10) * 60 * 1000;
  res.cookie('studentToken', signStudentToken(user), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    maxAge: inactivityMs,
  });
}

/**
 * Verifies the student JWT from httpOnly cookie.
 * Attaches req.user. Sliding window: refreshes the cookie on every request.
 */
async function authStudent(req, res, next) {
  try {
    const r = await resolveStudent(req);
    if (!r.user) return res.status(r.status).json({ error: r.error, ...(r.code ? { code: r.code } : {}) });
    req.user = r.user;
    refreshCookie(res, r.user);
    next();
  } catch (err) {
    console.error('authStudent error:', err);
    res.status(500).json({ error: 'Auth error' });
  }
}

/** Like authStudent, but anonymous requests pass through with req.user = null. */
async function optionalStudent(req, res, next) {
  try {
    const r = req.cookies?.studentToken ? await resolveStudent(req) : {};
    req.user = r.user || null;
    if (r.user) refreshCookie(res, r.user);
    next();
  } catch {
    req.user = null;
    next();
  }
}

module.exports = authStudent;
module.exports.authStudent = authStudent;
module.exports.optionalStudent = optionalStudent;
module.exports.accessBlock = accessBlock;
