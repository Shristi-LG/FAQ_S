const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let app, cat;
before(async () => { ({ app } = await h.setup()); cat = await h.makeCategory(); });
after(h.teardown);

const User = () => require('../models/User');
const rep = async (id) => (await User().findById(id).lean()).reputation;

async function thread() {
  const { agent: asker, user: askerUser } = await h.studentAgent(app);
  const { agent: helper, user: helperUser } = await h.studentAgent(app);
  const q = await asker.post('/api/queries').send({ title: `Reputation thread ${Math.random()}`, category: cat._id });
  const c = await helper.post(`/api/community/queries/${q.body.query._id}/comments`).send({ body: 'Here is how to do it.' });
  return { asker, askerUser, helper, helperUser, qid: q.body.query._id, cid: c.body._id };
}

test('upvotes award +2 and toggling cannot farm points', async () => {
  const t = await thread();
  const { agent: voter } = await h.studentAgent(app);
  await voter.post(`/api/community/comments/${t.cid}/vote`).send({ value: 1 });
  assert.equal(await rep(t.helperUser._id), 2);
  for (let i = 0; i < 3; i++) {
    await voter.post(`/api/community/comments/${t.cid}/vote`).send({ value: 0 });
    await voter.post(`/api/community/comments/${t.cid}/vote`).send({ value: 1 });
  }
  assert.equal(await rep(t.helperUser._id), 2);
  await voter.post(`/api/community/comments/${t.cid}/vote`).send({ value: -1 });
  assert.equal(await rep(t.helperUser._id), 0); // +2 reversed, −1 clamps at 0
});

test('accepted answer +5 (reversed on un-accept), question upvote +2, badges', async () => {
  const t = await thread();
  await t.asker.post(`/api/community/comments/${t.cid}/accept`);
  assert.equal(await rep(t.helperUser._id), 5);
  const badges = (await User().findById(t.helperUser._id).lean()).badges.map((b) => b.key);
  assert.ok(badges.includes('first_solve') && badges.includes('first_answer'));
  await t.asker.post(`/api/community/comments/${t.cid}/accept`);
  assert.equal(await rep(t.helperUser._id), 0);

  await t.helper.post(`/api/community/queries/${t.qid}/upvote`);
  assert.equal(await rep(t.askerUser._id), 2);
  await t.helper.post(`/api/community/queries/${t.qid}/upvote`);
  assert.equal(await rep(t.askerUser._id), 0);
});

test('leaderboard (all-time and weekly) and profile', async () => {
  const { award } = require('../services/reputation');
  const { user: top } = await h.makeUser({ name: 'Top Helper' });
  await award(top._id, 'admin_adjustment', { delta: 120 });
  const { agent } = await h.studentAgent(app);
  const all = await agent.get('/api/reputation/leaderboard');
  assert.equal(all.body[0].name, 'Top Helper');
  assert.equal(all.body[0].rank, 1);
  assert.ok(all.body[0].badges.some((b) => b.key === 'helper'));
  const week = await agent.get('/api/reputation/leaderboard').query({ period: 'week' });
  assert.equal(week.body[0].points, 120);
  const p = await agent.get(`/api/reputation/users/${top._id}`);
  assert.equal(p.body.rank, 1);
  const me = await agent.get('/api/reputation/me');
  assert.equal(me.body.reputation, 0);
});

test('expert promotion needs 3 trusted nominations and min reputation', async () => {
  const { award } = require('../services/reputation');
  const { user: cand } = await h.makeUser();
  await award(cand._id, 'admin_adjustment', { delta: 60 });
  const { agent: newbie } = await h.studentAgent(app);
  assert.equal((await newbie.post(`/api/reputation/users/${cand._id}/nominate`)).status, 403);
  let last;
  for (let i = 0; i < 3; i++) {
    const { agent } = await h.studentAgent(app, { confidenceScore: 3 });
    last = await agent.post(`/api/reputation/users/${cand._id}/nominate`);
  }
  assert.equal(last.body.promoted, true);
  const u = await User().findById(cand._id).lean();
  assert.equal(u.expertPromoted, true);
  assert.ok(u.badges.some((b) => b.key === 'expert'));
});

test('moderator hiding a comment costs the author 5', async () => {
  const { award } = require('../services/reputation');
  const t = await thread();
  await award(t.helperUser._id, 'admin_adjustment', { delta: 10 });
  const { agent: reporter } = await h.studentAgent(app);
  await reporter.post('/api/community/reports').send({ targetType: 'comment', targetId: t.cid, reason: 'spam' });
  const { agent: admin } = await h.adminAgent(app);
  await admin.post('/api/admin/reports/resolve').send({ targetType: 'comment', targetId: t.cid, action: 'hide' });
  assert.equal(await rep(t.helperUser._id), 5);
});

test('admin can promote expert and adjust reputation', async () => {
  const { agent: admin } = await h.adminAgent(app);
  const { user } = await h.makeUser();
  await admin.post(`/api/admin/users/${user._id}/expert`).send({ expert: true });
  const r = await admin.post(`/api/admin/users/${user._id}/reputation`).send({ delta: 15, reason: 'Ran the onboarding session' });
  assert.equal(r.body.reputation, 15);
  const { tierOf } = require('../lib/tiers');
  assert.equal(tierOf(await User().findById(user._id).lean()), 'expert');
});
