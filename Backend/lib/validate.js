/**
 * Zod request validation.
 *   router.post('/', validate({ body: schema }), handler)
 * Parsed (coerced, defaulted, stripped) values replace req.body / req.validated.
 */
function validate(schemas) {
  return (req, res, next) => {
    req.validated = req.validated || {};
    for (const part of ['body', 'query', 'params']) {
      if (!schemas[part]) continue;
      const result = schemas[part].safeParse(req[part] ?? {});
      if (!result.success) {
        const issue = result.error.issues[0];
        const where = issue.path.length ? `${issue.path.join('.')}: ` : '';
        return res.status(400).json({ error: `${where}${issue.message}`, issues: result.error.issues });
      }
      req.validated[part] = result.data;
      if (part === 'body') req.body = result.data;
    }
    next();
  };
}

module.exports = { validate };
