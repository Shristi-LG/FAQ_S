/**
 * Provider-neutral completion call used by every AI pipeline.
 *
 *   complete({ pipeline, system, text, attachments, schema, ref })
 *     → { text, json, provider, model, usage }
 *
 * Claude goes through the official Anthropic SDK (default provider). OpenAI,
 * xAI and MiniMax expose OpenAI-compatible chat completions and are called
 * with fetch. Every call is logged to AiApiCall.
 */
const Anthropic = require('@anthropic-ai/sdk');
const AiConfig = require('../../models/AiConfig');
const AiApiCall = require('../../models/AiApiCall');

const DEFAULT_MODELS = {
  anthropic: process.env.ANTHROPIC_MODEL || 'claude-opus-5-5',
  openai: process.env.OPENAI_MODEL || 'gpt-4.1-mini',
  xai: process.env.XAI_MODEL || 'grok-3-mini',
  minimax: process.env.MINIMAX_MODEL || 'MiniMax-M1',
};
const OPENAI_COMPAT = {
  openai: { url: 'https://api.openai.com/v1/chat/completions', key: 'OPENAI_API_KEY' },
  xai: { url: 'https://api.x.ai/v1/chat/completions', key: 'XAI_API_KEY' },
  minimax: { url: 'https://api.minimax.io/v1/text/chatcompletion_v2', key: 'MINIMAX_API_KEY' },
};
const PIPELINES = ['ask', 'auto_answer', 'faq_audit', 'extract'];

class AiError extends Error {
  constructor(message, status = 502) { super(message); this.status = status; }
}

let anthropic = null;
let testProvider = null; // tests inject a fake: async (req) => ({ text, usage })

function configured(provider) {
  if (testProvider) return true;
  if (provider === 'anthropic') return !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
  return !!process.env[OPENAI_COMPAT[provider]?.key];
}

async function getConfig(pipeline) {
  const c = (await AiConfig.findOne({ pipeline }).lean()) || {};
  const provider = c.provider || process.env.AI_PROVIDER || 'anthropic';
  return {
    pipeline,
    provider,
    model: c.model || DEFAULT_MODELS[provider],
    effort: c.effort || 'medium',
    maxTokens: c.maxTokens || 4000,
    systemPromptExtra: c.systemPromptExtra || '',
    configured: configured(provider),
  };
}

// attachments: [{ mimetype, buffer, name }]
function anthropicContent(text, attachments = []) {
  const blocks = [];
  for (const a of attachments) {
    const data = a.buffer.toString('base64');
    if (a.mimetype.startsWith('image/')) blocks.push({ type: 'image', source: { type: 'base64', media_type: a.mimetype, data } });
    else if (a.mimetype === 'application/pdf') blocks.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data } });
    else blocks.push({ type: 'text', text: `Attached file "${a.name}":\n${a.buffer.toString('utf8')}` });
  }
  blocks.push({ type: 'text', text });
  return blocks;
}

async function callAnthropic(cfg, { system, text, attachments, schema }) {
  if (!anthropic) anthropic = new Anthropic();
  const params = {
    model: cfg.model,
    max_tokens: cfg.maxTokens,
    system,
    messages: [{ role: 'user', content: anthropicContent(text, attachments) }],
    output_config: { effort: cfg.effort, ...(schema ? { format: { type: 'json_schema', schema } } : {}) },
  };
  // Server-side refusal fallback on the models that support it.
  const fallbackModels = ['claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-5', 'claude-fable-5-2', 'claude-fable-5-1'];
  const res = fallbackModels.includes(cfg.model)
    ? await anthropic.beta.messages.create({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' })
    : await anthropic.messages.create(params);
  if (res.stop_reason === 'refusal') {
    throw Object.assign(new AiError('The model declined to answer this request.', 422), { refused: true });
  }
  const out = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  return { text: out, usage: { input: res.usage?.input_tokens || 0, output: res.usage?.output_tokens || 0 }, truncated: res.stop_reason === 'max_tokens' };
}

async function callOpenAiCompat(cfg, { system, text, attachments, schema }) {
  const p = OPENAI_COMPAT[cfg.provider];
  const content = [{ type: 'text', text }];
  for (const a of attachments || []) {
    if (a.mimetype.startsWith('image/')) content.push({ type: 'image_url', image_url: { url: `data:${a.mimetype};base64,${a.buffer.toString('base64')}` } });
    else if (a.mimetype !== 'application/pdf') content.unshift({ type: 'text', text: `Attached file "${a.name}":\n${a.buffer.toString('utf8')}` });
  }
  const body = {
    model: cfg.model,
    max_tokens: cfg.maxTokens,
    messages: [{ role: 'system', content: system }, { role: 'user', content }],
    ...(schema ? { response_format: { type: 'json_schema', json_schema: { name: 'result', schema, strict: true } } } : {}),
  };
  const r = await fetch(p.url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env[p.key]}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(120000),
  });
  if (!r.ok) throw new AiError(`${cfg.provider} returned ${r.status}: ${(await r.text()).slice(0, 300)}`);
  const data = await r.json();
  return {
    text: data.choices?.[0]?.message?.content || '',
    usage: { input: data.usage?.prompt_tokens || 0, output: data.usage?.completion_tokens || 0 },
    truncated: data.choices?.[0]?.finish_reason === 'length',
  };
}

function parseJson(text) {
  try { return JSON.parse(text); } catch { /* fall through */ }
  const m = text.match(/\{[\s\S]*\}/);
  if (m) { try { return JSON.parse(m[0]); } catch { /* ignore */ } }
  throw new AiError('The model returned malformed JSON.');
}

async function complete({ pipeline, system, text, attachments = [], schema = null, ref = null }) {
  const cfg = await getConfig(pipeline);
  if (!cfg.configured) throw new AiError(`AI provider "${cfg.provider}" is not configured.`, 503);
  const fullSystem = cfg.systemPromptExtra ? `${system}\n\n${cfg.systemPromptExtra}` : system;
  const started = Date.now();
  const log = { pipeline, provider: cfg.provider, model: cfg.model, ref: ref ? String(ref) : null };
  try {
    const req = { system: fullSystem, text, attachments, schema };
    const out = testProvider ? await testProvider({ ...req, cfg })
      : cfg.provider === 'anthropic' ? await callAnthropic(cfg, req) : await callOpenAiCompat(cfg, req);
    if (out.truncated) throw new AiError('The model ran out of output tokens; raise max tokens for this pipeline.');
    const json = schema ? parseJson(out.text) : null;
    await AiApiCall.create({ ...log, status: 'ok', inputTokens: out.usage?.input || 0, outputTokens: out.usage?.output || 0, latencyMs: Date.now() - started });
    return { text: out.text, json, provider: cfg.provider, model: cfg.model, usage: out.usage };
  } catch (err) {
    await AiApiCall.create({ ...log, status: err.refused ? 'refused' : 'error', latencyMs: Date.now() - started, error: String(err.message).slice(0, 1000) }).catch(() => {});
    if (err instanceof AiError) throw err;
    if (err instanceof Anthropic.APIError) throw new AiError(`Anthropic API error ${err.status ?? ''}: ${err.message}`.trim(), err.status === 429 ? 429 : 502);
    throw new AiError(err.message || 'AI request failed.');
  }
}

module.exports = {
  complete, getConfig, configured, PIPELINES, DEFAULT_MODELS, AiError,
  _setTestProvider: (fn) => { testProvider = fn; },
};
