/**
 * Knowledge base: documents, web pages and meeting transcripts are turned
 * into text, chunked, embedded and searched alongside FAQs ("knowledge"
 * source). The extract pipeline pulls candidate Q&A pairs out of them for
 * an admin to approve or promote to the FAQ.
 */
const dns = require('dns').promises;
const net = require('net');
const KnowledgeSource = require('../models/KnowledgeSource');
const KnowledgeChunk = require('../models/KnowledgeChunk');
const KnowledgeInsight = require('../models/KnowledgeInsight');
const search = require('./search');
const { embed } = require('./embeddings');

const CHUNK_CHARS = 1200;
const CHUNK_OVERLAP = 150;
const MAX_TEXT = 2_000_000;
const httpError = (status, message) => Object.assign(new Error(message), { status });

// ── Text extraction ──────────────────────────────────────────────────────────
function fromVtt(raw) {
  // WebVTT / SRT: drop headers, cue numbers and timestamps; keep speaker text.
  return raw.replace(/\r/g, '').split('\n')
    .filter((l) => l.trim() && !/^WEBVTT/.test(l) && !/^\d+$/.test(l.trim()) && !/-->/.test(l) && !/^NOTE\b/.test(l))
    .map((l) => l.replace(/<[^>]+>/g, '').trim())
    .reduce((acc, l) => (acc.length && acc[acc.length - 1] === l ? acc : [...acc, l]), [])
    .join('\n');
}

function fromHtml(html) {
  const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '').trim();
  const body = html
    .replace(/<(script|style|noscript|svg|nav|footer|header)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|div|li|h[1-6]|tr|section|article)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n\n').trim();
  return { title: title.replace(/\s+/g, ' ').slice(0, 300), text: body };
}

function textFromFile(file) {
  const raw = file.buffer.toString('utf8');
  const name = file.originalname.toLowerCase();
  if (name.endsWith('.vtt') || name.endsWith('.srt')) return { kind: 'transcript', text: fromVtt(raw) };
  if (name.endsWith('.html') || name.endsWith('.htm')) return { kind: 'document', text: fromHtml(raw).text };
  return { kind: name.endsWith('.txt') && /transcript/i.test(name) ? 'transcript' : 'document', text: raw };
}

// Only public http(s) hosts — no internal network access via "add web page".
function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v = ip.toLowerCase();
  return v === '::1' || v === '::' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80') || v.startsWith('::ffff:') && isPrivateIp(v.slice(7));
}

async function assertPublicUrl(raw) {
  let u;
  try { u = new URL(raw); } catch { throw httpError(400, 'Enter a valid URL.'); }
  if (!['http:', 'https:'].includes(u.protocol)) throw httpError(400, 'Only http(s) URLs are allowed.');
  const addrs = await dns.lookup(u.hostname, { all: true }).catch(() => []);
  if (!addrs.length) throw httpError(400, 'Could not resolve that host.');
  if (addrs.some((a) => isPrivateIp(a.address))) throw httpError(400, 'That address is not allowed.');
  return u;
}

async function fetchPage(url, hops = 0) {
  const u = await assertPublicUrl(url);
  const r = await fetch(u, { redirect: 'manual', signal: AbortSignal.timeout(15000), headers: { 'user-agent': 'FAQ-knowledge-bot/1.0', accept: 'text/html,text/plain' } });
  if (r.status >= 300 && r.status < 400 && r.headers.get('location')) {
    if (hops >= 3) throw httpError(400, 'Too many redirects.');
    return fetchPage(new URL(r.headers.get('location'), u).toString(), hops + 1);
  }
  if (!r.ok) throw httpError(400, `The page returned HTTP ${r.status}.`);
  const type = r.headers.get('content-type') || '';
  if (!/text\/(html|plain)/.test(type)) throw httpError(400, 'Only HTML or plain-text pages can be added.');
  const body = (await r.text()).slice(0, MAX_TEXT);
  return type.includes('html') ? fromHtml(body) : { title: u.hostname + u.pathname, text: body };
}

// ── Chunk + index ────────────────────────────────────────────────────────────
function chunk(text) {
  const clean = text.replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').trim();
  const out = [];
  let i = 0;
  while (i < clean.length) {
    let end = Math.min(clean.length, i + CHUNK_CHARS);
    if (end < clean.length) {
      const brk = Math.max(clean.lastIndexOf('\n\n', end), clean.lastIndexOf('. ', end));
      if (brk > i + CHUNK_CHARS / 2) end = brk + 1;
    }
    const piece = clean.slice(i, end).trim();
    if (piece) out.push(piece);
    if (end >= clean.length) break;
    i = Math.max(end - CHUNK_OVERLAP, i + 1);
  }
  return out;
}

async function processSource(sourceId) {
  const src = await KnowledgeSource.findById(sourceId).select('+text');
  if (!src) return null;
  src.status = 'processing'; await src.save();
  try {
    const pieces = chunk(src.text);
    if (!pieces.length) throw new Error('No text found in this source.');
    await KnowledgeChunk.deleteMany({ source: src._id });
    const vectors = await embed(pieces);
    await KnowledgeChunk.insertMany(pieces.map((text, index) => ({
      source: src._id, index, title: src.title, text, approved: src.approved, embedding: vectors?.[index] || [],
    })));
    src.status = 'ready'; src.error = null; src.chunkCount = pieces.length;
  } catch (err) {
    src.status = 'failed'; src.error = err.message;
  }
  await src.save();
  search.invalidateVectors('knowledge');
  return src;
}

