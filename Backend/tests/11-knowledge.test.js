const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const h = require('./helpers');

let app;
let reply;
before(async () => {
  Object.assign(process.env, { ZOOM_CLIENT_ID: 'cid', ZOOM_CLIENT_SECRET: 'csec', ZOOM_REDIRECT_URI: 'http://localhost:5002/api/zoom/callback', ZOOM_WEBHOOK_SECRET: 'whsec' });
  ({ app } = await h.setup());
  require('../services/ai/client')._setTestProvider(async () => ({ text: JSON.stringify(reply), usage: {} }));
});
after(async () => { require('../services/ai/client')._setTestProvider(null); await h.teardown(); });

const VTT = `WEBVTT

1
00:00:01.000 --> 00:00:04.000
<v Coordinator>The project report deadline is moved to 30 June.

2
00:00:04.500 --> 00:00:07.000
<v Coordinator>Submit it through the portal, not by email.
`;

test('vtt parsing and chunking', () => {
  const k = require('../services/knowledge');
  const text = k.fromVtt(VTT);
  assert.equal(text, 'The project report deadline is moved to 30 June.\nSubmit it through the portal, not by email.');
  const chunks = k.chunk('word '.repeat(1000));
  assert.ok(chunks.length >= 4);
  assert.ok(chunks.every((c) => c.length <= 1200));
});

test('secretBox round-trips and detects tampering', () => {
  const { seal, open } = require('../lib/secretBox');
  const s = seal('token-123');
  assert.notEqual(s, 'token-123');
  assert.equal(open(s), 'token-123');
  const parts = s.split(':'); parts[3] = Buffer.from('xxxxxxxxx').toString('base64');
  assert.throws(() => open(parts.join(':')));
});

test('user transcript waits for approval before it is searchable; admin upload is immediate', async () => {
  const { agent } = await h.studentAgent(app);
  const up = await agent.post('/api/knowledge/transcripts').field('title', 'Weekly sync').attach('file', Buffer.from(VTT), 'sync.vtt');
  assert.equal(up.status, 201);
  assert.equal(up.body.approved, false);
  const { hybridSearch } = require('../services/search');
  assert.equal((await hybridSearch('project report deadline', { sources: ['knowledge'] })).results.length, 0);

  const { agent: admin } = await h.adminAgent(app);
  const list = await admin.get('/api/admin/knowledge').query({ pending: '1' });
  assert.equal(list.body[0].status, 'ready');
  await admin.post(`/api/admin/knowledge/${up.body._id}/approve`).send({ approved: true });
  const found = await hybridSearch('project report deadline', { sources: ['knowledge'] });
  assert.equal(found.results[0].type, 'knowledge');
  assert.match(found.results[0].url, new RegExp(`/knowledge/${up.body._id}`));
  const view = await h.request(app).get(`/api/knowledge/${up.body._id}`);
  assert.equal(view.body.chunks.length, 1);

  const doc = await admin.post('/api/admin/knowledge/upload').attach('files', Buffer.from('Hostel check-in starts at 9am on Monday. Bring your ID card and admission letter.'), 'hostel.md');
  assert.equal(doc.body[0].ok, true);
  assert.equal((await hybridSearch('hostel check-in', { sources: ['knowledge'] })).results.length, 1);
});

test('web pages: private addresses are refused', async () => {
  const { agent: admin } = await h.adminAgent(app);
  for (const url of ['http://127.0.0.1:5002/api/health', 'http://localhost/', 'file:///etc/passwd']) {
    const r = await admin.post('/api/admin/knowledge/webpage').send({ url });
    assert.equal(r.status, 400, url);
  }
  const k = require('../services/knowledge');
  assert.ok(k.isPrivateIp('10.1.2.3') && k.isPrivateIp('192.168.0.1') && k.isPrivateIp('::1') && k.isPrivateIp('169.254.169.254'));
  assert.ok(!k.isPrivateIp('8.8.8.8'));
});

test('AI extraction → review → promote to FAQ', async () => {
  const { agent: admin } = await h.adminAgent(app);
  const up = await admin.post('/api/admin/knowledge/upload').attach('files', Buffer.from(VTT), 'meeting.vtt');
  reply = { items: [
    { question: 'When is the project report due?', answer: '30 June, via the portal.', confidence: 0.9, category: 'Projects' },
    { question: '', answer: 'skip me', confidence: 0.5, category: '' },
  ] };
  const ex = await admin.post(`/api/admin/knowledge/${up.body[0]._id}/extract`);
  assert.equal(ex.body.created, 1);
  const again = await admin.post(`/api/admin/knowledge/${up.body[0]._id}/extract`);
  assert.equal(again.body.created, 0); // de-duplicated
  const list = await admin.get('/api/admin/knowledge-insights');
  assert.equal(list.body.length, 1);
  const pr = await admin.post(`/api/admin/knowledge-insights/${list.body[0]._id}/promote`).send({ category: 'Projects' });
  assert.equal(pr.status, 201);
  assert.equal(pr.body.faq.question, 'When is the project report due?');
  assert.equal(pr.body.insight.status, 'promoted');
  const rej = await admin.post(`/api/admin/knowledge-insights/${list.body[0]._id}/reject`);
  assert.equal(rej.body.status, 'rejected');
});

