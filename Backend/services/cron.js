/**
 * Minimal persistent scheduler. Jobs declare an interval; the last run is
 * stored in CronJobRun, so restarts don't re-run or skip jobs. Admins can
 * change intervals, pause jobs and trigger runs.
 */
const CronJobRun = require('../models/CronJobRun');
const CronSchedule = require('../models/CronSchedule');
const { isEnabled } = require('../lib/config');

const jobs = new Map(); // name → { name, label, everyMinutes, feature, handler }
const running = new Set();
let timer = null;

function register(job) {
  jobs.set(job.name, job);
}

async function effective(job) {
  const o = await CronSchedule.findOne({ job: job.name }).lean();
  return {
    everyMinutes: o?.everyMinutes || job.everyMinutes,
    enabled: o?.enabled ?? true,
  };
}

/** Run a job now. Returns the CronJobRun document. */
async function run(name, trigger = 'manual') {
  const job = jobs.get(name);
  if (!job) throw Object.assign(new Error(`Unknown job: ${name}`), { status: 404 });
  if (running.has(name)) throw Object.assign(new Error(`${name} is already running.`), { status: 409 });
  running.add(name);
  const rec = await CronJobRun.create({ job: name, trigger });
  const started = Date.now();
  try {
    const result = await job.handler({ trigger });
    rec.status = 'success';
    rec.result = result ?? null;
  } catch (err) {
    rec.status = 'failed';
    rec.error = String(err.message || err).slice(0, 1000);
  } finally {
    rec.finishedAt = new Date();
    rec.durationMs = Date.now() - started;
    await rec.save();
    running.delete(name);
  }
  return rec;
}

async function tick() {
  for (const job of jobs.values()) {
    if (running.has(job.name)) continue;
    const { everyMinutes, enabled } = await effective(job);
    if (!enabled || (job.feature && !(await isEnabled(job.feature)))) continue;
    const last = await CronJobRun.findOne({ job: job.name, trigger: 'schedule' }).sort({ startedAt: -1 }).lean();
    if (!last || Date.now() - new Date(last.startedAt).getTime() >= everyMinutes * 60 * 1000) {
      run(job.name, 'schedule').catch((e) => console.error(`Cron ${job.name}:`, e.message));
    }
  }
}

function start(checkEveryMs = 60 * 1000) {
  if (timer) return;
  timer = setInterval(() => tick().catch((e) => console.error('Cron tick failed:', e.message)), checkEveryMs);
  timer.unref();
  setTimeout(() => tick().catch(() => {}), 10 * 1000).unref();
}

async function list() {
  const out = [];
  for (const job of jobs.values()) {
    const eff = await effective(job);
    const runs = await CronJobRun.find({ job: job.name }).sort({ startedAt: -1 }).limit(5).lean();
    out.push({
      name: job.name,
      label: job.label,
      feature: job.feature || null,
      defaultEveryMinutes: job.everyMinutes,
      ...eff,
      featureEnabled: job.feature ? await isEnabled(job.feature) : true,
      running: running.has(job.name),
      lastRuns: runs,
    });
  }
  return out;
}

async function configure(name, { everyMinutes, enabled }) {
  if (!jobs.has(name)) throw Object.assign(new Error(`Unknown job: ${name}`), { status: 404 });
  const update = {};
  if (everyMinutes !== undefined) update.everyMinutes = everyMinutes;
  if (enabled !== undefined) update.enabled = enabled;
  await CronSchedule.updateOne({ job: name }, update, { upsert: true });
}

module.exports = { register, run, tick, start, list, configure, jobs };
