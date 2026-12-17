const AdminAuditLog = require('../models/AdminAuditLog');

/** Record an admin action. Never throws — auditing must not break the request. */
async function audit(req, action, targetType = null, targetId = null, details = null) {
  try {
    await AdminAuditLog.create({
      admin: req.admin?._id || null,
      adminEmail: req.admin?.email || null,
      action,
      targetType,
      targetId: targetId ? String(targetId) : null,
      details,
      ip: req.ip,
    });
  } catch (err) {
    console.error('Audit log failed:', err.message);
  }
}

const SECRET_KEY = /password|secret|token|code|api[-_]?key|credential/i;

/** Copy of a request body with secret-looking fields masked, at any depth. */
function redact(value, depth = 0) {
  if (depth > 5 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, SECRET_KEY.test(k) ? '***' : redact(v, depth + 1)]));
}

module.exports = { audit, redact };

/**
 * Router-level middleware: after any successful non-GET admin request,
 * write an audit entry ("PATCH /queries/:id/answer"). Mount on /api/admin.
 */
function auditAdminMutations(req, res, next) {
  if (req.method === 'GET' || req.method === 'OPTIONS' || req.path.startsWith('/auth')) return next();
  res.on('finish', () => {
    if (res.statusCode >= 400 || !req.admin) return;
    const routePath = req.route?.path || req.path;
    const body = redact(req.body || {});
    audit(req, `${req.method} ${routePath}`, routePath.split('/')[1] || null, req.params?.id || null, Object.keys(body).length ? body : null);
  });
  next();
}

module.exports.auditAdminMutations = auditAdminMutations;