function signed(body, ts = Math.floor(Date.now() / 1000)) {
  const raw = JSON.stringify(body);
  const sig = `v0=${crypto.createHmac('sha256', 'whsec').update(`v0:${ts}:${raw}`).digest('hex')}`;
  return { raw, headers: { 'x-zm-request-timestamp': String(ts), 'x-zm-signature': sig, 'content-type': 'application/json' } };
}

test('zoom webhook: signature, url validation, recording → job → transcript, retries and DLQ', async () => {
  const { agent: admin } = await h.adminAgent(app);
  await admin.put('/api/admin/features/zoom').send({ enabled: true });
  require('../lib/config').refresh && await require('../lib/config').refresh();

  const bad = await h.request(app).post('/api/zoom/webhook').set({ 'x-zm-request-timestamp': String(Math.floor(Date.now() / 1000)), 'x-zm-signature': 'v0=nope' }).send({ event: 'x' });
  assert.equal(bad.status, 401);

  const v = signed({ event: 'endpoint.url_validation', payload: { plainToken: 'abc' } });
  const val = await h.request(app).post('/api/zoom/webhook').set(v.headers).send(v.raw);
  assert.equal(val.body.encryptedToken, crypto.createHmac('sha256', 'whsec').update('abc').digest('hex'));

  // A connected user (tokens sealed at rest)
  const { user } = await h.studentAgent(app);
  const { seal } = require('../lib/secretBox');
  const ZoomConnection = require('../models/ZoomConnection');
  await ZoomConnection.create({ user: user._id, zoomUserId: 'host-1', accessToken: seal('at'), refreshToken: seal('rt'), expiresAt: new Date(Date.now() + 3600e3) });
  const raw = await ZoomConnection.findOne({ user: user._id }).select('+accessToken').lean();
  assert.ok(raw.accessToken.startsWith('v1:'));

  const rec = { event: 'recording.completed', download_token: 'dl-token', payload: { object: { host_id: 'host-1', uuid: 'm-1', topic: 'Mentor call', start_time: '2026-12-01T10:00:00Z',
    recording_files: [{ file_type: 'MP4', download_url: 'https://zoom.example/v.mp4' }, { file_type: 'TRANSCRIPT', download_url: 'https://zoom.example/t.vtt' }] } } };
  const s = signed(rec);
  const r = await h.request(app).post('/api/zoom/webhook').set(s.headers).send(s.raw);
  assert.equal(r.body.queued, 1);
  const s2 = signed(rec); // duplicate delivery
  assert.equal((await h.request(app).post('/api/zoom/webhook').set(s2.headers).send(s2.raw)).body.queued, 0);

  const realFetch = global.fetch;
  let fail = true;
  global.fetch = async (url, init) => {
    assert.equal(String(url), 'https://zoom.example/t.vtt');
    assert.match(init.headers.authorization, /^Bearer (dl-token|at)$/);
    return fail ? new Response('nope', { status: 500 }) : new Response(VTT, { status: 200 });
  };
  const zoom = require('../services/zoom');
  const ZoomJob = require('../models/ZoomJob');
  try {
    const first = await zoom.runJobs();
    assert.equal(first.retry, 1);
    // Exhaust retries → dead letter
    for (let i = 0; i < 4; i++) { await ZoomJob.updateMany({}, { nextAttemptAt: new Date(0) }); await zoom.runJobs(); }
    const dead = await admin.get('/api/admin/zoom/jobs').query({ status: 'dead' });
    assert.equal(dead.body.jobs.length, 1);
    assert.equal(dead.body.jobs[0].attempts, 5);
    await admin.post(`/api/admin/zoom/jobs/${dead.body.jobs[0]._id}/retry`);
    fail = false;
    const ok = await zoom.runJobs();
    assert.equal(ok.done, 1);
  } finally { global.fetch = realFetch; }
  const src = await require('../models/KnowledgeSource').findOne({ origin: 'zoom' }).lean();
  assert.equal(src.title, 'Mentor call (2026-12-01)');
  assert.equal(src.approved, false);
});
