/**
 * Feature flags + runtime settings with defaults, stored overrides and a
 * short in-process cache. Admins change them without a redeploy.
 */
const FeatureFlag = require('../models/FeatureFlag');
const AppSetting = require('../models/AppSetting');

const FLAGS = {
  golden_ticket:   { default: true,  label: 'Golden Ticket (Spurti Points escalation)' },
  leaderboard:     { default: true,  label: 'Reputation leaderboard' },
  ai_assistant:    { default: true,  label: 'Ask AI assistant (chat widget)' },
  auto_answer:     { default: true,  label: 'AI auto-answer pipeline' },
  faq_audit:       { default: true,  label: 'AI FAQ audit pipeline' },
  faq_freshness:   { default: true,  label: 'FAQ freshness reviews' },
  support_tickets: { default: true,  label: 'Support tickets' },
  zoom:            { default: false, label: 'Zoom transcript ingestion' },
  discord_bot:     { default: false, label: 'Discord bot' },
  guest_batches:   { default: true,  label: 'Guest batch picker on the public FAQ' },
};

const SETTINGS = {
  'golden.minSp':          { default: 10,  type: 'number', label: 'Golden Ticket: minimum SP per ticket' },
  'golden.maxSp':          { default: 500, type: 'number', label: 'Golden Ticket: maximum SP per ticket' },
  'golden.cooldownHours':  { default: 48,  type: 'number', label: 'Golden Ticket: hours between submissions' },
  'golden.startingSp':     { default: 20,  type: 'number', label: 'Spurti Points given to new members' },
  'golden.spPerReputation':{ default: 1,   type: 'number', label: 'SP earned per reputation point' },
  'ai.anonymousDailyQuota':{ default: 5,   type: 'number', label: 'Ask AI: questions per day for signed-out visitors' },
  'ai.autoPostThreshold':  { default: 0.85, type: 'number', label: 'Auto-answer: confidence to post automatically' },
  'ai.reviewThreshold':    { default: 0.60, type: 'number', label: 'Auto-answer: confidence to queue for human review' },
  'freshness.votesToVerify':   { default: 3, type: 'number', label: 'Freshness: "still accurate" votes to re-verify' },
  'freshness.votesToEscalate': { default: 3, type: 'number', label: 'Freshness: "needs update" votes to escalate' },
};

const TTL = 30 * 1000;
let cache = { at: 0, flags: {}, settings: {} };

async function refresh(force = false) {
  if (!force && Date.now() - cache.at < TTL) return cache;
  const [flags, settings] = await Promise.all([FeatureFlag.find().lean(), AppSetting.find().lean()]);
  cache = {
    at: Date.now(),
    flags: Object.fromEntries(flags.map((f) => [f.key, f.enabled])),
    settings: Object.fromEntries(settings.map((s) => [s.key, s.value])),
  };
  return cache;
}

async function isEnabled(key) {
  const c = await refresh();
  return key in c.flags ? c.flags[key] : !!FLAGS[key]?.default;
}

async function allFlags() {
  const c = await refresh();
  return Object.fromEntries(Object.keys(FLAGS).map((k) => [k, k in c.flags ? c.flags[k] : FLAGS[k].default]));
}

async function getSetting(key) {
  const c = await refresh();
  return key in c.settings ? c.settings[key] : SETTINGS[key]?.default;
}

async function setFlag(key, enabled, by) {
  if (!FLAGS[key]) throw Object.assign(new Error(`Unknown feature: ${key}`), { status: 400 });
  await FeatureFlag.updateOne({ key }, { enabled, updatedBy: by }, { upsert: true });
  await refresh(true);
}

async function setSetting(key, value, by) {
  const def = SETTINGS[key];
  if (!def) throw Object.assign(new Error(`Unknown setting: ${key}`), { status: 400 });
  if (def.type === 'number' && (typeof value !== 'number' || !Number.isFinite(value) || value < 0)) {
    throw Object.assign(new Error(`${key} must be a non-negative number.`), { status: 400 });
  }
  await AppSetting.updateOne({ key }, { value, updatedBy: by }, { upsert: true });
  await refresh(true);
}

/** Route guard: 404 when the feature is switched off. */
function requireFeature(key) {
  return async (req, res, next) => (await isEnabled(key)
    ? next()
    : res.status(404).json({ error: 'This feature is turned off.', code: 'FEATURE_DISABLED', feature: key }));
}

module.exports = { FLAGS, SETTINGS, isEnabled, allFlags, getSetting, setFlag, setSetting, requireFeature, refresh };
