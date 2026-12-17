/**
 * Hybrid search: MongoDB $text (keyword) + embedding cosine (semantic),
 * merged with Reciprocal Rank Fusion.
 *
 * Results come from pluggable "sources" (FAQs, answered community queries,
 * and later knowledge chunks). A source implements:
 *   keyword(q, limit, opts)      → [{ key, doc, keywordScore }]
 *   semantic(vector, limit, opts)→ [{ key, doc, semanticScore }]
 *   format(doc)                  → public result fields
 */
const FAQ = require('../models/FAQ');
const Query = require('../models/Query');
const { embed, cosine } = require('./embeddings');
const { expandQuery } = require('../lib/synonyms');

const RRF_K = 60;
const VECTOR_CACHE_TTL_MS = 5 * 60 * 1000;

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** $text search with a regex fallback (no text index yet, or tiny/odd input). */
async function textSearch(Model, q, filter, project, limit, regexFields) {
  try {
    const docs = await Model.find({ ...filter, $text: { $search: q } }, { ...project, _score: { $meta: 'textScore' } })
      .sort({ _score: { $meta: 'textScore' } })
      .limit(limit)
      .lean();
    if (docs.length) return docs.map((d) => ({ doc: d, keywordScore: d._score }));
  } catch (err) {
    if (err.code !== 27) throw err; // 27 = IndexNotFound
  }
  const words = q.split(/\s+/).filter((w) => w.length > 2).slice(0, 6).map(escapeRegex);
  if (!words.length) return [];
  const rx = new RegExp(words.join('|'), 'i');
  const docs = await Model.find({ ...filter, $or: regexFields.map((f) => ({ [f]: rx })) }, project).limit(limit).lean();
  return docs.map((d) => {
    const hay = regexFields.map((f) => d[f] || '').join(' ').toLowerCase();
    const hits = words.filter((w) => hay.includes(w.toLowerCase().replace(/\\/g, ''))).length;
    return { doc: d, keywordScore: hits / words.length };
  }).sort((a, b) => b.keywordScore - a.keywordScore);
}

// ── In-memory vector cache (used when Atlas Vector Search is not configured) ──
const vectorCache = new Map(); // name → { at, rows: [{ doc, embedding }] }

function invalidateVectors(name) {
  if (name) vectorCache.delete(name); else vectorCache.clear();
}

async function cachedVectors(name, loader) {
  const hit = vectorCache.get(name);
  if (hit && Date.now() - hit.at < VECTOR_CACHE_TTL_MS) return hit.rows;
  const rows = (await loader()).filter((r) => r.embedding?.length);
  vectorCache.set(name, { at: Date.now(), rows });
  return rows;
}

async function vectorSearch(name, Model, vector, filter, project, limit, loader) {
  const atlasIndex = process.env.ATLAS_VECTOR_INDEX;
  if (atlasIndex) {
    try {
      const docs = await Model.aggregate([
        { $vectorSearch: { index: atlasIndex, path: 'embedding', queryVector: vector, numCandidates: limit * 10, limit, filter } },
        { $project: { ...Object.fromEntries(Object.keys(project).map((k) => [k, 1])), _semantic: { $meta: 'vectorSearchScore' } } },
      ]);
      return docs.map((d) => ({ doc: d, semanticScore: d._semantic }));
    } catch (err) {
      console.warn(`Atlas vector search failed for ${name} (${err.message}); using in-memory.`);
    }
  }
  const rows = await cachedVectors(name, loader);
  return rows
    .map((r) => ({ doc: r.doc, semanticScore: cosine(vector, r.embedding) }))
    .sort((a, b) => b.semanticScore - a.semanticScore)
    .slice(0, limit);
}

// ── Sources ──────────────────────────────────────────────────────────────────
const FAQ_PROJECT = { question: 1, answer: 1, category: 1, displayNumber: 1, sectionId: 1, helpfulCount: 1, tags: 1, batch: 1, freshnessTier: 1, reviewStatus: 1, lastVerifiedAt: 1 };
const QUERY_PROJECT = { title: 1, answer: 1, tags: 1, status: 1, voteCount: 1, isTrustedAnswer: 1, answeredByModel: 1, answerSource: 1 };
const QUERY_FILTER = { status: 'answered', answer: { $ne: null } };

