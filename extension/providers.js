const RT = 'https://www.rottentomatoes.com';
const retryAfter = new Map();

async function request(url, timeout = 5000, headers = {}) {
  const { origin } = new URL(url);
  if (retryAfter.get(origin) > Date.now()) throw new Error('Rate limited');
  const response = await fetch(url, {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(timeout),
    headers,
  });
  if (response.status === 429) {
    const delay = response.headers.get('Retry-After');
    const until = /^\d+$/.test(delay)
      ? Date.now() + Number(delay) * 1000
      : Date.parse(delay) || Date.now() + 60_000;
    retryAfter.set(origin, until);
  }
  if (!response.ok) {
    const error = new Error(`${origin} returned ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return response;
}

// Group lookups from the same carousel, including repeated IDs, into one request.
function batch(fetchMany) {
  let pending = new Map();
  let timer;

  async function flush() {
    clearTimeout(timer);
    const group = pending;
    pending = new Map();
    try {
      const results = await fetchMany([...group.keys()]);
      for (const [id, task] of group) task.resolve(results.get(id));
    } catch (error) {
      for (const task of group.values()) task.reject(error);
    }
  }

  return id => {
    if (!pending.size) timer = setTimeout(flush, 60);
    if (!pending.has(id)) pending.set(id, Promise.withResolvers());
    const { promise } = pending.get(id);
    if (pending.size === 80) flush();
    return promise;
  };
}

async function wikidata(ids, property) {
  const query = `SELECT ?id ?imdb ?rt ?title (MIN(YEAR(?date)) AS ?year) WHERE {
    VALUES ?id { ${ids.map(id => `"${id}"`).join(' ')} }
    ?item wdt:${property} ?id; wdt:P345 ?imdb.
    OPTIONAL { ?item wdt:P1258 ?rt. }
    OPTIONAL { ?item wdt:P577 ?date. }
    OPTIONAL { ?item rdfs:label ?title. FILTER (lang(?title) = "en") }
  } GROUP BY ?id ?imdb ?rt ?title`;
  const response = await request(
    `https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(query)}`,
    2000, { 'Api-User-Agent': 'MyTrim/1.0 (https://github.com/cloudaipro/MyTrim)' },
  );
  const data = await response.json();
  const matches = new Map();
  for (const row of data.results.bindings) {
    if (!/^tt\d+$/.test(row.imdb.value)) continue;
    const path = row.rt?.value;
    matches.set(row.id.value, {
      id: row.imdb.value,
      title: row.title?.value,
      year: Number(row.year?.value) || undefined,
      rt: /^(m|tv)\/[a-z0-9_-]+$/i.test(path) ? path : null,
    });
  }
  return matches;
}

const byNetflixId = batch(ids => wikidata(ids, 'P1874'));
const byImdbId = batch(ids => wikidata(ids, 'P345'));

const imdbRating = batch(async ids => {
  const params = new URLSearchParams(ids.map(id => ['id', id]));
  const response = await request(`https://api.agregarr.org/api/ratings?${params}`);
  const ratings = await response.json();
  return new Map(ratings.map(({ imdbId, rating }) => [imdbId, rating]));
});

function titleKey(title) {
  return title.normalize('NFKD').toLowerCase()
    .replace(/&amp;/g, '&')
    .replace(/&#\d+;|&[a-z]+;/g, '')
    .replace(/&/g, 'and')
    .replace(/:\s*the series$/, '')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\p{M}]/gu, '');
}

function matchTitle({ title, year, type }, candidates) {
  const key = titleKey(title);
  const matches = candidates.filter(item =>
    (!type || item.type === type) && key && titleKey(item.title) === key);
  if (!year) return matches[0];
  // Festival and streaming releases can fall on different sides of New Year.
  return matches.find(item => item.year === year) ??
    matches.find(item => Math.abs(item.year - year) === 1);
}

async function searchImdb(item) {
  const term = encodeURIComponent(item.title.toLowerCase());
  const response = await request(`https://v3.sg.media-imdb.com/suggestion/x/${term}.json`);
  const { d: suggestions } = await response.json();
  const candidates = [];
  for (const { id, l: title, y: year, qid } of suggestions) {
    if (!/^tt\d+$/.test(id) || !title || !year) continue;
    const series = qid === 'tvSeries' || qid === 'tvMiniSeries';
    if (!series && !['movie', 'tvMovie', 'tvSpecial', 'short', 'tvShort', 'video'].includes(qid)) continue;
    candidates.push({ id, title, year, type: series ? 'series' : 'movie' });
  }
  return matchTitle(item, candidates);
}

