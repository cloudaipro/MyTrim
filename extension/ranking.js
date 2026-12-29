function tomatoScore(scores) {
  return scores?.audience ?? scores?.tomato ?? null;
}

// Both sources are compared in percentage points. Zero is a valid tomato score.
function bestScore(scores) {
  const imdb = scores?.imdb == null ? -1 : Math.round(scores.imdb * 10);
  return Math.max(imdb, tomatoScore(scores) ?? -1);
}

function rankTitles(items, scoresFor) {
  return items.map((item, index) => ({ item, index, score: bestScore(scoresFor(item)) }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map(entry => entry.item);
}

function belowThreshold(scores, settings) {
  const tomato = tomatoScore(scores);
  return (scores?.imdb != null && scores.imdb < settings.minImdb) ||
    (tomato != null && tomato < settings.minTomato);
}
