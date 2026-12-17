const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let app;
let reply; // what the fake model returns next
let seen = [];
before(async () => {
  ({ app } = await h.setup());
  require('../services/ai/client')._setTestProvider(async (req) => {
    seen.push(req);
    const v = typeof reply === 'function' ? reply(req) : reply;
    return { text: typeof v === 'string' ? v : JSON.stringify(v), usage: { input: 100, output: 20 } };
  });
});
after(async () => { require('../services/ai/client')._setTestProvider(null); await h.teardown(); });
beforeEach(() => { seen = []; });

const Query = () => require('../models/Query');

test('ask-ai answers from FAQ sources with citations; logs the call', async () => {
  await h.makeFaq({ question: 'When is the stipend paid?', answer: 'The stipend is paid on the 5th of every month.' });
  reply = { answer: 'On the 5th of each month.', answerable: true, confidence: 0.9, citations: [1, 99], reasoning: 'FAQ 1' };
  const { agent } = await h.studentAgent(app);
  const r = await agent.post('/api/ask-ai').field('question', 'when is the stipend paid');
  assert.equal(r.status, 200);
  assert.equal(r.body.answer, 'On the 5th of each month.');
  assert.equal(r.body.sources.length, 1); // out-of-range citation dropped
  assert.match(r.body.sources[0].title, /stipend/);
  assert.match(seen[0].text, /\[1\] \(faq\) When is the stipend paid\?/);
  assert.ok(seen[0].schema.properties.citations);
  const { agent: admin } = await h.adminAgent(app);
  const logs = await admin.get('/api/admin/ai/logs');
  assert.equal(logs.body.logs[0].status, 'ok');
  assert.equal(logs.body.logs[0].model, 'claude-opus-5-5');
});

test('signed-out quota: 5 per day, then 429; images forwarded', async () => {
  reply = { answer: 'x', answerable: false, confidence: 0.1, citations: [], reasoning: '' };
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
  const first = await h.request(app).post('/api/ask-ai').field('question', 'what about my id card').attach('files', png, { filename: 'a.png', contentType: 'image/png' });
  assert.equal(first.status, 200);
  assert.equal(first.body.remaining, 4);
  assert.equal(seen[0].attachments[0].mimetype, 'image/png');
  for (let i = 0; i < 4; i++) await h.request(app).post('/api/ask-ai').field('question', 'another question');
  const blocked = await h.request(app).post('/api/ask-ai').field('question', 'one more');
  assert.equal(blocked.status, 429);
  const status = await h.request(app).get('/api/ask-ai/status');
  assert.equal(status.body.remaining, 0);
});

test('auto-answer bands: post / review / escalate, and admin approval', async () => {
  const { user } = await h.studentAgent(app);
  const cat = await h.makeCategory();
  const mk = (title) => Query().create({ title, category: cat._id, submittedBy: user._id, createdAt: new Date(Date.now() - 3600e3) });
  const [hi, mid, low] = await Promise.all([mk('High confidence question'), mk('Medium confidence question'), mk('Low confidence question')]);
  await h.makeFaq({ question: 'confidence question reference', answer: 'Reference answer about confidence.' });
  reply = (req) => {
    const q = req.text.split('Question: ')[1];
    const c = /High/.test(q) ? 0.95 : /Medium/.test(q) ? 0.7 : 0.3;
    return { answer: `AI answer ${c}`, answerable: true, confidence: c, citations: [1], reasoning: 'r' };
  };
  const cron = require('../services/cron');
  const run = await cron.run('auto_answer');
  assert.equal(run.status, 'success');
  assert.deepEqual([run.result.posted, run.result.review, run.result.escalated], [1, 1, 1]);

  const q1 = await Query().findById(hi._id).lean();
  assert.equal(q1.status, 'answered');
  assert.equal(q1.answerSource, 'ai');
  assert.equal((await Query().findById(low._id).lean()).status, 'posted');

  const { agent: admin } = await h.adminAgent(app);
  const queue = await admin.get('/api/admin/ai/queue');
  assert.equal(queue.body.length, 1);
  assert.equal(String(queue.body[0].query._id), String(mid._id));
  const ok = await admin.post(`/api/admin/ai/queue/${queue.body[0]._id}/approve`).send({ answer: 'Edited answer' });
  assert.equal(ok.body.reviewStatus, 'approved');
  const q2 = await Query().findById(mid._id).lean();
  assert.deepEqual([q2.status, q2.answer, q2.answerSource], ['answered', 'Edited answer', 'ai']);
  // Already-resolved questions are not re-run
  assert.equal((await admin.post(`/api/admin/queries/${hi._id}/run-ai`)).status, 400);
  // The asker was notified about the AI answer
  const n = await require('../models/Notification').find({ notifiedUser: user._id }).lean();
  assert.ok(n.some((x) => /has an answer/.test(x.message)));
});

test('FAQ audit flags confident non-accurate verdicts into review', async () => {
  const good = await h.makeFaq({ question: 'Where is the office?', answer: 'Room 101.' });
  const bad = await h.makeFaq({ question: 'What is the deadline?', answer: 'March 1.' });
  reply = (req) => (/deadline/.test(req.text)
    ? { verdict: 'outdated', confidence: 0.85, reasoning: 'Students report April 1', suggestion: 'Update to April 1' }
    : { verdict: 'accurate', confidence: 0.9, reasoning: 'ok', suggestion: '' });
  const { agent: admin } = await h.adminAgent(app);
  const a = await admin.post(`/api/admin/faqs/${bad._id}/audit`);
  assert.equal(a.body.flagged, true);
  await admin.post(`/api/admin/faqs/${good._id}/audit`);
  const FAQ = require('../models/FAQ');
  const b = await FAQ.findById(bad._id).lean();
  assert.deepEqual([b.reviewStatus, b.flagType, b.aiAudit.verdict], ['pending_review', 'ai_audit', 'outdated']);
  assert.equal((await FAQ.findById(good._id).lean()).reviewStatus, 'ok');
});

test('malformed model output and missing provider are handled', async () => {
  reply = 'not json at all';
  const { agent } = await h.studentAgent(app);
  const r = await agent.post('/api/ask-ai').field('question', 'anything here');
  assert.equal(r.status, 502);
  const { agent: admin } = await h.adminAgent(app);
  const cfg = await admin.put('/api/admin/ai/config/ask').send({ provider: 'xai', effort: 'low' });
  assert.equal(cfg.body.model, 'grok-3-mini');
  require('../services/ai/client')._setTestProvider(null);
  delete process.env.XAI_API_KEY;
  const r2 = await agent.post('/api/ask-ai').field('question', 'anything here');
  assert.equal(r2.status, 503);
});
