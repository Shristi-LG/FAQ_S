const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let app;
before(async () => { ({ app } = await h.setup()); });
after(h.teardown);

const FAQ = () => require('../models/FAQ');
const DAY = 86400000;

test('daily job flags FAQs past their tier interval only', async () => {
  const old = new Date(Date.now() - 40 * DAY);
  const volatile = await h.makeFaq({ freshnessTier: 'volatile', lastVerifiedAt: old });
  const evergreen = await h.makeFaq({ freshnessTier: 'evergreen', lastVerifiedAt: old });
  const cron = require('../services/cron');
  const run = await cron.run('faq_freshness');
  assert.equal(run.status, 'success');
  assert.ok(run.result.flagged >= 1);
  const v = await FAQ().findById(volatile._id).lean();
  assert.equal(v.reviewStatus, 'pending_review');
  assert.equal(v.flagType, 'auto');
  assert.equal(v.reviewCycle, 1);
  assert.equal((await FAQ().findById(evergreen._id).lean()).reviewStatus, 'ok');
});

test('3 "still accurate" votes re-verify; duplicates rejected', async () => {
  const faq = await h.makeFaq({ reviewStatus: 'pending_review', reviewCycle: 1 });
  const agents = await Promise.all([1, 2, 3].map(() => h.studentAgent(app)));
  const q = await agents[0].agent.get('/api/freshness/queue');
  assert.ok(q.body.some((f) => String(f._id) === String(faq._id)));
  await agents[0].agent.post(`/api/freshness/${faq._id}/vote`).send({ vote: 'still_accurate' });
  assert.equal((await agents[0].agent.post(`/api/freshness/${faq._id}/vote`).send({ vote: 'still_accurate' })).status, 409);
  await agents[1].agent.post(`/api/freshness/${faq._id}/vote`).send({ vote: 'still_accurate' });
  const last = await agents[2].agent.post(`/api/freshness/${faq._id}/vote`).send({ vote: 'still_accurate' });
  assert.equal(last.body.outcome, 'verified');
  const f = await FAQ().findById(faq._id).lean();
  assert.equal(f.reviewStatus, 'ok');
  assert.ok(Date.now() - new Date(f.lastVerifiedAt).getTime() < 5000);
  assert.equal((await agents[0].agent.post(`/api/freshness/${faq._id}/vote`).send({ vote: 'needs_update' })).status, 400);
});

test('3 "needs update" votes escalate; admin fixes and re-verifies', async () => {
  const faq = await h.makeFaq({ reviewStatus: 'pending_review', reviewCycle: 1 });
  for (let i = 0; i < 3; i++) {
    const { agent } = await h.studentAgent(app);
    await agent.post(`/api/freshness/${faq._id}/vote`).send({ vote: 'needs_update', comment: 'Deadline moved' });
  }
  assert.equal((await FAQ().findById(faq._id).lean()).reviewStatus, 'escalated');
  const { agent: admin } = await h.adminAgent(app);
  const list = await admin.get('/api/admin/faq-review').query({ status: 'escalated' });
  const item = list.body.find((f) => String(f._id) === String(faq._id));
  assert.equal(item.tally.needs_update, 3);
  assert.equal(item.comments[0].comment, 'Deadline moved');
  const fixed = await admin.patch(`/api/admin/faq-review/${faq._id}/update`).send({ answer: 'New deadline is June 30.' });
  assert.equal(fixed.body.reviewStatus, 'ok');
  const log = await admin.get(`/api/admin/faq-review/${faq._id}/log`);
  assert.deepEqual(log.body.slice(0, 2).map((l) => l.action), ['verified', 'updated']);
});

test('admin jobs API: list, reconfigure, run', async () => {
  const { agent: admin } = await h.adminAgent(app);
  const jobs = await admin.get('/api/admin/jobs');
  const j = jobs.body.find((x) => x.name === 'faq_freshness');
  assert.equal(j.everyMinutes, 1440);
  await admin.put('/api/admin/jobs/faq_freshness').send({ everyMinutes: 720, enabled: false });
  const after = (await admin.get('/api/admin/jobs')).body.find((x) => x.name === 'faq_freshness');
  assert.deepEqual([after.everyMinutes, after.enabled], [720, false]);
  const r = await admin.post('/api/admin/jobs/faq_freshness/run');
  assert.equal(r.body.status, 'success');
  assert.equal((await admin.post('/api/admin/jobs/nope/run')).status, 404);
});
