const { optionalAdmin } = require('./authAdmin');
const authStudent = require('./authStudent');

/** Accepts an admin session (req.admin) or falls back to a student session (req.user). */
module.exports = function authAny(req, res, next) {
  optionalAdmin(req, res, () => {
    if (req.admin) { req.user = null; return next(); }
    return authStudent(req, res, next);
  });
};
