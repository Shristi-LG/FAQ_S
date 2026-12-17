const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let app, faqs;
before(async () => {
  ({ app } = await h.setup());
  await require('../models/FAQ').init();
  await require('../models/Query').init();
  faqs = await Promise.all([
    h.makeFaq({ question: 'How do I get my NOC certificate?', answer: 'Upload the NOC form on the portal.', category: 'NOC PROCESS' }),
    h.makeFaq({ question: 'When is the internship stipend paid?', answer: 'Stipends are paid monthly.', category: 'STIPEND' }),
    h.makeFaq({ question: 'Where do I upload the NOC signed by my college?', answer: 'Use the documents tab.', category: 'NOC PROCESS' }),
  ]);
});
after(h.teardown);

test('hybrid keyword search ranks the matching FAQ first', async () => {
  const res = await h.request(app).get('/api/search').query({ q: 'stipend paid' });
  assert.equal(res.status, 200);
  assert.equal(res.body.results[0].id, String(faqs[1]._id));
  assert.equal(res.body.semantic, false);
});

test('everyday words find the FAQ term ("salary" → stipend FAQ)', async () => {
  const { expandQuery } = require('../lib/synonyms');
  assert.equal(expandQuery('when do I get my salary'), 'when do I get my salary stipend');
  assert.equal(expandQuery('is there a stipend'), 'is there a stipend'); // no duplicate
  assert.equal(expandQuery('paidmore'), 'paidmore'); // whole words only

  for (const q of ['my salary', 'how much will I be paid']) {
    const res = await h.request(app).get('/api/search').query({ q });
    assert.equal(res.body.results[0]?.id, String(faqs[1]._id), q);
    assert.equal(res.body.query, q); // the user's words are echoed, not the expansion
  }
});

test('helpful button increments the count; unknown FAQ is 404', async () => {
  const res = await h.request(app).post(`/api/faqs/${faqs[0]._id}/helpful`);
  assert.equal(res.status, 200);
  assert.equal(res.body.helpfulCount, 1);
  assert.equal((await h.request(app).post('/api/faqs/64b000000000000000000000/helpful')).status, 404);
});

test('search validates q', async () => {
  assert.equal((await h.request(app).get('/api/search')).status, 400);
});

test('suggest returns FAQ titles', async () => {
  const res = await h.request(app).get('/api/search/suggest').query({ q: 'NOC' });
  assert.ok(res.body.length >= 2);
  assert.ok(res.body.every((s) => /NOC/i.test(s.title)));
});

test('FAQ detail and related endpoints', async () => {
  const one = await h.request(app).get(`/api/faqs/${faqs[0]._id}`);
  assert.equal(one.body.question, faqs[0].question);
  const related = await h.request(app).get(`/api/faqs/${faqs[0]._id}/related`);
  assert.equal(related.status, 200);
  assert.ok(related.body.some((r) => r.id === String(faqs[2]._id)));
  assert.ok(!related.body.some((r) => r.id === String(faqs[0]._id)));
  assert.equal((await h.request(app).get('/api/faqs/nope')).status, 400);
});

test('similarity scan surfaces official FAQ matches', async () => {
  const { agent } = await h.studentAgent(app);
  const res = await agent.post('/api/similarity/scan').send({ title: 'internship stipend paid when' });
  assert.equal(res.status, 200);
  assert.equal(res.body.faqMatches[0]._id, String(faqs[1]._id));
});

test('answered community queries are searchable', async () => {
  const Query = require('../models/Query');
  const cat = await h.makeCategory();
  const { user } = await h.makeUser();
  await Query.create({ title: 'Is the hackathon mandatory for interns?', category: cat._id, submittedBy: user._id, status: 'answered', answer: 'Yes, attendance is required.' });
  const res = await h.request(app).get('/api/search').query({ q: 'hackathon mandatory' });
  assert.equal(res.body.results[0].type, 'community');
});