async function searchTomatoes(item) {
  const response = await request(`${RT}/search?search=${encodeURIComponent(item.title)}`, 2200);
  const html = await response.text();
  if (!/search-page-media-row|js-search-no-results/.test(html)) throw new Error('RT search unavailable');
  const candidates = [];
  // RT uses hyphenated attributes for movies and compact names for TV.
  for (const [, attributes, body] of html.matchAll(/<search-page-media-row\b([^>]*)>([\s\S]*?)<\/search-page-media-row>/gi)) {
    const title = body.match(/slot="title"[^>]*>\s*([^<]+)/)?.[1]?.trim();
    const path = body.match(/href="(?:https:\/\/www\.rottentomatoes\.com)?\/((?:tv|m)\/[a-z0-9_-]+)"/i)?.[1];
    if (!title || !path) continue;
    const type = path.startsWith('tv/') ? 'series' : 'movie';
    const year = Number(attributes.match(/(?:release|start)-?year="(\d{4})"/)?.[1]);
    candidates.push({ title, type, year, rt: path });
  }
  return matchTitle(item, candidates)?.rt;
}

function percentage(score) {
  if (!/^\d{1,3}%$/.test(score)) return null;
  const value = parseInt(score, 10);
  return value <= 100 ? value : null;
}

function matchesDetailPage(html, item) {
  const schema = html.match(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/i);
  if (!schema) return false;
  const data = JSON.parse(schema[1]);
  const type = item.type === 'series' ? 'TVSeries' : 'Movie';
  const year = data.dateCreated?.slice(0, 4) || html.match(/"metadataProps":\["(\d{4})/)?.[1];
  return data['@type'] === type && Number(year) === item.year &&
    titleKey(data.name || '') === titleKey(item.title);
}

async function readScorecard(path, verify) {
  const tomatoUrl = `${RT}/${path}`;
  const response = await request(tomatoUrl);
  const html = await response.text();
  if (verify && !matchesDetailPage(html, verify)) return;
  const scorecard = html.match(/<script\b[^>]*\bid="media-scorecard-json"[^>]*>([\s\S]*?)<\/script>/i);
  if (!scorecard) throw new Error('RT scorecard unavailable');
  const { audienceScore, criticsScore } = JSON.parse(scorecard[1]);
  return {
    tomatoUrl,
    audience: percentage(audienceScore?.scorePercent),
    tomato: percentage(criticsScore?.scorePercent),
  };
}

async function tomatoRatings(item) {
  if (item.rt) return readScorecard(item.rt);
  if (!item.title) return;
  // For titles without a cross-reference, try a direct page first. A slug
  // alone is ambiguous, so verify its title, type and release year.
  if (item.type && item.year && /^[\x20-\x7e]+$/.test(item.title)) {
    const prefix = item.type === 'series' ? 'tv/' : 'm/';
    const slug = item.title.toLowerCase().replace(/['.]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    if (slug) {
      try {
        const scores = await readScorecard(prefix + slug, item);
        if (scores) return scores;
      } catch (error) {
        if (error.status !== 404) throw error;
      }
    }
  }
  const path = await searchTomatoes(item);
  if (path) return readScorecard(path);
}

export async function lookup({ title, year, type, netflixId }) {
  let partial = false;
  function unavailable() {
    partial = true;
  }

  const item = { title, year, type };
  let match;
  if (/^\d{6,9}$/.test(netflixId)) match = await byNetflixId(String(netflixId)).catch(unavailable);
  if (!match && title) {
    match = await searchImdb(item).catch(unavailable);
    // An IMDb match can have a Rotten Tomatoes ID even if Netflix has no mapping.
    if (match && !partial) {
      const mapped = await byImdbId(match.id).catch(unavailable);
      match.rt = mapped?.rt;
    }
  }
  const [rating, scores] = await Promise.all([
    match?.id ? imdbRating(match.id).catch(unavailable) : null,
    tomatoRatings({
      title: /:\s*the series$/i.test(title) ? title : match?.title || title,
      type: match?.type || type,
      year: match?.year || year,
      rt: match?.rt,
    }).catch(unavailable),
  ]);
  return {
    imdb: Number.isFinite(rating) && rating >= 0 && rating <= 10 ? rating : null,
    imdbUrl: match?.id ? `https://www.imdb.com/title/${match.id}/` : null,
    tomato: scores?.tomato ?? null,
    audience: scores?.audience ?? null,
    tomatoUrl: scores?.tomatoUrl ?? null,
    partial,
  };
}
