const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const User = require('../models/User');

/**
 * Soft-delete a user by anonymising them. Posts, answers, votes, reputation
 * and audit history stay attached to the (now anonymous) record, so
 * attribution and referential integrity are preserved.
 */
async function anonymiseUser(userId) {
  const user = await User.findById(userId);
  if (!user || user.isDeleted) return null;
  user.name = 'Deleted User';
  user.email = `deleted-${user._id}@deleted.invalid`;
  user.passwordHash = await bcrypt.hash(crypto.randomUUID(), 4); // breaks login
  user.isDeleted = true;
  user.deletedAt = new Date();
  user.active = false;
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  await user.save();
  return user;
}

module.exports = { anonymiseUser };
