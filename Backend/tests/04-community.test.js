const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let app, cat;
before(async () => { ({ app } = await h.setup()); cat = await h.makeCategory(); });
after(h.teardown);

async function ask(agent, title = 'How do I configure the VPN for the lab?') {
  const r = await agent.post('/api/queries').send({ title: `${title} ${Math.random().toString(36).slice(2, 8)}`, category: cat._id });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.query._id;
}

test('thread: comment, reply, vote, accept locks the answer', async () => {
  const { agent: asker } = await h.studentAgent(app);
  const { agent: helper } = await h.studentAgent(app);
  const { agent: voter } = await h.studentAgent(app);
  const qid = await ask(asker);

  const c = await helper.post(`/api/community/queries/${qid}/comments`).send({ body: 'Use the openvpn profile from the wiki.' });
  assert.equal(c.status, 201);
  const reply = await asker.post(`/api/community/queries/${qid}/comments`).send({ body: 'Which wiki page?', parentId: c.body._id });
  assert.equal(String(reply.body.parent), c.body._id);

  assert.equal((await helper.post(`/api/community/comments/${c.body._id}/vote`).send({ value: 1 })).status, 400); // own
  const v = await voter.post(`/api/community/comments/${c.body._id}/vote`).send({ value: 1 });
  assert.equal(v.body.upvotes, 1);
  const flip = await voter.post(`/api/community/comments/${c.body._id}/vote`).send({ value: -1 });
  assert.deepEqual([flip.body.upvotes, flip.body.downvotes], [0, 1]);

  assert.equal((await voter.post(`/api/community/comments/${c.body._id}/accept`)).status, 403);
  assert.equal((await asker.post(`/api/community/comments/${c.body._id}/accept`)).body.accepted, true);

  const thread = await asker.get(`/api/community/queries/${qid}`);
  assert.equal(thread.body.query.status, 'answered');
  assert.equal(thread.body.query.answer, 'Use the openvpn profile from the wiki.');
  assert.equal(thread.body.comments[0].isAccepted, true);
  assert.equal(thread.body.comments.length, 2);

  const edit = await helper.patch(`/api/community/comments/${c.body._id}`).send({ body: 'changed' });
  assert.equal(edit.status, 403);
  // un-accept reopens the question
  await asker.post(`/api/community/comments/${c.body._id}/accept`);
  assert.equal((await asker.get(`/api/community/queries/${qid}`)).body.query.status, 'posted');
});

test('edit / delete own comment; others cannot', async () => {
  const { agent: a } = await h.studentAgent(app);
  const { agent: b } = await h.studentAgent(app);
  const qid = await ask(a, 'Where is the lab schedule posted?');
  const c = await b.post(`/api/community/queries/${qid}/comments`).send({ body: 'On the noticeboard.' });
  assert.equal((await a.patch(`/api/community/comments/${c.body._id}`).send({ body: 'hijack' })).status, 403);
  assert.equal((await b.patch(`/api/community/comments/${c.body._id}`).send({ body: 'On the online noticeboard.' })).status, 200);
  assert.equal((await b.delete(`/api/community/comments/${c.body._id}`)).status, 200);
  const thread = await a.get(`/api/community/queries/${qid}`);
  assert.equal(thread.body.comments[0].body, '[deleted]');
  assert.equal(thread.body.query.commentCount, 0);
});

test('admin comments are verified', async () => {
  const { agent: a } = await h.studentAgent(app);
  const { agent: admin } = await h.adminAgent(app);
  const qid = await ask(a, 'Is attendance mandatory on Fridays?');
  const c = await admin.post(`/api/community/queries/${qid}/comments`).send({ body: 'Yes, it is.' });
  assert.equal(c.body.isVerified, true);
  assert.equal(c.body.author.role, 'admin');
});

