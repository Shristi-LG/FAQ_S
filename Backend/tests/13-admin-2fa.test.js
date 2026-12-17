const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const totp = require('../lib/totp');

let app;
before(async () => { ({ app } = await h.setup()); });
after(h.teardown);

test('TOTP matches the RFC 6238 test vector', () => {
  // RFC 6238 SHA-1 secret "12345678901234567890", T=59s → 94287082 (8 digits) → last 6: 287082
  const secret = totp.base32Encode(Buffer.from('12345678901234567890'));
  assert.equal(totp.generate(secret, 59 * 1000), '287082');
  assert.equal(totp.generate(secret, 1111111109 * 1000), '081804');
  assert.notEqual(totp.verify(secret, '287082', { ms: 59 * 1000 }), null);
  assert.equal(totp.verify(secret, '000000', { ms: 59 * 1000 }), null);
});

test('enable 2FA, login needs code, no code reuse, recovery codes, lockout, disable', async () => {
  const { agent, admin } = await h.adminAgent(app);
  const setup = await agent.post('/api/admin/auth/2fa/setup');
  assert.match(setup.body.otpauthUrl, /^otpauth:\/\/totp\//);
  assert.equal((await agent.post('/api/admin/auth/2fa/enable').send({ code: '000000' })).status, 400);
  const en = await agent.post('/api/admin/auth/2fa/enable').send({ code: totp.generate(setup.body.secret) });
  assert.equal(en.body.recoveryCodes.length, 10);

  const Admin = require('../models/Admin');
  const stored = await Admin.findById(admin._id).select('+totpSecret +recoveryCodes').lean();
  assert.ok(stored.totpSecret.startsWith('v1:'));
  assert.ok(!stored.recoveryCodes.includes(en.body.recoveryCodes[0]));

  // Fresh login → pending; admin APIs refuse the pending token
  const a2 = h.request.agent(app);
  const login = await a2.post('/api/admin/auth/login').send({ email: admin.email, password: 'adminpass123' });
  assert.equal(login.body.requires2fa, true);
  const blocked = await a2.get('/api/admin/auth/me');
  assert.equal(blocked.body.code, 'TOTP_REQUIRED');

  // Current code was used to enable → reuse is refused; next step works
  assert.equal((await a2.post('/api/admin/auth/2fa/verify').send({ code: totp.generate(setup.body.secret) })).status, 401);
  const next = totp.generate(setup.body.secret, Date.now() + 30000);
  const ok = await a2.post('/api/admin/auth/2fa/verify').send({ code: next });
  assert.equal(ok.status, 200);
  assert.equal((await a2.get('/api/admin/auth/me')).status, 200);

  // Recovery code works once
  const a3 = h.request.agent(app);
  await a3.post('/api/admin/auth/login').send({ email: admin.email, password: 'adminpass123' });
  const rc = await a3.post('/api/admin/auth/2fa/verify').send({ code: en.body.recoveryCodes[0].toUpperCase() });
  assert.equal(rc.body.usedRecoveryCode, true);
  assert.equal(rc.body.recoveryCodesLeft, 9);
  const a4 = h.request.agent(app);
  await a4.post('/api/admin/auth/login').send({ email: admin.email, password: 'adminpass123' });
  assert.equal((await a4.post('/api/admin/auth/2fa/verify').send({ code: en.body.recoveryCodes[0] })).status, 401);

  // Lockout after 5 wrong codes
  for (let i = 0; i < 3; i++) await a4.post('/api/admin/auth/2fa/verify').send({ code: '111111' });
  const last = await a4.post('/api/admin/auth/2fa/verify').send({ code: '111111' });
  assert.match(last.body.error, /Too many/);
  assert.equal((await a4.post('/api/admin/auth/2fa/verify').send({ code: en.body.recoveryCodes[1] })).status, 401);

  // Disable needs password + valid factor
  assert.equal((await a2.post('/api/admin/auth/2fa/disable').send({ password: 'wrong', code: en.body.recoveryCodes[2] })).status, 401);
  const off = await a2.post('/api/admin/auth/2fa/disable').send({ password: 'adminpass123', code: en.body.recoveryCodes[2] });
  assert.equal(off.status, 200);
  const a5 = h.request.agent(app);
  const plain = await a5.post('/api/admin/auth/login').send({ email: admin.email, password: 'adminpass123' });
  assert.ok(plain.body.admin);
  const log = await a2.get('/api/admin/audit-log');
  assert.ok(JSON.stringify(log.body).includes('admin.2fa.enabled'));
});