async function addSource({ kind, title, text, url = null, filename = null, origin = 'upload', addedBy, user = null, approved = false, meta = null }) {
  const clean = String(text || '').slice(0, MAX_TEXT);
  if (clean.trim().length < 20) throw httpError(400, 'The file has too little text to be useful.');
  const src = await KnowledgeSource.create({ kind, title: title.slice(0, 300), text: clean, charCount: clean.length, url, filename, origin, addedBy, user, approved, meta });
  if (process.env.NODE_ENV === 'test') await processSource(src._id);
  else setImmediate(() => processSource(src._id).catch((e) => console.error('Knowledge processing failed:', e.message)));
  return src;
}

async function setApproved(sourceId, approved) {
  const src = await KnowledgeSource.findByIdAndUpdate(sourceId, { approved }, { returnDocument: 'after' });
  if (!src) throw httpError(404, 'Source not found.');
  await KnowledgeChunk.updateMany({ source: src._id }, { approved });
  search.invalidateVectors('knowledge');
  return src;
}

async function removeSource(sourceId) {
  await KnowledgeChunk.deleteMany({ source: sourceId });
  await KnowledgeInsight.deleteMany({ source: sourceId, status: 'pending' });
  await KnowledgeSource.deleteOne({ _id: sourceId });
  search.invalidateVectors('knowledge');
}

// ── Search source ────────────────────────────────────────────────────────────
const KPROJECT = { source: 1, index: 1, title: 1, text: 1 };
search.registerSource('knowledge', {
  async keyword(q, limit) {
    return search.textSearch(KnowledgeChunk, q, { approved: true }, KPROJECT, limit, ['text', 'title']);
  },
  async semantic(vector, limit) {
    return search.vectorSearch('knowledge', KnowledgeChunk, vector, { approved: true }, KPROJECT, limit, async () => {
      const docs = await KnowledgeChunk.find({ approved: true }, { ...KPROJECT, embedding: 1 }).lean();
      return docs.map(({ embedding, ...doc }) => ({ doc, embedding }));
    });
  },
  format: (d) => ({ type: 'knowledge', id: String(d._id), title: d.title, body: d.text, url: `/knowledge/${d.source}#${d.index}` }),
});

// ── Q&A extraction ───────────────────────────────────────────────────────────
const EXTRACT_SYSTEM = `You turn programme documents and meeting transcripts into FAQ entries for students.
Extract only questions students are likely to ask that the text answers clearly and specifically (dates, rules, procedures, amounts, links).
Write each answer self-contained, in plain language, using only facts stated in the text. Skip small talk, opinions and anything uncertain.
"confidence" (0-1) is how clearly the text supports the answer. Return an empty list if nothing qualifies.`;
const EXTRACT_SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: { question: { type: 'string' }, answer: { type: 'string' }, confidence: { type: 'number' }, category: { type: 'string' } },
        required: ['question', 'answer', 'confidence', 'category'],
        additionalProperties: false,
      },
    },
  },
  required: ['items'],
  additionalProperties: false,
};
const EXTRACT_WINDOW = 24000;

async function extractInsights(sourceId) {
  const { complete } = require('./ai/client');
  const src = await KnowledgeSource.findById(sourceId).select('+text');
  if (!src) throw httpError(404, 'Source not found.');
  let created = 0;
  for (let i = 0; i < src.text.length; i += EXTRACT_WINDOW) {
    const part = src.text.slice(i, i + EXTRACT_WINDOW);
    const out = await complete({
      pipeline: 'extract', system: EXTRACT_SYSTEM, schema: EXTRACT_SCHEMA, ref: src._id,
      text: `Source: ${src.title} (${src.kind})\n\n<text>\n${part}\n</text>`,
    });
    for (const it of out.json.items || []) {
      if (!it.question?.trim() || !it.answer?.trim()) continue;
      const dup = await KnowledgeInsight.findOne({ source: src._id, question: it.question.trim() }).lean();
      if (dup) continue;
      await KnowledgeInsight.create({
        source: src._id, question: it.question.trim().slice(0, 500), answer: it.answer.trim().slice(0, 5000),
        confidence: Math.max(0, Math.min(1, Number(it.confidence) || 0)), category: it.category || null,
      });
      created += 1;
    }
  }
  src.extractedAt = new Date(); await src.save();
  return { created };
}

async function promoteInsight(insightId, by, { question, answer, category }) {
  const insight = await KnowledgeInsight.findById(insightId);
  if (!insight) throw httpError(404, 'Insight not found.');
  if (insight.status === 'promoted') throw httpError(400, 'Already promoted.');
  const { createFaq } = require('./faqService');
  const faq = await createFaq({ question: question || insight.question, answer: answer || insight.answer, category: category || insight.category || 'GENERAL' });
  Object.assign(insight, { status: 'promoted', faq: faq._id, reviewedBy: by });
  await insight.save();
  return { insight, faq };
}

module.exports = {
  fromVtt, fromHtml, textFromFile, chunk, assertPublicUrl, isPrivateIp, fetchPage,
  addSource, processSource, setApproved, removeSource, extractInsights, promoteInsight,
};
