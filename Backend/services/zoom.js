/**
 * Zoom connector: users connect their Zoom account (OAuth); when a cloud
 * recording with a transcript finishes, Zoom calls our webhook and the
 * transcript is downloaded into the knowledge base (pending admin approval).
 */
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const ZoomConnection = require('../models/ZoomConnection');
const ZoomJob = require('../models/ZoomJob');
const { seal, open } = require('../lib/secretBox');
const cron = require('./cron');

const MAX_ATTEMPTS = 5;
const httpError = (status, message) => Object.assign(new Error(message), { status });
const cfg = () => ({
  clientId: process.env.ZOOM_CLIENT_ID,
  clientSecret: process.env.ZOOM_CLIENT_SECRET,
  redirectUri: process.env.ZOOM_REDIRECT_URI,
  webhookSecret: process.env.ZOOM_WEBHOOK_SECRET,
});
const configured = () => { const c = cfg(); return !!(c.clientId && c.clientSecret && c.redirectUri && c.webhookSecret); };
const stateSecret = () => `${process.env.JWT_SECRET}|zoom-state`;

function authorizeUrl(userId) {
  const c = cfg();
  const state = jwt.sign({ uid: String(userId), n: crypto.randomBytes(8).toString('hex') }, stateSecret(), { expiresIn: '10m' });
  const u = new URL('https://zoom.us/oauth/authorize');
  u.search = new URLSearchParams({ response_type: 'code', client_id: c.clientId, redirect_uri: c.redirectUri, state }).toString();
  return u.toString();
}

async function tokenRequest(params) {
  const c = cfg();
  const r = await fetch('https://zoom.us/oauth/token', {
    method: 'POST',
    headers: { authorization: `Basic ${Buffer.from(`${c.clientId}:${c.clientSecret}`).toString('base64')}`, 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) throw httpError(502, `Zoom token request failed (${r.status}).`);
  return r.json();
}

async function handleCallback(code, state) {
  let uid;
  try { ({ uid } = jwt.verify(state, stateSecret())); } catch { throw httpError(400, 'The Zoom sign-in link expired. Try connecting again.'); }
  const tok = await tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: cfg().redirectUri });
  const me = await fetch('https://api.zoom.us/v2/users/me', { headers: { authorization: `Bearer ${tok.access_token}` }, signal: AbortSignal.timeout(15000) });
  if (!me.ok) throw httpError(502, 'Could not read your Zoom profile.');
  const profile = await me.json();
  await ZoomConnection.findOneAndUpdate({ user: uid }, {
    zoomUserId: profile.id, zoomEmail: profile.email || null,
    accessToken: seal(tok.access_token), refreshToken: seal(tok.refresh_token),
    expiresAt: new Date(Date.now() + (tok.expires_in || 3600) * 1000), scope: tok.scope || '',
  }, { upsert: true });
  return uid;
}

async function accessTokenFor(userId) {
  const conn = await ZoomConnection.findOne({ user: userId }).select('+accessToken +refreshToken');
  if (!conn) throw httpError(400, 'Zoom is no longer connected for this user.');
  if (conn.expiresAt.getTime() - Date.now() > 60 * 1000) return open(conn.accessToken);
  const tok = await tokenRequest({ grant_type: 'refresh_token', refresh_token: open(conn.refreshToken) });
  conn.accessToken = seal(tok.access_token);
  if (tok.refresh_token) conn.refreshToken = seal(tok.refresh_token);
  conn.expiresAt = new Date(Date.now() + (tok.expires_in || 3600) * 1000);
  await conn.save();
  return tok.access_token;
}

