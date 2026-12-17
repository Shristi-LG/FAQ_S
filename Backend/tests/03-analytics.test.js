const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let app;
before(async () => {
  ({ app } = await h.setup());
  await require('../models/FAQ').init();
  await h.makeFaq({ question: 'How do I reset my portal password?', answer: 'Use the forgot password link.', category: 'ACCOUNT' });
});
after(h.teardown);

test('searches are logged, zero results feed analytics', async () => {
  const { agent: admin } = await h.adminAgent(app);
  await h.request(app).get('/api/search').query({ q: 'reset password' });
  const zero = await h.request(app).get('/api/search').query({ q: 'quantum teleportation' });
  assert.equal(zero.body.results.length, 0);
  assert.ok(zero.body.searchId);
  await h.request(app).post(`/api/search/${zero.body.searchId}/click`).send({ id: 'x', type: 'faq' });

  const res = await admin.get('/api/admin/analytics/overview');
  assert.equal(res.status, 200);
  assert.equal(res.body.search.total, 2);
  assert.equal(res.body.search.zeroResultRate, 0.5);
  assert.equal(res.body.search.zeroResultQueries[0].query, 'quantum teleportation');
  assert.equal(res.body.stats.faqs, 1);
});

test('search-as-you-type fragments are logged as one search', async () => {
  const SearchLog = require('../models/SearchLog');
  const before = await SearchLog.countDocuments();
  const search = (q, ua = 'browser-A') => h.request(app).get('/api/search').query({ q }).set('User-Agent', ua);

  const ids = [];
  for (const q of ['when do', 'when do i get my sti', 'when do i get my stipend']) ids.push((await search(q)).body.searchId);
  assert.equal(new Set(ids).size, 1, 'typing one query reuses one log entry');
  assert.equal((await SearchLog.findById(ids[0]).lean()).query, 'when do i get my stipend');

  await search('when do', 'browser-B'); // someone else → their own entry
  await search('offer letter'); // a new query → new entry
  const clicked = (await search('offer letter please')).body.searchId; // still typing → same entry
  await h.request(app).post(`/api/search/${clicked}/click`).send({ id: 'x', type: 'faq' });
  await search('offer letter please help'); // after a click → new entry

  assert.equal(await SearchLog.countDocuments() - before, 4);
});

test('report missing FAQ → admin promotes it to a real FAQ', async () => {
  const { agent: admin } = await h.adminAgent(app);
  const { agent: s1 } = await h.studentAgent(app);
  const { agent: s2 } = await h.studentAgent(app);
  assert.equal((await s1.post('/api/search/report-missing').send({ q: 'Is there a dress code?' })).status, 201);
  const second = await s2.post('/api/search/report-missing').send({ q: 'is there a DRESS code', note: 'for demo day' });
  assert.equal(second.body.reportCount, 2);

  const list = await admin.get('/api/admin/unresolved-searches');
  assert.equal(list.body.length, 1);
  assert.equal(list.body[0].reporterCount, 2);

  const promoted = await admin.post(`/api/admin/unresolved-searches/${list.body[0]._id}/promote`)
    .send({ question: 'Is there a dress code?', answer: 'Smart casual.', category: 'general' });
  assert.equal(promoted.status, 201);
  assert.equal(promoted.body.faq.category, 'GENERAL');
  assert.match(promoted.body.faq.displayNumber, /^\d+\.\d+$/);
  assert.equal((await admin.get('/api/admin/unresolved-searches')).body.length, 0);
});

test('admin FAQ CRUD auto-numbers within a category', async () => {
  const { agent: admin } = await h.adminAgent(app);
  const a = await admin.post('/api/admin/faqs').send({ question: 'What is the stipend?', answer: 'Rs 10k.', category: 'Money' });
  const b = await admin.post('/api/admin/faqs').send({ question: 'When is it paid?', answer: 'Monthly.', category: 'money' });
  assert.equal(a.body.moduleNumber, b.body.moduleNumber);
  assert.equal(b.body.questionNumber, a.body.questionNumber + 1);
  assert.equal((await admin.post('/api/admin/faqs').send({ question: 'x' })).status, 400);
  const upd = await admin.patch(`/api/admin/faqs/${a.body._id}`).send({ popularBadge: true });
  assert.equal(upd.body.popularBadge, true);
  assert.equal((await admin.delete(`/api/admin/faqs/${b.body._id}`)).status, 200);
  const list = await admin.get('/api/admin/faqs').query({ search: 'stipend' });
  assert.equal(list.body.total, 1);
  assert.equal((await h.request(app).get('/api/admin/faqs')).status, 401);
});

test('promote-faq on a query now creates the FAQ', async () => {
  const FAQ = require('../models/FAQ');
  const Query = require('../models/Query');
  const { agent: admin } = await h.adminAgent(app);
  const cat = await h.makeCategory();
  const { user } = await h.makeUser();
  const q = await Query.create({ title: 'Can I switch project teams?', category: cat._id, submittedBy: user._id });
  const res = await admin.patch(`/api/admin/queries/${q._id}/promote-faq`).send({ question: q.title, answer: 'Yes, before week 3.', category: 'Projects', tags: 'teams, switch' });
  assert.equal(res.status, 200);
  const faq = await FAQ.findOne({ question: q.title }).lean();
  assert.ok(faq);
  assert.equal(faq.resolvedViaEscalation, true);
  assert.deepEqual(faq.tags, ['teams', 'switch']);
});
