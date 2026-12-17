const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const Admin = require('../models/Admin');
const authAdmin = require('../middleware/authAdmin');
const { validate } = require('../lib/validate');
const { revokeToken } = require('../lib/tokens');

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

  res.cookie('adminToken', signAdminToken(admin), COOKIE_OPTIONS);
  res.json({ admin: { _id: admin._id, name: admin.name, email: admin.email } });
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
