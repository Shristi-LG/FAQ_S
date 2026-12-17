const FAQ = require('../models/FAQ');
const Report = require('../models/Report');
const { indexFaq, invalidateVectors } = require('./search');

/**
 * Create an FAQ, filling ordering fields automatically:
 * the category keeps its existing module number (or gets the next free one)
 * and the question goes to the end of that module.
 */
async function createFaq(data) {
  const category = String(data.category || 'GENERAL').trim().toUpperCase();
  let moduleNumber = data.moduleNumber;
  if (!moduleNumber) {
    const sameCat = await FAQ.findOne({ category }).sort({ moduleNumber: 1 }).lean();
    if (sameCat) moduleNumber = sameCat.moduleNumber;
    else moduleNumber = ((await FAQ.findOne().sort({ moduleNumber: -1 }).lean())?.moduleNumber || 0) + 1;
  }
  const last = await FAQ.findOne({ moduleNumber }).sort({ questionNumber: -1 }).lean();
  const questionNumber = data.questionNumber || (last?.questionNumber || 0) + 1;

  const faq = await FAQ.create({
    question: String(data.question).trim(),
    answer: String(data.answer).trim(),
    category,
    moduleNumber,
    questionNumber,
    sectionId: `q-${moduleNumber}-${questionNumber}`,
    displayNumber: `${moduleNumber}.${questionNumber}`,
    tags: (data.tags || []).map((t) => String(t).toLowerCase().trim()).filter(Boolean).slice(0, 10),
    resolvedViaEscalation: !!data.resolvedViaEscalation,
    ...(data.batch ? { batch: data.batch } : {}),
    ...(data.freshnessTier ? { freshnessTier: data.freshnessTier } : {}),
    lastVerifiedAt: new Date(),
  });
  indexFaq(faq).catch(() => {});
  return faq;
}

async function updateFaq(id, patch) {
  const allowed = ['question', 'answer', 'category', 'tags', 'popularBadge', 'phase', 'peerFootnote', 'freshnessTier', 'batch'];
  const update = {};
  for (const k of allowed) if (patch[k] !== undefined) update[k] = patch[k];
  if (update.category) update.category = String(update.category).trim().toUpperCase();
  if (update.question || update.answer) {
    update.lastVerifiedAt = new Date();
    Object.assign(update, { reviewStatus: 'ok', flagType: null, flagReason: null, flaggedAt: null });
  }
  const faq = await FAQ.findByIdAndUpdate(id, update, { returnDocument: 'after', runValidators: true });
  if (faq && (update.question || update.answer)) {
    indexFaq(faq).catch(() => {});
    await closeContentReports(faq._id, 'faq_updated');
  }
  return faq;
}

/**
 * Once an FAQ has been fixed or re-verified, its open "outdated" / "incorrect"
 * reports are dealt with: close them, so they leave the reports queue and the
 * next report starts a fresh count toward the 3-report review trigger.
 * Other reasons (spam, offensive…) stay open for moderators.
 */
async function closeContentReports(faqId, resolution) {
  await Report.updateMany(
    { targetType: 'faq', target: faqId, status: 'open', reason: { $in: ['outdated', 'incorrect'] } },
    { status: 'resolved', resolution }
  );
}

async function deleteFaq(id) {
  const faq = await FAQ.findByIdAndDelete(id);
  invalidateVectors('faq');
  return faq;
}

module.exports = { createFaq, updateFaq, deleteFaq, closeContentReports };
