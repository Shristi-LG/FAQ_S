const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let app;
before(async () => { ({ app } = await h.setup()); });
after(h.teardown);

test('server boots and /api/health reports a connected DB', async () => {
  const res = await h.request(app).get('/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.body.db, 'connected');
});

test('cache routes load (Notification model exists)', async () => {
  const { agent } = await h.studentAgent(app);
  const res = await agent.get('/api/cache/top5');
  assert.equal(res.status, 200);
});

test('login validates input with zod', async () => {
  const res = await h.request(app).post('/api/auth/login').send({ email: 'nope' });
  assert.equal(res.status, 400);
  assert.match(res.body.error, /email/i);
});

test('logout revokes the token server-side', async () => {
  const { agent } = await h.studentAgent(app);
  const cookie = (await agent.get('/api/auth/me')).headers['set-cookie'];
  await agent.post('/api/auth/logout');
  const replay = await h.request(app).get('/api/auth/me').set('Cookie', cookie);
  assert.equal(replay.status, 401);
});

test('logout-all ends every session of the user', async () => {
  const { agent, user } = await h.studentAgent(app, { password: 'password123' });
  const other = h.request.agent(app);
  assert.equal((await other.post('/api/auth/login').send({ email: user.email, password: 'password123' })).status, 200);
  assert.equal((await other.get('/api/auth/me')).status, 200);

  assert.equal((await agent.post('/api/auth/logout-all')).status, 200);
  assert.equal((await other.get('/api/auth/me')).status, 401);
  assert.equal((await agent.get('/api/auth/me')).status, 401);
});

test('ban kills live sessions and blocks login; unban restores', async () => {
  const { agent: admin } = await h.adminAgent(app);
  const { agent, user } = await h.studentAgent(app, { password: 'password123' });
  assert.equal((await agent.get('/api/auth/me')).status, 200);

  assert.equal((await admin.post(`/api/admin/users/${user._id}/ban`).send({ reason: 'spam' })).status, 200);
  assert.equal((await agent.get('/api/auth/me')).status, 403);
  const relogin = await h.request(app).post('/api/auth/login').send({ email: user.email, password: 'password123' });
  assert.equal(relogin.status, 403);
  assert.equal(relogin.body.code, 'BANNED');

  await admin.post(`/api/admin/users/${user._id}/unban`);
  const ok = await h.request(app).post('/api/auth/login').send({ email: user.email, password: 'password123' });
  assert.equal(ok.status, 200);
});

test('suspend blocks until lifted; warn increments counter', async () => {
  const { agent: admin } = await h.adminAgent(app);
  const { user } = await h.makeUser({ password: 'password123' });
  assert.equal((await admin.post(`/api/admin/users/${user._id}/suspend`).send({ days: 0 })).status, 400);
  assert.equal((await admin.post(`/api/admin/users/${user._id}/suspend`).send({ days: 2 })).status, 200);
  const blocked = await h.request(app).post('/api/auth/login').send({ email: user.email, password: 'password123' });
  assert.equal(blocked.body.code, 'SUSPENDED');
  const warn = await admin.post(`/api/admin/users/${user._id}/warn`).send({ reason: 'tone' });
  assert.equal(warn.body.warningCount, 1);
  const log = await admin.get(`/api/admin/moderation-log?user=${user._id}`);
  assert.deepEqual(log.body.map((l) => l.action).sort(), ['suspend', 'warn']);
});

test('delete anonymises the user but keeps the record', async () => {
  const User = require('../models/User');
  const { agent: admin } = await h.adminAgent(app);
  const { user } = await h.makeUser({ name: 'Real Name', password: 'password123' });
  const email = user.email;
  assert.equal((await admin.delete(`/api/admin/users/${user._id}`)).status, 200);
  const after = await User.findById(user._id).lean();
  assert.equal(after.name, 'Deleted User');
  assert.equal(after.isDeleted, true);
  assert.notEqual(after.email, email);
  const login = await h.request(app).post('/api/auth/login').send({ email, password: 'password123' });
  assert.equal(login.status, 401);
});

test('admin mutations land in the audit log', async () => {
  const { agent: admin, admin: a } = await h.adminAgent(app);
  const { user } = await h.makeUser();
  await admin.post(`/api/admin/users/${user._id}/warn`).send({});
  await new Promise((r) => setTimeout(r, 50));
  const res = await admin.get('/api/admin/audit-log?action=warn');
  assert.ok(res.body.items.some((i) => i.adminEmail === a.email && i.targetId === String(user._id)));
});

test('audit log redacts passwords and secrets', async () => {
  const { agent: admin } = await h.adminAgent(app);
  const created = await admin.post('/api/admin/users').send({ name: 'New Student', email: 'redact@test.dev', password: 'supersecret123' });
  assert.equal(created.status, 201);
  await new Promise((r) => setTimeout(r, 50));
  const res = await admin.get('/api/admin/audit-log?action=POST');
  const entry = res.body.items.find((i) => i.details?.email === 'redact@test.dev');
  assert.ok(entry, 'user creation was audited');
  assert.equal(entry.details.password, '***');
  assert.ok(!JSON.stringify(res.body).includes('supersecret123'));

  const { redact } = require('../lib/audit');
  assert.deepEqual(redact({ zoom: { clientSecret: 'x', apiKey: 'y', name: 'ok' }, list: [{ token: 'z' }] }),
    { zoom: { clientSecret: '***', apiKey: '***', name: 'ok' }, list: [{ token: '***' }] });
});
