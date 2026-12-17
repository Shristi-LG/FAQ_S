const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let app;
before(async () => { ({ app } = await h.setup()); });
after(h.teardown);

test('batches: FAQ list and search show the batch plus shared FAQs; move/copy/archive', async () => {
  const { agent: admin } = await h.adminAgent(app);
  const a = (await admin.post('/api/admin/batches').send({ key: 'summer-26', name: 'Summer 2026', isDefault: true })).body;
  const b = (await admin.post('/api/admin/batches').send({ key: 'winter-26', name: 'Winter 2026' })).body;
  assert.equal((await admin.post('/api/admin/batches').send({ key: 'summer-26', name: 'dup' })).status, 409);

  const shared = await h.makeFaq({ question: 'Where is the shared handbook kept?', answer: 'On the portal.' });
  const onlyA = await h.makeFaq({ question: 'When does summer orientation start?', answer: 'June 1.', batch: a._id });
  await h.makeFaq({ question: 'When does winter orientation start?', answer: 'Dec 1.', batch: b._id });

  const list = await h.request(app).get('/api/faqs').query({ batch: a._id });
  const ids = list.body.map((f) => String(f._id));
  assert.ok(ids.includes(String(shared._id)) && ids.includes(String(onlyA._id)));
  assert.equal(list.body.length, 2);

  const s = await h.request(app).get('/api/search').query({ q: 'orientation start', batch: a._id });
  assert.ok(s.body.results.every((r) => !/winter/i.test(r.title)));
  assert.ok(s.body.results.some((r) => /summer/i.test(r.title)));

  const copy = await admin.post('/api/admin/faqs/batch').send({ faqIds: [String(onlyA._id)], batch: b._id, mode: 'copy' });
  assert.equal(copy.body.copied, 1);
  const move = await admin.post('/api/admin/faqs/batch').send({ faqIds: [String(onlyA._id)], batch: null });
  assert.equal(move.body.moved, 1);
  const overview = await admin.get('/api/admin/batches');
  assert.equal(overview.body.shared, 2);
  assert.equal(overview.body.batches.find((x) => x.key === 'winter-26').faqCount, 2);

  await admin.put(`/api/admin/batches/${b._id}`).send({ status: 'archived' });
  const pub = await h.request(app).get('/api/batches');
  assert.deepEqual(pub.body.map((x) => x.key), ['summer-26']);
  assert.equal(pub.body[0].isDefault, true);

  const { agent } = await h.studentAgent(app);
  assert.equal((await agent.put('/api/me/batch').send({ batch: b._id })).status, 400); // archived
  await agent.put('/api/me/batch').send({ batch: a._id });
  assert.equal(String((await agent.get('/api/auth/me')).body.batch), String(a._id));
});

test('onboarding journey: batch-scoped steps, progress, dismiss', async () => {
  const { agent: admin } = await h.adminAgent(app);
  const batch = (await admin.post('/api/admin/batches').send({ key: 'cohort-x', name: 'Cohort X' })).body;
  const s1 = (await admin.post('/api/admin/onboarding').send({ kind: 'step', title: 'Read the FAQ', actionUrl: '/faq', order: 1 })).body;
  await admin.post('/api/admin/onboarding').send({ kind: 'step', title: 'Join the Cohort X channel', batch: batch._id, order: 2 });
  await admin.post('/api/admin/onboarding').send({ kind: 'resource', title: 'Handbook', actionUrl: 'https://example.org/handbook.pdf' });
  assert.equal((await admin.post('/api/admin/onboarding').send({ kind: 'step', title: 'Bad link', actionUrl: 'javascript:alert(1)' })).status, 400);

  const guest = await h.request(app).get('/api/onboarding');
  assert.equal(guest.body.steps.length, 1);
  assert.equal(guest.body.resources.length, 1);

  const { agent } = await h.studentAgent(app);
  await agent.put('/api/me/batch').send({ batch: batch._id });
  await agent.post(`/api/onboarding/steps/${s1._id}/complete`);
  const mine = await agent.get('/api/onboarding');
  assert.deepEqual(mine.body.progress, { done: 1, total: 2 });
  await agent.post('/api/onboarding/dismiss');
  assert.equal((await agent.get('/api/onboarding')).body.dismissed, true);
});
