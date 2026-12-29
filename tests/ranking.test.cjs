const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

// Run the classic content scripts in the same shared scope used by Chrome.
const context = vm.createContext({});
for (const file of ['ranking.js', 'netflix.js']) {
  vm.runInContext(readFileSync(join(__dirname, '../extension', file), 'utf8'), context);
}

const { bestScore, rankTitles, netflixWindow } = context;
const rank = items => rankTitles(items, item => item);

test('screenshot rows are ranked independently on a common 100-point scale', () => {
  const myList = [
    { imdb: 6.4, audience: 71 }, { imdb: 5.8, audience: 83 }, { imdb: 8.5 },
    { imdb: 7.4, audience: 84 }, { imdb: 7.3 }, { imdb: 9.5 },
  ];
  const watching = [
    { imdb: 7.4 }, { imdb: 7.3 }, { imdb: 9.5 }, { imdb: 7.8 }, { imdb: 6.3, audience: 83 },
  ];
  assert.deepEqual(rank(myList).map(bestScore), [95, 85, 84, 83, 73, 71]);
  assert.deepEqual(rank(watching).map(bestScore), [95, 83, 78, 74, 73]);
  assert.equal(myList[0].imdb, 6.4);
});

test('ties and missing scores preserve source order, including a valid zero percent', () => {
  const items = [
    { id: 'unknown' }, { id: 'a', imdb: 8.2, audience: 75 }, { id: 'b', audience: 82 },
    { id: 'c', tomato: 82 }, { id: 'zero', audience: 0, tomato: 100 }, { id: 'empty', imdb: null },
  ];
  assert.deepEqual(rank(items).map(item => item.id), ['a', 'b', 'c', 'zero', 'unknown', 'empty']);
});

test('a high score beyond the mounted slots appears on page one without duplicating a title', () => {
  const items = [6, 8, 5, 9, 4, 7].map((imdb, i) => ({
    netflixId: String(i), imdb, image: 'https://occ-1.nflxso.net/poster.jpg',
  }));
  const pages = [items.slice(0, 3), items.slice(3)];
  const entries = pages.flatMap(page => {
    const cards = page.map((item, index) => ({
      ...item, slot: { dataset: { virtualSlot: String(7 + index) } },
    }));
    const layout = netflixWindow(cards, items, rank(items));
    assert.deepEqual(Array.from(layout, entry => entry.order), ['7', '8', '9']);
    assert.equal(new Set(layout.map(entry => entry.card.slot)).size, 3);
    return layout;
  });
  assert.equal(entries[0].extra, true);
  assert.equal(entries[1].extra, false);
  assert.deepEqual(entries.map(entry => entry.item.imdb), [9, 8, 7, 6, 5, 4]);
});
