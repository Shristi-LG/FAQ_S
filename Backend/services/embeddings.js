/**
 * Local sentence embeddings (all-MiniLM-L6-v2, 384-dim, quantised) via
 * transformers.js — no external API or Python service needed.
 *
 * The model (~23 MB) downloads on first use and is cached on disk.
 * Set EMBEDDINGS_DISABLED=1 to turn semantic features off; every caller
 * treats a null embedding as "keyword-only".
 */
const MODEL = process.env.EMBEDDING_MODEL || 'Xenova/all-MiniLM-L6-v2';
const DIMS = 384;

let extractorPromise = null;
let failed = false;

function enabled() {
  return !failed && !['1', 'true'].includes(String(process.env.EMBEDDINGS_DISABLED || '').toLowerCase());
}

function getExtractor() {
  if (!extractorPromise) {
    extractorPromise = (async () => {
      const { pipeline } = require('@huggingface/transformers');
      return pipeline('feature-extraction', MODEL, { dtype: 'q8' });
    })().catch((err) => {
      failed = true;
      console.warn(`⚠️  Embedding model unavailable (${err.message}); falling back to keyword search.`);
      return null;
    });
  }
  return extractorPromise;
}

/** Embed one text (or an array). Returns number[] / number[][], or null when disabled. */
async function embed(input) {
  if (!enabled()) return null;
  const texts = Array.isArray(input) ? input : [input];
  if (texts.length === 0) return [];
  const extractor = await getExtractor();
  if (!extractor) return null;
  const clipped = texts.map((t) => String(t || '').slice(0, 2000));
  const out = await extractor(clipped, { pooling: 'mean', normalize: true });
  const vectors = out.tolist();
  return Array.isArray(input) ? vectors : vectors[0];
}

/** Cosine similarity; vectors from embed() are already unit-length. */
function cosine(a, b) {
  if (!a || !b || a.length !== b.length || a.length === 0) return 0;
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

/** Text used to embed an FAQ — question carries most of the signal. */
function faqText(faq) {
  return `${faq.question}\n${String(faq.answer || '').slice(0, 600)}`;
}

module.exports = { embed, cosine, enabled, faqText, DIMS, MODEL };