const sources = {
  faq: {
    async keyword(q, limit, opts) {
      return textSearch(FAQ, q, opts.faqFilter || {}, FAQ_PROJECT, limit, ['question', 'answer', 'category']);
    },
    async semantic(vector, limit, opts) {
      const hits = await vectorSearch('faq', FAQ, vector, opts.faqFilter || {}, FAQ_PROJECT, limit * 2, async () => {
        const docs = await FAQ.find({}, { ...FAQ_PROJECT, embedding: 1 }).lean();
        return docs.map(({ embedding, ...doc }) => ({ doc, embedding }));
      });
      const f = opts.faqFilter || {};
      const match = (val, v) => (v && Array.isArray(v.$in) ? v.$in.some((x) => (x == null ? val == null : String(val) === String(x))) : v == null || String(val) === String(v));
      return hits.filter((h) => Object.entries(f).every(([k, v]) => match(h.doc[k], v))).slice(0, limit);
    },
    format: (d) => ({
      type: 'faq',
      id: String(d._id),
      title: d.question,
      body: d.answer,
      category: d.category,
      displayNumber: d.displayNumber,
      helpfulCount: d.helpfulCount,
      freshnessTier: d.freshnessTier,
      reviewStatus: d.reviewStatus,
      lastVerifiedAt: d.lastVerifiedAt,
      url: `/faq/${d._id}`,
    }),
  },
  community: {
    async keyword(q, limit) {
      return textSearch(Query, q, QUERY_FILTER, QUERY_PROJECT, limit, ['title', 'answer']);
    },
    async semantic(vector, limit) {
      return vectorSearch('community', Query, vector, QUERY_FILTER, QUERY_PROJECT, limit, async () => {
        const docs = await Query.find(QUERY_FILTER, { ...QUERY_PROJECT, embedding: 1 }).lean();
        return docs.map(({ embedding, ...doc }) => ({ doc, embedding }));
      });
    },
    format: (d) => ({
      type: 'community',
      id: String(d._id),
      title: d.title,
      body: d.answer,
      tags: d.tags,
      voteCount: d.voteCount,
      answeredBy: d.answerSource === 'ai' ? 'ai' : d.isTrustedAnswer ? 'community' : 'admin',
      url: `/forum/q/${d._id}`,
    }),
  },
};

/** Register an extra source (e.g. knowledge chunks). */
function registerSource(name, impl) {
  sources[name] = impl;
}

/**
 * hybridSearch(q, { limit, sources: ['faq','community'], faqFilter, vector })
 * → { results: [...], semantic: boolean }
 * Each result carries score (RRF), keywordScore, semanticScore (0–1 cosine)
 * and confidence (semantic when available, else a scaled keyword score).
 */