// ── Webhook ──────────────────────────────────────────────────────────────────
function verifySignature(rawBody, timestamp, signature) {
  const secret = cfg().webhookSecret;
  if (!secret || !rawBody || !timestamp || !signature) return false;
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false; // replay window
  const expected = `v0=${crypto.createHmac('sha256', secret).update(`v0:${timestamp}:${rawBody}`).digest('hex')}`;
  const a = Buffer.from(expected); const b = Buffer.from(String(signature));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function urlValidation(plainToken) {
  return { plainToken, encryptedToken: crypto.createHmac('sha256', cfg().webhookSecret).update(plainToken).digest('hex') };
}

/** recording.completed → one job per transcript file of a connected host. */
async function onRecordingCompleted(body) {
  const obj = body?.payload?.object || {};
  const conn = await ZoomConnection.findOne({ zoomUserId: obj.host_id }).lean();
  if (!conn) return { queued: 0 };
  const files = (obj.recording_files || []).filter((f) => f.file_type === 'TRANSCRIPT' && f.download_url);
  let queued = 0;
  for (const f of files) {
    try {
      await ZoomJob.create({
        user: conn.user, meetingId: String(obj.uuid || obj.id), topic: obj.topic || 'Zoom meeting',
        startTime: obj.start_time ? new Date(obj.start_time) : null, downloadUrl: f.download_url,
        downloadToken: body.download_token ? seal(body.download_token) : null,
      });
      queued += 1;
    } catch (err) { if (err.code !== 11000) throw err; } // duplicate delivery
  }
  return { queued };
}

// ── Job processing ───────────────────────────────────────────────────────────
async function processJob(job) {
  const { addSource } = require('./knowledge');
  const full = await ZoomJob.findById(job._id).select('+downloadToken');
  let token = full.downloadToken ? open(full.downloadToken) : null;
  if (!token || full.attempts > 0) token = await accessTokenFor(full.user); // download tokens expire after 24h
  const r = await fetch(full.downloadUrl, { headers: { authorization: `Bearer ${token}` }, redirect: 'follow', signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error(`Download failed (HTTP ${r.status}).`);
  const { fromVtt } = require('./knowledge');
  const text = fromVtt(await r.text());
  const date = full.startTime ? full.startTime.toISOString().slice(0, 10) : '';
  const src = await addSource({
    kind: 'transcript', origin: 'zoom', title: `${full.topic}${date ? ` (${date})` : ''}`, text,
    addedBy: `user:${full.user}`, user: full.user, approved: false, meta: { meetingId: full.meetingId },
  });
  return src;
}

async function runJobs({ limit = 10 } = {}) {
  const due = await ZoomJob.find({ status: 'pending', nextAttemptAt: { $lte: new Date() } }).sort({ nextAttemptAt: 1 }).limit(limit).lean();
  const counts = { done: 0, retry: 0, dead: 0 };
  for (const j of due) {
    const claimed = await ZoomJob.findOneAndUpdate({ _id: j._id, status: 'pending' }, { status: 'processing' }, { returnDocument: 'after' });
    if (!claimed) continue;
    try {
      const src = await processJob(claimed);
      await ZoomJob.updateOne({ _id: j._id }, { status: 'done', source: src._id, lastError: null, $inc: { attempts: 1 } });
      counts.done += 1;
    } catch (err) {
      const attempts = claimed.attempts + 1;
      const dead = attempts >= MAX_ATTEMPTS;
      await ZoomJob.updateOne({ _id: j._id }, {
        status: dead ? 'dead' : 'pending', attempts, lastError: String(err.message).slice(0, 500),
        nextAttemptAt: new Date(Date.now() + 5 * 60 * 1000 * 2 ** (attempts - 1)),
      });
      counts[dead ? 'dead' : 'retry'] += 1;
    }
  }
  return { processed: due.length, ...counts };
}

async function retryJob(id) {
  const j = await ZoomJob.findOneAndUpdate({ _id: id, status: 'dead' }, { status: 'pending', attempts: 0, nextAttemptAt: new Date(), lastError: null }, { returnDocument: 'after' });
  if (!j) throw httpError(404, 'No dead job with that id.');
  return j;
}

cron.register({ name: 'zoom_transcripts', label: 'Import Zoom transcripts', everyMinutes: 5, feature: 'zoom', handler: () => runJobs() });

module.exports = { configured, authorizeUrl, handleCallback, verifySignature, urlValidation, onRecordingCompleted, runJobs, retryJob, accessTokenFor, MAX_ATTEMPTS };
