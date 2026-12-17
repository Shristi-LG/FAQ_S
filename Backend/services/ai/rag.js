/**
 * Retrieval-augmented answering: find the most relevant FAQs / answered
 * community threads, then ask the model to answer only from them and to cite
 * the numbered sources it used.
 */
const { hybridSearch } = require('../search');
const { complete } = require('./client');

const SYSTEM = `You answer questions for a student programme's help desk.
Answer ONLY from the numbered sources provided. If the sources do not contain the answer, set "answerable" to false and say briefly that you could not find it in the FAQ; do not guess dates, amounts, links or policies.
Keep answers short and practical (a few sentences or a short list). Cite sources by number in "citations".
"confidence" is your probability (0-1) that the answer is correct and fully supported by the sources.`;

const ANSWER_SCHEMA = {
  type: 'object',
  properties: {
    answer: { type: 'string' },
    answerable: { type: 'boolean' },
    confidence: { type: 'number' },
    citations: { type: 'array', items: { type: 'integer' } },
    reasoning: { type: 'string' },
  },
  required: ['answer', 'answerable', 'confidence', 'citations', 'reasoning'],
  additionalProperties: false,
};

async function retrieve(question, limit = 6) {
  const { results } = await hybridSearch(question, { limit, sources: ['faq', 'community', 'knowledge'] });
  return results.filter((r) => r.body && r.body.trim()).slice(0, limit);
}

function formatSources(sources) {
  return sources.map((s, i) => `[${i + 1}] (${s.type}) ${s.title}\n${String(s.body).slice(0, 2500)}`).join('\n\n');
}

/** → { answer, answerable, confidence, reasoning, sources:[{n,type,id,title,url}], model } */
async function answer(question, { attachments = [], pipeline = 'ask', ref = null, extraContext = '' } = {}) {
  const sources = await retrieve(question);
  const text = `Sources:\n${sources.length ? formatSources(sources) : '(no matching sources found)'}\n\n${extraContext ? `${extraContext}\n\n` : ''}Question: ${question}${attachments.length ? '\n\n(The user attached files; use them to understand the question.)' : ''}`;
  const out = await complete({ pipeline, system: SYSTEM, text, attachments, schema: ANSWER_SCHEMA, ref });
  const j = out.json;
  const cited = [...new Set((j.citations || []).filter((n) => n >= 1 && n <= sources.length))];
  const confidence = Math.max(0, Math.min(1, Number(j.confidence) || 0));
  return {
    answer: String(j.answer || '').trim(),
    answerable: !!j.answerable && sources.length > 0,
    confidence: j.answerable && sources.length ? confidence : Math.min(confidence, 0.2),
    reasoning: j.reasoning || '',
    sources: cited.map((n) => ({ n, type: sources[n - 1].type, id: sources[n - 1].id, title: sources[n - 1].title, url: sources[n - 1].url })),
    model: out.model,
  };
}

module.exports = { answer, retrieve, ANSWER_SCHEMA };