async function hybridSearch(q, opts = {}) {
  const query = String(q || '').trim().slice(0, 500);
  const limit = Math.min(Math.max(parseInt(opts.limit) || 10, 1), 50);
  const names = (opts.sources || ['faq', 'community']).filter((n) => sources[n]);
  if (query.length < 2) return { results: [], semantic: false };
  // Everyday words ("salary") also search the FAQ's own term ("stipend").
  const expanded = expandQuery(query);

  const vector = opts.vector !== undefined ? opts.vector : await embed(expanded).catch(() => null);
  const fused = new Map();

  const add = (name, list, field) => {
    list.forEach((hit, rank) => {
      const key = `${name}:${hit.doc._id}`;
      const cur = fused.get(key) || { name, doc: hit.doc, score: 0, keywordScore: 0, semanticScore: 0 };
      cur.score += 1 / (RRF_K + rank + 1);
      cur[field] = Math.max(cur[field], hit[field] || 0);
      fused.set(key, cur);
    });
  };

  await Promise.all(names.map(async (name) => {
    const src = sources[name];
    const [kw, sem] = await Promise.all([
      src.keyword(expanded, limit * 2, opts),
      vector ? src.semantic(vector, limit * 2, opts) : [],
    ]);
    add(name, kw, 'keywordScore');
    // Drop semantic noise: only near-ish neighbours join the fusion.
    add(name, sem.filter((h) => h.semanticScore >= (opts.minSemantic ?? 0.3)), 'semanticScore');
  }));

  const results = [...fused.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((r) => ({
      ...sources[r.name].format(r.doc),
      score: Number(r.score.toFixed(5)),
      keywordScore: Number((r.keywordScore || 0).toFixed(4)),
      semanticScore: Number((r.semanticScore || 0).toFixed(4)),
      confidence: Number((vector ? r.semanticScore : Math.min(1, (r.keywordScore || 0) / 2)).toFixed(4)),
    }));

  return { results, semantic: !!vector };
}

/** Typeahead suggestions — FAQ titles only, cheap. */
async function suggest(q, limit = 6) {
  const query = String(q || '').trim();
  if (query.length < 2) return [];
  const rx = new RegExp(escapeRegex(query), 'i');
  const direct = await FAQ.find({ question: rx }, { question: 1, displayNumber: 1, category: 1 }).limit(limit).lean();
  if (direct.length >= limit || query.length < 4) {
    return direct.map((d) => ({ id: String(d._id), title: d.question, category: d.category, url: `/faq/${d._id}` }));
  }
  const { results } = await hybridSearch(query, { limit, sources: ['faq'] });
  const seen = new Set(direct.map((d) => String(d._id)));
  return [
    ...direct.map((d) => ({ id: String(d._id), title: d.question, category: d.category, url: `/faq/${d._id}` })),
    ...results.filter((r) => !seen.has(r.id)).map((r) => ({ id: r.id, title: r.title, category: r.category, url: r.url })),
  ].slice(0, limit);
}

/** Related FAQs: nearest neighbours of an FAQ's embedding, else its question text. */
async function relatedFaqs(faqId, limit = 5) {
  const faq = await FAQ.findById(faqId).select('+embedding').lean();
  if (!faq) return null;
  let results;
  if (faq.embedding?.length) {
    ({ results } = await hybridSearch(faq.question, { limit: limit + 1, sources: ['faq'], vector: faq.embedding }));
  } else {
    ({ results } = await hybridSearch(faq.question, { limit: limit + 1, sources: ['faq'], vector: null }));
  }
  return results.filter((r) => r.id !== String(faq._id)).slice(0, limit);
}

/** Compute + store an FAQ's embedding. Fire-and-forget safe. */
async function indexFaq(faqOrId) {
  const { faqText } = require('./embeddings');
  const faq = typeof faqOrId === 'object' && faqOrId.question ? faqOrId : await FAQ.findById(faqOrId).lean();
  if (!faq) return;
  const vector = await embed(faqText(faq)).catch(() => null);
  if (vector) await FAQ.updateOne({ _id: faq._id }, { embedding: vector });
  invalidateVectors('faq');
}

async function indexQuery(queryOrId) {
  const q = typeof queryOrId === 'object' && queryOrId.title ? queryOrId : await Query.findById(queryOrId).lean();
  if (!q) return null;
  const vector = await embed(`${q.title}\n${String(q.answer || '').slice(0, 400)}`).catch(() => null);
  if (vector) await Query.updateOne({ _id: q._id }, { embedding: vector });
  invalidateVectors('community');
  return vector;
}

/** Embed every FAQ that has no embedding yet (startup / script). */
async function backfillFaqEmbeddings(log = () => {}) {
  const missing = await FAQ.find({ $or: [{ embedding: { $exists: false } }, { embedding: { $size: 0 } }] }).lean();
  let done = 0;
  for (const faq of missing) {
    const vector = await embed(require('./embeddings').faqText(faq)).catch(() => null);
    if (!vector) break; // embeddings disabled/unavailable
    await FAQ.updateOne({ _id: faq._id }, { embedding: vector });
    done += 1;
  }
  if (done) invalidateVectors('faq');
  log(`Embedded ${done}/${missing.length} FAQs`);
  return done;
}

module.exports = {
  hybridSearch, suggest, relatedFaqs, indexFaq, indexQuery, backfillFaqEmbeddings,
  registerSource, invalidateVectors, escapeRegex, textSearch, vectorSearch,
};
