const express = require('express');
const router = express.Router();
const Query = require('../models/Query');
const authStudent = require('../middleware/authStudent');
const { isSimilar } = require('../services/similarity');
const { embed } = require('../services/embeddings');
const { hybridSearch } = require('../services/search');

/**
 * POST /api/similarity/scan
 * Body: { title: string }
 * Auth: student token required
 *
 * Returns:
 *   - faqMatches: [] (placeholder — real FAQ search added during P1 integration)
 *   - communityMatches: similar pending/answered queries from the cache window
 *   - selfDuplicate: the user's own existing query if similar (hard block)
 */
router.post('/scan', authStudent, async (req, res) => {
  try {
    const { title } = req.body;
    if (!title || title.trim().length < 5) {
      return res.json({ faqMatches: [], communityMatches: [], selfDuplicate: null });
    }

    const trimmedTitle = title.trim();

    // Fetch recent non-deleted, non-rejected queries for comparison
    // Limit to last 500 for performance (free tier)
    const recentQueries = await Query.find({
      status: { $nin: ['deleted', 'rejected'] },
    })
      .sort({ createdAt: -1 })
      .limit(500)
      .select('+embedding')
      .populate('category', 'name')
      .lean();

    const titleVec = await embed(trimmedTitle).catch(() => null);

    const communityMatches = [];
    let selfDuplicate = null;

    for (const q of recentQueries) {
      const result = isSimilar(trimmedTitle, q.title, titleVec, q.embedding);

      if (!result.similar) continue;

      const isOwn = q.submittedBy.toString() === req.user._id.toString();

      if (isOwn) {
        // Hard block — show the user their own existing query
        selfDuplicate = {
          _id: q._id,
          title: q.title,
          status: q.status,
          answer: q.answer,
          category: q.category,
          tags: q.tags,
          voteCount: q.voteCount,
          createdAt: q.createdAt,
          similarity: result,
        };
        // Once we find a self-duplicate we can break early
        break;
      }

      // Community match — inform but don't block
      if (communityMatches.length < 5) {
        communityMatches.push({
          _id: q._id,
          title: q.title,
          status: q.status,
          answer: q.answer,
          category: q.category,
          tags: q.tags,
          voteCount: q.voteCount,
          similarity: result,
        });
      }
    }

    // Official FAQ matches (strong semantic or keyword hits only)
    const { results: faqHits } = await hybridSearch(trimmedTitle, { limit: 3, sources: ['faq'], vector: titleVec });
    const faqMatches = faqHits
      .filter((r) => (titleVec ? r.semanticScore >= 0.6 : r.keywordScore >= 1.5))
      .map((r) => ({ _id: r.id, question: r.title, answer: r.body, category: r.category, displayNumber: r.displayNumber, score: r.semanticScore || r.keywordScore }));

    res.json({
      faqMatches,
      communityMatches,
      selfDuplicate,
    });
  } catch (err) {
    console.error('Similarity scan error:', err);
    res.status(500).json({ error: 'Similarity scan failed.' });
  }
});

module.exports = router;
