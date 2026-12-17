const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const User = require('../models/User');
const authStudent = require('../middleware/authStudent');
const { accessBlock } = require('../middleware/authStudent');
const { validate } = require('../lib/validate');
const { signStudentToken, revokeToken } = require('../lib/tokens');
const { tierOf } = require('../lib/tiers');

const COOKIE_OPTIONS = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict',
  maxAge: (parseInt(process.env.JWT_INACTIVITY_MINUTES) || 10) * 60 * 1000,
});

function publicUser(u) {
  return {
    _id: u._id,
    name: u.name,
    email: u.email,
    confidenceScore: u.confidenceScore,
    confidenceTier: tierOf(u),
    reputation: u.reputation || 0,
    spurtiPoints: u.spurtiPoints || 0,
    badges: u.badges || [],
    requirePasswordReset: u.requirePasswordReset,
    warningCount: u.warningCount || 0,
    batch: u.batch || null,
  };
}

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('A valid email is required.'),
  password: z.string().min(1, 'Password is required.'),
});

// POST /api/auth/login
router.post('/login', validate({ body: loginSchema }), async (req, res) => {
  const { email, password } = req.body;

  const user = await User.findOne({ email });
  if (!user || user.isDeleted) return res.status(401).json({ error: 'Invalid email or password.' });

  const match = await bcrypt.compare(password, user.passwordHash);
  if (!match) return res.status(401).json({ error: 'Invalid email or password.' });

  const block = accessBlock(user);
  if (block) return res.status(block.status).json({ error: block.error, ...(block.code ? { code: block.code } : {}) });

  res.cookie('studentToken', signStudentToken(user), COOKIE_OPTIONS());
  res.json({ user: publicUser(user) });
});

// POST /api/auth/logout — revokes the current token server-side too
router.post('/logout', async (req, res) => {
  await revokeToken(req.cookies?.studentToken, process.env.JWT_STUDENT_SECRET);
  res.clearCookie('studentToken', { httpOnly: true, sameSite: 'strict' });
  res.json({ message: 'Logged out.' });
});

// POST /api/auth/logout-all — invalidates every session of this user
router.post('/logout-all', authStudent, async (req, res) => {
  await User.updateOne({ _id: req.user._id }, { $inc: { tokenVersion: 1 } });
  res.clearCookie('studentToken', { httpOnly: true, sameSite: 'strict' });
  res.json({ message: 'Logged out of all sessions.' });
});

// GET /api/auth/me — check current session (used on page load)
router.get('/me', authStudent, (req, res) => {
  res.json(publicUser(req.user));
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required.'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters.'),
});

// POST /api/auth/change-password — for first-login password reset
router.post('/change-password', authStudent, validate({ body: changePasswordSchema }), async (req, res) => {
  const { currentPassword, newPassword } = req.body;

  const user = await User.findById(req.user._id);
  const match = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!match) return res.status(401).json({ error: 'Current password is incorrect.' });

  user.passwordHash = await bcrypt.hash(newPassword, 12);
  user.requirePasswordReset = false;
  await user.save();

  res.json({ message: 'Password changed successfully.' });
});

module.exports = router;
module.exports.publicUser = publicUser;
