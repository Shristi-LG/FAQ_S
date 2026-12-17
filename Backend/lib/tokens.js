const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const RevokedToken = require('../models/RevokedToken');

function signStudentToken(user) {
  return jwt.sign(
    { userId: user._id, tv: user.tokenVersion || 0, jti: crypto.randomUUID() },
    process.env.JWT_STUDENT_SECRET,
    { expiresIn: `${process.env.JWT_INACTIVITY_MINUTES || 10}m` }
  );
}

/** Revoke a token (by jti) until its natural expiry. Safe on bad tokens. */
async function revokeToken(token, secret) {
  if (!token) return;
  try {
    const payload = jwt.verify(token, secret, { ignoreExpiration: true });
    if (!payload.jti) return;
    await RevokedToken.updateOne(
      { jti: payload.jti },
      { $setOnInsert: { expiresAt: new Date((payload.exp || Date.now() / 1000 + 86400) * 1000) } },
      { upsert: true }
    );
  } catch { /* invalid token — nothing to revoke */ }
}

async function isRevoked(jti) {
  if (!jti) return false;
  return !!(await RevokedToken.exists({ jti }));
}

module.exports = { signStudentToken, revokeToken, isRevoked };
