const mongoose = require('mongoose');

/** Route guard: 400 unless every named param is a valid ObjectId. */
function requireObjectIds(...names) {
  return (req, res, next) => {
    for (const n of names) {
      if (!mongoose.Types.ObjectId.isValid(req.params[n])) {
        return res.status(400).json({ error: `Invalid ${n}.` });
      }
    }
    next();
  };
}

module.exports = { requireObjectIds };
