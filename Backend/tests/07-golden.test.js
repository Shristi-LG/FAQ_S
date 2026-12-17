const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let app;
before(async () => { ({ app } = await h.setup()); });
after(h.teardown);

const ticket = (sp, title = 'Exam portal locked me out') => ({ title, description: 'I cannot access the exam portal before the deadline.', sp });

test('starting SP, submit spends SP, cooldown blocks repeat', async () => {
  const { agent } = await h.studentAgent(app);
  const s = await agent.get('/api/golden/status');
  assert.equal(s.body.spurtiPoints, 20);
  assert.equal(s.body.canSubmit, true);

  assert.equal((await agent.post('/api/golden').send(ticket(5))).status, 400); // below min 10
  const ok = await agent.post('/api/golden').send(ticket(15));
  assert.equal(ok.status, 201);
  assert.equal(ok.body.balance, 5);

  const again = await agent.post('/api/golden').send(ticket(10));
  assert.equal(again.status, 429);
  assert.equal(again.body.code, 'COOLDOWN');
  assert.ok((await agent.get('/api/golden/status')).body.nextAllowedAt);
});

test('insufficient SP is rejected without charging', async () => {
  const { agent, user } = await h.studentAgent(app);
  const r = await agent.post('/api/golden').send(ticket(50));
  assert.equal(r.body.code, 'INSUFFICIENT_SP');
  const User = require('../models/User');
  const u = await User.findById(user._id).lean();
  assert.equal(u.spurtiPoints, 20);
  assert.equal(u.lastGoldenAt, null);
});

test('concurrent submissions cannot overspend', async () => {
  const { agent, user } = await h.studentAgent(app);
  const results = await Promise.all([1, 2, 3, 4].map(() => agent.post('/api/golden').send(ticket(10))));
  assert.equal(results.filter((r) => r.status === 201).length, 1);
  const User = require('../models/User');
  assert.equal((await User.findById(user._id).lean()).spurtiPoints, 10);
});

test('queue is ordered by SP and anonymous; admin resolves and user is notified', async () => {
  const { agent: a, user: ua } = await h.studentAgent(app);
  const { agent: b } = await h.studentAgent(app);
  const { agent: admin } = await h.adminAgent(app);
  const GoldenTicket = require('../models/GoldenTicket');
  await GoldenTicket.deleteMany({});
  await admin.post(`/api/admin/users/${ua._id}/spurti`).send({ delta: 100, reason: 'Hackathon winner' });
  await a.post('/api/golden').send(ticket(60, 'Big problem'));
  await b.post('/api/golden').send(ticket(12, 'Small problem'));

  const q = await b.get('/api/golden/queue');
  assert.deepEqual(q.body.map((t) => t.title), ['Big problem', 'Small problem']);
  assert.equal(q.body[0].user, undefined);
  assert.equal(q.body[1].mine, true);

  const adminQ = await admin.get('/api/admin/golden');
  assert.ok(adminQ.body[0].user.email);
  const r = await admin.post(`/api/admin/golden/${adminQ.body[0]._id}/resolve`).send({ note: 'Unlocked your account.' });
  assert.equal(r.status, 200);
  assert.equal((await admin.post(`/api/admin/golden/${adminQ.body[0]._id}/reject`).send({})).status, 404);
  const n = await a.get('/api/notifications');
  assert.equal(n.body.items[0].type, 'golden_ticket_update');
  const logs = await admin.get('/api/admin/golden-logs');
  assert.ok(logs.body.some((l) => l.action === 'resolved'));
  assert.ok(logs.body.some((l) => l.action === 'sp_granted'));
});

test('reputation earns SP; feature flag can switch Golden Ticket off', async () => {
  const { award } = require('../services/reputation');
  const { agent, user } = await h.studentAgent(app);
  await award(user._id, 'admin_adjustment', { delta: 7 });
  assert.equal((await agent.get('/api/golden/status')).body.spurtiPoints, 27);

  const { agent: admin } = await h.adminAgent(app);
  const f = await admin.get('/api/admin/features');
  assert.ok(f.body.flags.find((x) => x.key === 'golden_ticket').enabled);
  await admin.put('/api/admin/features/golden_ticket').send({ enabled: false });
  assert.equal((await agent.get('/api/golden/status')).status, 404);
  assert.equal((await h.request(app).get('/api/features')).body.golden_ticket, false);
  await admin.put('/api/admin/features/golden_ticket').send({ enabled: true });

  assert.equal((await admin.put('/api/admin/settings/golden.minSp').send({ value: -1 })).status, 400);
  await admin.put('/api/admin/settings/golden.minSp').send({ value: 25 });
  assert.equal((await agent.get('/api/golden/status')).body.minSp, 25);
  await admin.put('/api/admin/settings/golden.minSp').send({ value: 10 });
});
