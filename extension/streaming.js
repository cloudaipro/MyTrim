function streamingRows(service) {
  const selectors = {
    prime: '[data-card-title], [data-testid="super-carousel-card"], a[href*="/detail/"]',
    disney: 'a[href*="/browse/entity-"], a[href*="/movies/"], a[href*="/series/"]',
    max: 'a[href*="/movie/"], a[href*="/movies/"], a[href*="/show/"], a[href*="/shows/"], a[href*="/series/"]',
  };
  if (!selectors[service]) return [];

  const groups = new Map();
  const seen = new Set();
  for (const element of document.querySelectorAll(selectors[service])) {
    const host = service === 'prime'
      ? element.closest('[data-card-title], [data-testid="card"], [data-testid="super-carousel-card"]') || element
      : element;
    const slot = host.closest('li, [role="listitem"], .slick-slide, .swiper-slide, [role="list"] > *') ||
      host.closest('article, [data-testid^="collection-tile-"]') || host;
    if (seen.has(slot) || host.closest('nav, footer, [data-testid="top-hero"], [data-testid="event-card"]')) continue;
    const card = streamingCard(host);
    if (!card) continue;
    seen.add(slot);
    // Group by the actual track. The order property only compares siblings.
    const root = slot.parentElement;
    if (!groups.has(root)) groups.set(root, { root, cards: [] });
    groups.get(root).cards.push({ slot, host, ...card });
  }
  return Array.from(groups.values());
}

function streamingCard(host) {
  const link = host.matches('a') ? host : host.querySelector('a[href*="/detail/"]');
  const image = host.querySelector('img');
  if (!host.dataset.cardTitle && (!link || !image)) return;

  const entity = host.dataset.cardEntityType;
  const path = link?.pathname || '';
  let type;
  if (entity === 'Movie' || /\/movies?\//.test(path)) type = 'movie';
  else if (/^(TV Show|Season|Series)$/i.test(entity) || /\/(shows?|series)\//.test(path)) type = 'series';
  else if (entity) return;

  const label = host.dataset.cardTitle || link?.ariaLabel || image?.alt || link?.title;
  if (!label) return;
  const cleaned = label.replace(/^thumbnail\s*-\s*/i, '').replace(/\u200b/g, '').trim();
  const season = /\s*(?:[-–—:]\s*)?(?:(?:Season|Saison|Staffel|Temporada)\s*\d+|第\s*\d+\s*季)$/i;
  if (season.test(cleaned)) type = 'series';
  const title = cleaned.replace(season, '').replace(/\s*\((?:19|20)\d{2}\)$/, '').trim();
  if (!title) return;
  const year = cleaned.match(/\(((?:19|20)\d{2})\)$/)?.[1] ||
    link?.textContent.match(/^\s*((?:19|20)\d{2})\s*•/)?.[1];
  return { title, type, year: year ? Number(year) : undefined };
}
