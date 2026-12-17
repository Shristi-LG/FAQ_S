/**
 * Everyday words → the terms the FAQs actually use.
 * The small embedding model links some of these only weakly (e.g. "salary"
 * vs "stipend"), so search appends the FAQ term to the query before running
 * keyword and semantic matching. Keep entries few and unambiguous.
 */
const SYNONYMS = {
  stipend: ['salary', 'pay', 'paid', 'payment', 'payments', 'money', 'compensation', 'remuneration', 'unpaid'],
  laptop: ['computer', 'pc', 'desktop', 'macbook'],
  'mobile tablet': ['phone', 'smartphone', 'ipad', 'android', 'iphone'],
  'offer letter': ['appointment letter', 'joining letter', 'acceptance letter'],
  noc: ['no objection certificate', 'permission letter'],
  'ai tool': ['chatgpt', 'gpt', 'llm', 'gemini', 'copilot'],
  mentor: ['guide', 'supervisor'],
  'drop out': ['quit', 'withdraw', 'discontinue'],
  zoom: ['meeting link', 'video call'],
  whatsapp: ['group chat', 'telegram'],
};

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const RULES = Object.entries(SYNONYMS).map(([term, words]) => ({
  term,
  rx: new RegExp(`\\b(?:${words.map(escape).join('|')})\\b`, 'i'),
  has: new RegExp(`\\b${escape(term)}\\b`, 'i'),
}));

/** "when do I get my salary" → "when do I get my salary stipend" */
function expandQuery(q) {
  const query = String(q || '');
  const extra = RULES.filter((r) => r.rx.test(query) && !r.has.test(query)).map((r) => r.term);
  return extra.length ? `${query} ${extra.join(' ')}` : query;
}

module.exports = { expandQuery, SYNONYMS };
