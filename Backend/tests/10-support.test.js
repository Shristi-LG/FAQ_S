const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let app;
before(async () => { ({ app } = await h.setup()); });
after(h.teardown);

test('categories seed with 6 defaults and field schemas', async () => {
  const r = await h.request(app).get('/api/support/categories');
  assert.equal(r.body.length, 6);
  const stipend = r.body.find((c) => c.key === 'stipend');
  assert.ok(stipend.guidance.length > 10);
  assert.ok(stipend.fields.some((f) => f.key === 'month' && f.required));
});

test('ticket lifecycle: create → admin reply → follow-up → resolve; internal notes hidden', async () => {
  const { agent, user } = await h.studentAgent(app);
  const bad = await agent.post('/api/support').send({ categoryKey: 'certificate', subject: 'Certificate problem', message: 'My certificate has an issue.', values: { issue: 'Lost in space' } });
  assert.equal(bad.status, 400);
  assert.match(bad.body.error, /What is the problem/);
  const missing = await agent.post('/api/support').send({ categoryKey: 'stipend', subject: 'Stipend missing', message: 'I have not been paid yet.', values: {} });
  assert.equal(missing.status, 400);

  const created = await agent.post('/api/support').send({
    categoryKey: 'stipend', subject: 'Stipend missing for May', message: 'I have not received the May stipend.',
    values: { month: 'May', amount_expected: '5000', extra: 'dropped' },
  });
  assert.equal(created.status, 201);
  const id = created.body._id;
  assert.equal(created.body.number, 1);
  assert.deepEqual(created.body.values, { month: 'May', amount_expected: 5000 });

  const { agent: admin } = await h.adminAgent(app);
  const inbox = await admin.get('/api/admin/support');
  assert.equal(inbox.body.length, 1);
  await admin.post(`/api/admin/support/${id}/reply`).send({ body: 'Checked with finance', internal: true });
  await admin.post(`/api/admin/support/${id}/reply`).send({ body: 'Please confirm your bank last 4 digits.', status: 'waiting_user' });

  const mine = await agent.get(`/api/support/${id}`);
  assert.equal(mine.body.status, 'waiting_user');
  assert.ok(!mine.body.messages.some((m) => m.internal));
  assert.ok(mine.body.messages.some((m) => /bank last 4/.test(m.body)));

  const follow = await agent.post(`/api/support/${id}/messages`).send({ body: 'It is 1234.' });
  assert.equal(follow.body.status, 'open');

  await admin.patch(`/api/admin/support/${id}`).send({ status: 'resolved', priority: 'high' });
  const n = await require('../models/Notification').find({ notifiedUser: user._id, type: 'support_update' }).lean();
  assert.ok(n.length >= 2);

  const stats = await admin.get('/api/admin/support-analytics');
  assert.equal(stats.body.timing.total, 1);
  assert.ok(stats.body.timing.firstResponseHours >= 0);
  assert.equal(stats.body.byCategory[0].name, 'Stipend & payments');

  // Other users can't see it
  const { agent: other } = await h.studentAgent(app);
  assert.equal((await other.get(`/api/support/${id}`)).status, 404);
  // Closed tickets don't accept replies
  await agent.post(`/api/support/${id}/close`);
  assert.equal((await agent.post(`/api/support/${id}/messages`).send({ body: 'hello?' })).status, 400);
});

test('admin edits category field schema', async () => {
  const { agent: admin } = await h.adminAgent(app);
  const created = await admin.post('/api/admin/support-categories').send({
    key: 'hostel', name: 'Hostel', fields: [{ key: 'room', label: 'Room number', type: 'text', required: true }, { key: 'kind', label: 'Kind', type: 'select' }],
  });
  assert.equal(created.status, 400); // select without options
  const ok = await admin.post('/api/admin/support-categories').send({ key: 'hostel', name: 'Hostel', fields: [{ key: 'room', label: 'Room number', type: 'text', required: true }] });
  assert.equal(ok.status, 201);
  await admin.put(`/api/admin/support-categories/${ok.body._id}`).send({ active: false });
  const pub = await h.request(app).get('/api/support/categories');
  assert.ok(!pub.body.some((c) => c.key === 'hostel'));
});
