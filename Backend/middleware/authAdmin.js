const jwt = require('jsonwebtoken');
const Admin = require('../models/Admin');
const { isRevoked } = require('../lib/tokens');

/**
 * Verifies the admin JWT from httpOnly cookie.
 * Attaches req.admin = { _id, email, name }
 */
async function authAdmin(req, res, next) {
  try {
    const token = req.cookies?.adminToken;
    if (!token) {
      return res.status(401).json({ error: 'Not authenticated as admin.' });
    }

    let payload;
    try {
      payload = jwt.verify(token, process.env.JWT_ADMIN_SECRET);
    } catch (err) {
      if (err.name === 'TokenExpiredError') {
        return res.status(401).json({ error: 'Admin session expired.', code: 'TOKEN_EXPIRED' });
      }
      return res.status(401).json({ error: 'Invalid admin token.' });
    }
    if (payload.pending2fa) return res.status(401).json({ error: 'Two-factor verification required.', code: 'TOTP_REQUIRED' });
    if (await isRevoked(payload.jti)) return res.status(401).json({ error: 'Admin session has been logged out.' });

    const admin = await Admin.findById(payload.adminId).select('-passwordHash -totpSecret').lean();
    if (!admin) return res.status(401).json({ error: 'Admin not found.' });

    req.admin = admin;
    next();
  } catch (err) {
    console.error('authAdmin error:', err);
    res.status(500).json({ error: 'Auth error' });
  }
}

/** Passes through with req.admin = null when there is no valid admin session. */
async function optionalAdmin(req, res, next) {
  const token = req.cookies?.adminToken;
  req.admin = null;
  if (!token) return next();
  try {
    const payload = jwt.verify(token, process.env.JWT_ADMIN_SECRET);
    if (!payload.pending2fa && !(await isRevoked(payload.jti))) {
      req.admin = await Admin.findById(payload.adminId).select('-passwordHash -totpSecret').lean();
    }
  } catch { /* anonymous */ }
  next();
}

module.exports = authAdmin;
module.exports.authAdmin = authAdmin;
module.exports.optionalAdmin = optionalAdmin;
