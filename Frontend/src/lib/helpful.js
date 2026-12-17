import api from './axios';

// FAQs this browser already marked helpful, so a reload can't add a second vote.
const KEY = 'helpfulFaqs';

function readMarked() {
  try {
    return new Set(JSON.parse(localStorage.getItem(KEY) || '[]'));
  } catch {
    return new Set();
  }
}

export function hasMarkedHelpful(faqId) {
  return readMarked().has(String(faqId));
}

/** Records a "this answered my question" vote. Returns the updated FAQ, or null. */
export async function markHelpful(faqId) {
  const marked = readMarked();
  if (marked.has(String(faqId))) return null;
  marked.add(String(faqId));
  localStorage.setItem(KEY, JSON.stringify([...marked]));
  const res = await api.post(`/faqs/${faqId}/helpful`).catch(() => null);
  return res?.data || null;
}
