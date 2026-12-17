function tierOf(user) {
  const score = user?.confidenceScore || 0;
  if (user?.expertPromoted || score >= 10) return 'expert';
  if (score >= 3) return 'trusted';
  return 'new';
}

module.exports = { tierOf };
