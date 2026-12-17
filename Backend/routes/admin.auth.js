const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const Admin = require('../models/Admin');
const authAdmin = require('../middleware/authAdmin');
const { validate } = require('../lib/validate');
const { revokeToken, isRevoked } = require('../lib/tokens');
const totp = require('../lib/totp');
const { seal, open } = require('../lib/secretBox');
const { audit } = require('../lib/audit');

const ADMIN_SESSION_HOURS = 4;

const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict',
  maxAge: ADMIN_SESSION_HOURS * 60 * 60 * 1000,
};

function signAdminToken(admin, extra = {}) {
  return jwt.sign(
    { adminId: admin._id, jti: crypto.randomUUID(), ...extra },
    process.env.JWT_ADMIN_SECRET,
    { expiresIn: extra.pending2fa ? '5m' : `${ADMIN_SESSION_HOURS}h` }
  );
}

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('A valid email is required.'),
  password: z.string().min(1, 'Password is required.'),
});

// POST /api/admin/auth/login
router.post('/login', validate({ body: loginSchema }), async (req, res) => {
  const { email, password } = req.body;

  const admin = await Admin.findOne({ email });
  if (!admin) return res.status(401).json({ error: 'Invalid credentials.' });

  const match = await bcrypt.compare(password, admin.passwordHash);
  if (!match) return res.status(401).json({ error: 'Invalid credentials.' });

  if (admin.totpEnabled) {
    // Password OK; a short-lived token that only /2fa/verify accepts.
    res.cookie('adminToken', signAdminToken(admin, { pending2fa: true }), { ...COOKIE_OPTIONS, maxAge: 5 * 60 * 1000 });
    return res.json({ requires2fa: true });
  }
  res.cookie('adminToken', signAdminToken(admin), COOKIE_OPTIONS);
  res.json({ admin: { _id: admin._id, name: admin.name, email: admin.email, totpEnabled: false } });
});

// ── Two-factor authentication ────────────────────────────────────────────────
const MAX_2FA_ATTEMPTS = 5;
const attempts = new Map(); // pending-token jti → failed attempts
const hashCode = (c) => crypto.createHash('sha256').update(String(c).replace(/[\s-]/g, '').toLowerCase()).digest('hex');
const newRecoveryCodes = () => Array.from({ length: 10 }, () => crypto.randomBytes(5).toString('hex').replace(/(.{5})/, '$1-'));

/** Check a TOTP code (no reuse) or a one-time recovery code. Saves the admin. */
async function checkSecondFactor(admin, code) {
  const step = totp.verify(open(admin.totpSecret), code);
  if (step !== null && step > (admin.totpLastStep || 0)) {
    admin.totpLastStep = step;
    await admin.save();
    return 'totp';
  }
  const h = hashCode(code);
  const idx = admin.recoveryCodes.indexOf(h);
  if (idx !== -1) {
    admin.recoveryCodes.splice(idx, 1);
    await admin.save();
    return 'recovery';
  }
  return null;
}

// POST /api/admin/auth/2fa/verify { code } — completes a pending login
router.post('/2fa/verify', validate({ body: z.object({ code: z.string().trim().min(6).max(20) }) }), async (req, res) => {
  let payload;
  try { payload = jwt.verify(req.cookies?.adminToken || '', process.env.JWT_ADMIN_SECRET); } catch { payload = null; }
  if (!payload?.pending2fa || (await isRevoked(payload.jti))) return res.status(401).json({ error: 'Your sign-in expired. Enter your password again.' });

  const admin = await Admin.findById(payload.adminId).select('+totpSecret +totpLastStep +recoveryCodes');
  if (!admin?.totpEnabled) return res.status(401).json({ error: 'Your sign-in expired. Enter your password again.' });

  const method = await checkSecondFactor(admin, req.body.code);
  if (!method) {
    const n = (attempts.get(payload.jti) || 0) + 1;
    attempts.set(payload.jti, n);
    if (n >= MAX_2FA_ATTEMPTS) {
      attempts.delete(payload.jti);
      await revokeToken(req.cookies.adminToken, process.env.JWT_ADMIN_SECRET);
      res.clearCookie('adminToken', { httpOnly: true, sameSite: 'strict' });
      return res.status(401).json({ error: 'Too many wrong codes. Sign in again.' });
    }
    return res.status(401).json({ error: 'That code is not valid.', remaining: MAX_2FA_ATTEMPTS - n });
  }
  attempts.delete(payload.jti);
  await revokeToken(req.cookies.adminToken, process.env.JWT_ADMIN_SECRET);
  res.cookie('adminToken', signAdminToken(admin), COOKIE_OPTIONS);
  if (method === 'recovery') await audit({ admin, ip: req.ip }, 'admin.2fa.recovery_code_used', 'Admin', admin._id);
  res.json({ admin: { _id: admin._id, name: admin.name, email: admin.email, totpEnabled: true }, usedRecoveryCode: method === 'recovery', recoveryCodesLeft: admin.recoveryCodes.length });
});

