const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let app, cat;
before(async () => { ({ app } = await h.setup()); cat = await h.makeCategory(); });
after(h.teardown);

async function ask(agent) {
  const r = await agent.post('/api/queries').send({ title: `Notification test ${Math.random()}`, category: cat._id });
  return r.body.query._id;
}

test('replies, nested replies and accepts create in-app notifications', async () => {
  const { agent: asker } = await h.studentAgent(app);
  const { agent: helper } = await h.studentAgent(app);
  const qid = await ask(asker);
  const c = await helper.post(`/api/community/queries/${qid}/comments`).send({ body: 'Try restarting.' });
  let n = await asker.get('/api/notifications');
  assert.equal(n.body.unread, 1);
  assert.equal(n.body.items[0].type, 'new_reply');
  assert.equal(n.body.items[0].link, `/forum/q/${qid}`);

  await asker.post(`/api/community/queries/${qid}/comments`).send({ body: 'Did not help', parentId: c.body._id });
  n = await helper.get('/api/notifications');
  assert.equal(n.body.items[0].type, 'comment_reply');

  await asker.post(`/api/community/comments/${c.body._id}/accept`);
  n = await helper.get('/api/notifications');
  const types = n.body.items.map((i) => i.type);
  assert.ok(types.includes('answer_accepted'));
  assert.ok(types.includes('badge_awarded'));

  // asker also earned "First Answer" for their own reply
  const unread = (await asker.get('/api/notifications/unread-count')).body.unread;
  assert.equal(unread, 2);
  assert.equal((await asker.post('/api/notifications/read-all')).body.updated, unread);
  assert.equal((await asker.get('/api/notifications/unread-count')).body.unread, 0);
});

test('admin answer notifies asker and followers in-app (email left to legacy path)', async () => {
  const { agent: asker } = await h.studentAgent(app);
  const { agent: follower } = await h.studentAgent(app);
  const { agent: admin } = await h.adminAgent(app);
  const qid = await ask(asker);
  await follower.post(`/api/community/queries/${qid}/upvote`);
  await admin.patch(`/api/admin/queries/${qid}/answer`).send({ answer: 'Official answer.' });
  assert.equal((await asker.get('/api/notifications')).body.items[0].type, 'post_answered');
  assert.equal((await follower.get('/api/notifications')).body.items[0].type, 'followed_answered');
  const Outbox = require('../models/NotificationOutbox');
  assert.equal(await Outbox.countDocuments(), 0); // SMTP not configured in tests
});

test('settings: disabling a type stops it; phone is validated', async () => {
  const { agent: asker } = await h.studentAgent(app);
  const { agent: helper } = await h.studentAgent(app);
  const s = await asker.get('/api/notifications/settings');
  assert.ok(s.body.types.find((t) => t.type === 'new_reply').inApp);
  assert.equal((await asker.put('/api/notifications/settings').send({ phone: '12345' })).status, 400);
  assert.equal((await asker.put('/api/notifications/settings').send({ prefs: { new_reply: { inApp: false } }, phone: '+919876543210' })).status, 200);
  const qid = await ask(asker);
  await helper.post(`/api/community/queries/${qid}/comments`).send({ body: 'hello there' });
  assert.equal((await asker.get('/api/notifications')).body.total, 0);
  assert.equal((await asker.get('/api/notifications/settings')).body.phone, '+919876543210');
});

test('outbox retries with backoff and goes dead after 5 attempts', async () => {
  process.env.SMTP_HOST = 'invalid.localhost'; process.env.SMTP_USER = 'x'; process.env.SMTP_PORT = '1';
  const Outbox = require('../models/NotificationOutbox');
  const { deliver } = require('../services/notify');
  const item = await Outbox.create({ channel: 'email', to: 'a@b.c', subject: 's', body: 'b' });
  for (let i = 0; i < 5; i++) {
    await Outbox.updateOne({ _id: item._id }, { nextAttemptAt: new Date(0) });
    await deliver(item._id);
  }
  const after = await Outbox.findById(item._id).lean();
  assert.equal(after.attempts, 5);
  assert.equal(after.status, 'dead');
  assert.ok(after.lastError);
  delete process.env.SMTP_HOST; delete process.env.SMTP_USER; delete process.env.SMTP_PORT;
});

test('moderator warning notifies the user', async () => {
  const { agent: admin } = await h.adminAgent(app);
  const { agent, user } = await h.studentAgent(app);
  await admin.post(`/api/admin/users/${user._id}/warn`).send({ reason: 'Be kind' });
  const n = await agent.get('/api/notifications');
  assert.equal(n.body.items[0].type, 'moderation_warning');
  assert.match(n.body.items[0].message, /Be kind/);
});
