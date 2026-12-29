import { lookup } from './providers.js';

const webExt = globalThis.browser ?? globalThis.chrome;
const isSafari = webExt.runtime.getURL('/').startsWith('safari-web-extension:');
const pending = new Map();
const day = 24 * 60 * 60 * 1000;
const queue = [];
let active = 0;

// Limit simultaneous HTML downloads across all open tabs.
async function next() {
  if (!queue.length || active >= 8) return;
  active++;
  const { item, resolve, reject } = queue.shift();
  try {
    resolve(await lookup(item));
  } catch (error) {
    reject(error);
  } finally {
    active--;
    next();
  }
}

async function getRating(key, item) {
  const cached = (await webExt.storage.local.get(key))[key];
  if (cached?.expires > Date.now()) return cached.scores;
  // Safari can grant the streaming site before the lookup hosts. Avoid
  // caching failed requests while the user is granting those permissions.
  if (isSafari) {
    const origins = webExt.runtime.getManifest().host_permissions;
    if (!await webExt.permissions.contains({ origins })) return { needsAccess: true };
  }
  const scores = await new Promise((resolve, reject) => {
    queue.push({ item, resolve, reject });
    next();
  });
  if (scores.partial && cached) {
    for (const field of ['imdb', 'imdbUrl', 'audience', 'tomato', 'tomatoUrl']) {
      scores[field] ??= cached.scores[field];
    }
  }
  const lifetime = scores.partial ? 5 * 60 * 1000 : day;
  const record = { scores, expires: Date.now() + lifetime };
  await webExt.storage.local.set({ [key]: record }).catch(() => {});
  return scores;
}

webExt.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.kind !== 'rating' || sender.id !== webExt.runtime.id) return;
  const { title, netflixId, year, type } = message;
  if (typeof title !== 'string' || !title || title.length > 300) return;
  if (netflixId && !/^\d{6,9}$/.test(netflixId)) return;
  const key = 'rating:' + (netflixId || JSON.stringify([title.toLowerCase(), year, type]));
  if (!pending.has(key)) {
    pending.set(key, getRating(key, { title, netflixId, year, type })
      .finally(() => pending.delete(key)));
  }
  pending.get(key).then(respond, () => respond({ partial: true }));
  return true;
});

// Keep the cache bounded even for profiles with many streaming subscriptions.
async function pruneCache() {
  const storage = await webExt.storage.local.get(null);
  const keys = Object.keys(storage).filter(key => key.startsWith('rating:'));
  keys.sort((a, b) => storage[b].expires - storage[a].expires);
  const expired = keys.filter((key, index) => index >= 8000 || storage[key].expires < Date.now() - day);
  if (expired.length) await webExt.storage.local.remove(expired);
}
webExt.runtime.onStartup.addListener(pruneCache);