// POST /api/admin/auth/2fa/setup → { secret, otpauthUrl } (not active until /enable)
router.post('/2fa/setup', authAdmin, async (req, res) => {
  const admin = await Admin.findById(req.admin._id);
  if (admin.totpEnabled) return res.status(400).json({ error: 'Two-factor is already on.' });
  const secret = totp.generateSecret();
  admin.totpPendingSecret = seal(secret);
  await admin.save();
  res.json({ secret, otpauthUrl: totp.otpauthUrl(secret, admin.email) });
});

// POST /api/admin/auth/2fa/enable { code } → { recoveryCodes } (shown once)
router.post('/2fa/enable', authAdmin, validate({ body: z.object({ code: z.string().trim().min(6).max(10) }) }), async (req, res) => {
  const admin = await Admin.findById(req.admin._id).select('+totpPendingSecret');
  if (!admin.totpPendingSecret) return res.status(400).json({ error: 'Start setup first.' });
  const secret = open(admin.totpPendingSecret);
  const step = totp.verify(secret, req.body.code);
  if (step === null) return res.status(400).json({ error: 'That code is not valid. Check the time on your phone and try again.' });
  const codes = newRecoveryCodes();
  Object.assign(admin, { totpEnabled: true, totpSecret: seal(secret), totpPendingSecret: null, totpLastStep: step, recoveryCodes: codes.map(hashCode) });
  await admin.save();
  await audit({ admin, ip: req.ip }, 'admin.2fa.enabled', 'Admin', admin._id);
  res.json({ recoveryCodes: codes });
});

// POST /api/admin/auth/2fa/disable { password, code }
router.post('/2fa/disable', authAdmin, validate({ body: z.object({ password: z.string().min(1), code: z.string().trim().min(6).max(20) }) }), async (req, res) => {
  const admin = await Admin.findById(req.admin._id).select('+totpSecret +totpLastStep +recoveryCodes');
  if (!admin.totpEnabled) return res.status(400).json({ error: 'Two-factor is not on.' });
  if (!(await bcrypt.compare(req.body.password, admin.passwordHash))) return res.status(401).json({ error: 'Wrong password.' });
  if (!(await checkSecondFactor(admin, req.body.code))) return res.status(401).json({ error: 'That code is not valid.' });
  Object.assign(admin, { totpEnabled: false, totpSecret: null, totpLastStep: 0, recoveryCodes: [] });
  await admin.save();
  await audit({ admin, ip: req.ip }, 'admin.2fa.disabled', 'Admin', admin._id);
  res.json({ message: 'Two-factor turned off.' });
});

// POST /api/admin/auth/2fa/recovery-codes { code } → new set (old ones stop working)
router.post('/2fa/recovery-codes', authAdmin, validate({ body: z.object({ code: z.string().trim().min(6).max(20) }) }), async (req, res) => {
  const admin = await Admin.findById(req.admin._id).select('+totpSecret +totpLastStep +recoveryCodes');
  if (!admin.totpEnabled) return res.status(400).json({ error: 'Two-factor is not on.' });
  if (!(await checkSecondFactor(admin, req.body.code))) return res.status(401).json({ error: 'That code is not valid.' });
  const codes = newRecoveryCodes();
  admin.recoveryCodes = codes.map(hashCode);
  await admin.save();
  res.json({ recoveryCodes: codes });
});

// POST /api/admin/auth/logout
router.post('/logout', async (req, res) => {
  await revokeToken(req.cookies?.adminToken, process.env.JWT_ADMIN_SECRET);
  res.clearCookie('adminToken', { httpOnly: true, sameSite: 'strict' });
  res.json({ message: 'Admin logged out.' });
});

// GET /api/admin/auth/me
router.get('/me', authAdmin, (req, res) => {
  res.json({ admin: req.admin });
});

module.exports = router;
module.exports.signAdminToken = signAdminToken;
module.exports.COOKIE_OPTIONS = COOKIE_OPTIONS;
