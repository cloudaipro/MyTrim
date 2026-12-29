(() => {
  const webExt = globalThis.browser ?? globalThis.chrome;
  const host = location.hostname;
  const service = host.endsWith('netflix.com') ? 'netflix'
    : host.endsWith('disneyplus.com') ? 'disney'
    : host.endsWith('max.com') ? 'max' : 'prime';
  const defaults = {
    sort: true, imdb: true, tomato: true, minImdb: 0, minTomato: 0,
    hideBillboard: false, speedKeys: true,
  };
  let settings = defaults;
  const scores = new Map();
  const pending = new Set();
  let needsAccess = false;
  const rows = new Map();
  const visible = new Set();
  let timer;

  function key(item) {
    return item.netflixId || JSON.stringify([item.title, item.year, item.type]);
  }

  function rating(item) {
    return scores.get(key(item));
  }

  function schedule() {
    if (timer || document.hidden) return;
    timer = setTimeout(() => {
      timer = null;
      update();
    }, 150);
  }

  function existingScores(card) {
    const container = card.host.querySelector('.rating-container');
    if (!container) return;
    // A recycled slot can still contain the previous title's badges for one render.
    const owner = container.closest('[data-trim-netflix-id]')?.dataset.trimNetflixId;
    if (owner && owner !== card.netflixId) return;
    function parse(selector, max) {
      const text = container.querySelector(selector)?.textContent.trim();
      if (!text) return null;
      const value = Number(text.replace('%', ''));
      return Number.isFinite(value) && value >= 0 && value <= max ? value : null;
    }
    const imdb = parse('.imdb-score', 10);
    const audience = parse('.tomato-audience-score', 100);
    const tomato = parse('.tomato-meter', 100);
    if (imdb == null && audience == null && tomato == null) return;
    const imdbPath = container.querySelector('.imdb-score')?.dataset.link;
    const tomatoPath = container.querySelector('.tomato-audience-score, .tomato-meter[data-link]')?.dataset.link;
    return {
      imdb, audience, tomato,
      imdbUrl: /^\/title\/tt\d+/.test(imdbPath) ? 'https://www.imdb.com' + imdbPath : null,
      tomatoUrl: /^\/(m|tv)\//.test(tomatoPath) ? 'https://www.rottentomatoes.com' + tomatoPath : null,
    };
  }

  async function request(item) {
    const id = key(item);
    pending.add(id);
    try {
      const { netflixId, title, year, type } = item;
      const result = await webExt.runtime.sendMessage({ kind: 'rating', netflixId, title, year, type });
      if (result?.needsAccess) {
        needsAccess = true;
        return;
      }
      if (!scores.has(id)) scores.set(id, result || {});
    } catch {
      scores.set(id, {});
    } finally {
      pending.delete(id);
      schedule();
    }
  }

  function badge(text, description, source, url) {
    const el = document.createElement(url ? 'a' : 'span');
    el.className = 'mytrim-' + source;
    el.textContent = text;
    el.title = description;
    el.ariaLabel = description;
    if (url) {
      el.href = url;
      el.target = '_blank';
      el.rel = 'noopener noreferrer';
      el.addEventListener('click', event => event.stopPropagation());
    }
    return el;
  }

  function decorate(container, item) {
    const result = rating(item);
    const imdb = settings.imdb ? result?.imdb : null;
    const tomato = settings.tomato ? tomatoScore(result) : null;
    const signature = [key(item), imdb, tomato, result?.tomato, result?.audience, result?.imdbUrl, result?.tomatoUrl].join('|');
    const current = container.querySelector(':scope > .mytrim-scores');
    container.classList.toggle('mytrim-rated', !!result);
    if (current?.dataset.signature === signature) return;
    current?.remove();
    if (imdb == null && tomato == null) return;

    const group = document.createElement('span');
    group.className = 'mytrim-scores';
    group.dataset.signature = signature;
    if (imdb != null) {
      group.append(badge(imdb.toFixed(1), 'IMDb ' + imdb.toFixed(1) + ' / 10', 'imdb', result.imdbUrl));
    }
    if (tomato != null) {
      const info = ['Rotten Tomatoes'];
      if (result.audience != null) info.push('觀眾 ' + result.audience + '%');
      if (result.tomato != null) info.push('影評人 ' + result.tomato + '%');
      group.append(badge(tomato + '%', info.join(' · '), 'tomato', result.tomatoUrl));
    }
    if (getComputedStyle(container).position === 'static') container.classList.add('mytrim-relative');
    container.append(group);
  }

  function order(slot, value) {
    slot.classList.toggle('mytrim-ordered', value != null);
    if (value == null) slot.style.removeProperty('--mytrim-order');
    else slot.style.setProperty('--mytrim-order', value);
  }

  function renderRow(row, list) {
    const { cards, root } = row;
    const items = list?.items || cards;
    const layout = list && settings.sort && netflixWindow(cards, items, rankTitles(items, rating));
    const track = cards[0].slot.parentElement;
    const isVirtual = cards[0].slot.hasAttribute('data-virtual-slot');
    const progress = !!root.querySelector('[data-uia="progress-card"]');

    // Empty virtual slots are real leading/trailing spacers. Keep their positions.
    if (isVirtual) {
      const mounted = new Set(cards.map(card => card.slot));
      for (const slot of track.children) {
        if (slot.hasAttribute('data-virtual-slot') && !mounted.has(slot)) {
          order(slot, settings.sort ? slot.dataset.virtualSlot : null);
          slot.querySelector(':scope > .mytrim-extra')?.remove();
          slot.classList.remove('mytrim-replaced', 'mytrim-dim');
        }
      }
    }
    const entries = layout || (settings.sort ? rankTitles(cards, rating) : cards).map((card, index) => {
      const position = isVirtual ? cards[index].slot.dataset.virtualSlot : index - cards.length;
      return { card, item: card, order: settings.sort ? position : null };
    });
    if (track.classList.contains('sliderContent')) {
      track.classList.toggle('mytrim-flex', settings.sort);
    }
    for (const entry of entries) {
      const { card, item, extra } = entry;
      const { slot } = card;
      order(slot, entry.order);
      slot.classList.toggle('mytrim-dim', belowThreshold(rating(item), settings));
      slot.classList.toggle('mytrim-replaced', !!extra);
      if (extra) {
        decorate(showNetflixExtra(slot, item, progress), item);
      } else {
        slot.querySelector(':scope > .mytrim-extra')?.remove();
        decorate(card.host, item);
      }
    }
    const heading = root.querySelector('h2');
    if (heading) {
      const count = items.filter(rating).length;
      if (list && settings.sort && count < list.total) {
        const label = rows.get(root).stalls >= 3 ? '已載入 ' : '評分中 ';
        heading.dataset.mytrimProgress = needsAccess
          ? '請開啟 MyTrim 允許查詢評分' : label + count + ' / ' + list.total;
      } else {
        delete heading.dataset.mytrimProgress;
      }
    }
  }

  function readList(row, state) {
    if (!row.cards[0].slot.hasAttribute('data-virtual-slot') || service !== 'netflix') return;
    if (!state.list || row.cards.some(card => !state.ids.has(card.netflixId))) {
      state.list = readNetflixList(row.root);
      state.ids = new Set(state.list?.items.map(key));
      if (state.list?.items.length > state.length) state.stalls = 0;
    }
    return state.list;
  }

  function more(row, state) {
    const list = state.list;
    if (!settings.sort || !list || list.items.length >= list.total || state.loading) return;
    if (state.retryAfter > Date.now() || state.stalls >= 3) return;
    if (!list.items.every(rating)) return;
    state.loading = true;
    const done = () => {
      row.root.removeEventListener('mytrim:loaded', done);
      clearTimeout(timeout);
      state.loading = false;
      state.list = null;
      state.stalls = list.items.length === state.length ? state.stalls + 1 : 0;
      state.length = list.items.length;
      if (state.stalls) {
        const delay = 1000 * state.stalls;
        state.retryAfter = Date.now() + delay;
        setTimeout(schedule, delay);
      }
      schedule();
    };
    const timeout = setTimeout(done, 10000);
    row.root.addEventListener('mytrim:loaded', done);
    row.root.dispatchEvent(new Event('mytrim:more', { bubbles: true }));
  }

  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        visible.add(entry.target);
        const state = rows.get(entry.target);
        if (state) state.stalls = 0;
      } else {
        visible.delete(entry.target);
      }
    }
    schedule();
  });

  function update() {
    if (document.hidden || !webExt.runtime.id) return;
    const groups = service === 'netflix' ? netflixRows() : streamingRows(service);
    const current = new Set(groups.map(group => group.root));
    for (const root of rows.keys()) {
      if (current.has(root)) continue;
      observer.unobserve(root);
      visible.delete(root);
      rows.delete(root);
    }

    const queues = [];
    for (const row of groups) {
      if (!rows.has(row.root)) {
        rows.set(row.root, { ready: Date.now() + 450, stalls: 0 });
        observer.observe(row.root);
        setTimeout(schedule, 500);
      }
      if (!visible.has(row.root)) continue;
      const state = rows.get(row.root);
      const list = readList(row, state);
      for (const card of row.cards) {
        const existing = existingScores(card);
        if (existing) scores.set(key(card), existing);
      }
      renderRow(row, list);
      if (needsAccess || Date.now() < state.ready) continue;
      if (!settings.sort && !settings.imdb && !settings.tomato &&
          !settings.minImdb && !settings.minTomato) continue;
      const candidates = settings.sort && list ? list.items : row.cards;
      queues.push(candidates.filter(item => !rating(item) && !pending.has(key(item))));
      more(row, state);
    }
    // Round robin prevents a long My List from blocking the next category.
    while (pending.size < 10 && queues.some(queue => queue.length)) {
      for (const queue of queues) {
        const item = queue.shift();
        if (item && !pending.has(key(item))) request(item);
        if (pending.size >= 10) break;
      }
    }
  }

  function applySettings(values) {
    settings = { ...defaults, ...values };
    if (settings.hideBillboard) document.documentElement.dataset.mytrimHide = service;
    else delete document.documentElement.dataset.mytrimHide;
    schedule();
  }

  document.addEventListener('keydown', event => {
    if (!settings.speedKeys || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey ||
        event.target.isContentEditable || event.target.closest?.('input, textarea, select, [role=textbox]')) return;
    if (event.key !== '[' && event.key !== ']') return;
    const video = Array.from(document.querySelectorAll('video')).find(el => !el.paused && el.clientWidth);
    if (!video) return;
    const delta = event.key === ']' ? 0.1 : -0.1;
    video.playbackRate = Math.min(4, Math.max(0.25, +(video.playbackRate + delta).toFixed(2)));
    event.preventDefault();
    const status = document.querySelector('.mytrim-speed') || document.createElement('div');
    status.className = 'mytrim-speed';
    status.textContent = video.playbackRate + '×';
    (document.fullscreenElement || document.body).append(status);
    clearTimeout(status.timer);
    status.timer = setTimeout(() => status.remove(), 950);
  });

  const changes = new MutationObserver(records => {
    if (records.some(record => {
      if (record.type === 'attributes') return !record.target.closest('.mytrim-extra, .mytrim-scores');
      return [...record.addedNodes, ...record.removedNodes].some(node =>
        !node.matches?.('.mytrim-scores, .mytrim-extra, .mytrim-speed'));
    })) schedule();
  });
  changes.observe(document.body, {
    subtree: true, childList: true, attributes: true,
    attributeFilter: ['href', 'aria-label', 'data-virtual-slot'],
  });
  document.addEventListener('visibilitychange', schedule);
  webExt.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[service]) applySettings(changes[service].newValue);
  });
  webExt.storage.local.get(service).then(saved => applySettings(saved[service]));
})();