test('upvote toggle, browse sorting, bookmarks', async () => {
  const { agent: a } = await h.studentAgent(app);
  const { agent: b } = await h.studentAgent(app);
  const qid = await ask(a, 'Can we use our own laptops in the lab?');
  assert.equal((await a.post(`/api/community/queries/${qid}/upvote`)).status, 400);
  assert.equal((await b.post(`/api/community/queries/${qid}/upvote`)).body.voteCount, 2);
  assert.equal((await b.post(`/api/community/queries/${qid}/upvote`)).body.voteCount, 1);

  const list = await b.get('/api/community/queries').query({ sort: 'unanswered', q: 'laptops' });
  assert.equal(list.body.items.length, 1);

  const faq = await h.makeFaq();
  assert.equal((await b.post('/api/community/bookmarks').send({ targetType: 'faq', targetId: String(faq._id) })).body.bookmarked, true);
  await b.post('/api/community/bookmarks').send({ targetType: 'query', targetId: qid });
  const saved = await b.get('/api/community/bookmarks');
  assert.equal(saved.body.length, 2);
  assert.equal((await b.post('/api/community/bookmarks').send({ targetType: 'faq', targetId: String(faq._id) })).body.bookmarked, false);
  assert.equal((await b.get('/api/community/bookmarks')).body.length, 1);
});

test('reports: 3 outdated reports flag an FAQ for review; admin resolves', async () => {
  const FAQ = require('../models/FAQ');
  const faq = await h.makeFaq();
  for (let i = 0; i < 3; i++) {
    const { agent } = await h.studentAgent(app);
    assert.equal((await agent.post('/api/community/reports').send({ targetType: 'faq', targetId: String(faq._id), reason: 'outdated' })).status, 201);
  }
  assert.equal((await FAQ.findById(faq._id).lean()).reviewStatus, 'pending_review');

  const { agent: admin } = await h.adminAgent(app);
  const groups = (await admin.get('/api/admin/reports')).body;
  const g = groups.find((x) => String(x.target) === String(faq._id));
  assert.equal(g.count, 3);
  const r = await admin.post('/api/admin/reports/resolve').send({ targetType: 'faq', targetId: String(faq._id), action: 'review' });
  assert.match(r.body.message, /3 report/);
});

test('fixing a reported FAQ closes its outdated reports; one new report does not re-flag', async () => {
  const FAQ = require('../models/FAQ');
  const Report = require('../models/Report');
  const report = async (faq, reason = 'outdated') => {
    const { agent } = await h.studentAgent(app);
    return agent.post('/api/community/reports').send({ targetType: 'faq', targetId: String(faq._id), reason });
  };
  const { agent: admin } = await h.adminAgent(app);

  // Path 1: review queue → "still correct"
  const a = await h.makeFaq();
  for (let i = 0; i < 3; i++) await report(a);
  await report(a, 'spam'); // unrelated report stays open for moderators
  assert.equal((await admin.post(`/api/admin/faq-review/${a._id}/verify`)).status, 200);
  assert.equal(await Report.countDocuments({ target: a._id, status: 'open' }), 1);
  await report(a);
  assert.equal((await FAQ.findById(a._id).lean()).reviewStatus, 'ok', 'a single new report must not re-flag');

  // Path 2: editing the answer from FAQ management
  const b = await h.makeFaq();
  for (let i = 0; i < 3; i++) await report(b, 'incorrect');
  assert.equal((await admin.patch(`/api/admin/faqs/${b._id}`).send({ answer: 'Corrected answer.' })).status, 200);
  assert.equal(await Report.countDocuments({ target: b._id, status: 'open' }), 0);
  const closed = await Report.findOne({ target: b._id }).lean();
  assert.equal(closed.status, 'resolved');
});

test('image upload accepts real images only', async () => {
  const { agent } = await h.studentAgent(app);
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4c00000000049454e44ae426082', 'hex');
  const ok = await agent.post('/api/uploads/image').attach('image', png, { filename: 'a.png', contentType: 'image/png' });
  assert.equal(ok.status, 201);
  assert.match(ok.body.url, /^\/uploads\/images\/.+\.png$/);
  const served = await h.request(app).get(ok.body.url);
  assert.equal(served.status, 200);
  const fake = await agent.post('/api/uploads/image').attach('image', Buffer.from('<script>alert(1)</script>'), { filename: 'x.png', contentType: 'image/png' });
  assert.equal(fake.status, 400);
  require('fs').rmSync(require('path').resolve(__dirname, '..', ok.body.url.slice(1)));
});

test('community stats', async () => {
  const { agent } = await h.studentAgent(app);
  const s = await agent.get('/api/community/stats');
  assert.equal(s.status, 200);
  assert.ok(s.body.questions >= 1);
  assert.ok(s.body.topContributors.length >= 0);
});
