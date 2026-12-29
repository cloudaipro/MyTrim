function netflixRows() {
  const groups = new Map();
  const selector = [
    '[data-virtual-slot] a[href*="jbv="]',
    'a[data-uia$="-card"][href*="jbv="]',
    '.title-card a[href]',
    'a.slider-refocus',
  ].join(',');
  for (const link of document.querySelectorAll(selector)) {
    if (link.dataset.uia?.includes('game') || link.closest('.mytrim-extra')) continue;
    const url = new URL(link.href);
    const netflixId = url.searchParams.get('jbv') || url.pathname.match(/\/(?:watch|title)\/(\d+)/)?.[1];
    const title = link.ariaLabel || link.querySelector('.fallback-text, .title-card-title')?.textContent ||
      link.querySelector('img')?.alt;
    if (!title || !/^\d{6,9}$/.test(netflixId)) continue;

    const slot = link.closest('[data-virtual-slot], .slider-item, .title-card-container') || link;
    const root = slot.closest('.carousel-row') || slot.parentElement;
    if (!groups.has(root)) groups.set(root, { root, cards: [] });
    const group = groups.get(root);
    if (group.cards.some(card => card.slot === slot)) continue;
    const host = link.querySelector('[data-uia="card-image-focus-host"], .boxart-container') || link;
    group.cards.push({ slot, host, title: title.trim(), netflixId });
  }
  return Array.from(groups.values());
}

function readNetflixList(root) {
  let result;
  function receive(event) {
    result = JSON.parse(event.detail);
  }
  root.addEventListener('mytrim:titles', receive);
  root.dispatchEvent(new Event('mytrim:read', { bubbles: true }));
  root.removeEventListener('mytrim:titles', receive);
  if (!Array.isArray(result?.items) || !result.items.length) return;
  if (result.items.some(item => !/^\d{6,9}$/.test(item.netflixId) || !item.title)) return;
  return result;
}

function netflixPoster(url) {
  return typeof url === 'string' && /^https:\/\/[a-z0-9.-]+\.(nflxso|nflximg|nflxext)\.(net|com)\//i.test(url);
}

// Match the sorted window to Netflix's existing slots. Reuse the native card
// (including its preview and controls) whenever that title is currently mounted.
function netflixWindow(cards, items, sorted) {
  const positions = new Map(items.map((item, i) => [item.netflixId, i]));
  if (positions.size !== items.length || cards.some(card => !positions.has(card.netflixId))) return;
  const wanted = cards.map(card => sorted[positions.get(card.netflixId)]);
  const unused = new Set(cards);
  const byId = new Map();
  for (const card of cards) {
    if (!byId.has(card.netflixId)) byId.set(card.netflixId, []);
    byId.get(card.netflixId).push(card);
  }
  const matches = wanted.map(item => {
    const match = byId.get(item.netflixId)?.shift();
    if (match) unused.delete(match);
    return match;
  });
  const free = unused.values();
  const output = [];
  for (const [index, item] of wanted.entries()) {
    const native = matches[index];
    if (!native && !netflixPoster(item.image)) return;
    const card = native || free.next().value;
    output.push({ card, item, extra: !native, order: cards[index].slot.dataset.virtualSlot });
  }
  return output;
}

// A higher ranked title may be outside the window. Use its own Netflix
// artwork and detail link in a spare slot until Netflix mounts it again.
function showNetflixExtra(slot, item, progress) {
  let link = slot.querySelector(':scope > .mytrim-extra');
  if (link?.dataset.id === item.netflixId) return link;
  link?.remove();
  link = document.createElement('a');
  link.className = 'mytrim-extra';
  link.dataset.id = item.netflixId;
  link.href = location.pathname + '?jbv=' + item.netflixId;
  link.title = item.title;
  link.ariaLabel = item.title;

  const image = document.createElement('img');
  image.src = item.image;
  if (netflixPoster(item.image2x)) image.srcset = item.image2x + ' 2x';
  image.alt = item.title;
  link.append(image);
  if (progress && item.duration > 0) {
    const bar = document.createElement('span');
    bar.className = 'mytrim-progress';
    bar.style.setProperty('--watched', Math.min(100, item.position / item.duration * 100) + '%');
    link.append(bar);
  }
  slot.append(link);
  return link;
}
