// Offline shell. Network-first for app files (updates land on the next load),
// cache fallback when offline. Supabase calls are never cached.
const CACHE = 'forge-v8';
const SHELL = [
  './', './index.html', './styles.css', './manifest.json', './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png',
  './js/app.js', './js/ui.js', './js/charts.js', './js/actions.js', './js/figure.js', './js/exercise.js', './js/importflow.js', './js/checkins.js',
  './js/core/util.js', './js/core/defaults.js', './js/core/db.js', './js/core/sync.js', './js/core/program.js', './js/core/model.js', './js/core/game.js', './js/core/poses.js', './js/core/guides.js', './js/core/lore.js', './js/core/meals.js', './js/core/body.js', './js/core/photos.js',
  './js/views/today.js', './js/views/train.js', './js/views/workout.js', './js/views/progress.js', './js/views/season.js', './js/views/more.js', './js/views/onboard.js', './js/views/food.js',
  './js/importers/index.js', './js/importers/common.js', './js/importers/unzip.js', './js/importers/csv.js', './js/importers/samsung.js', './js/importers/zepp.js', './js/importers/nutrition.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.allSettled(SHELL.map(u => c.add(u)))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // Network first, but give up after 3 s (weak gym signal) and serve the cached copy.
  e.respondWith((async () => {
    const net = fetch(e.request, { cache: 'no-cache' }).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
      return res;
    });
    const timeout = new Promise(r => setTimeout(() => r(null), 3000));
    try {
      const res = await Promise.race([net, timeout]);
      if (res) return res;
      const cached = await caches.match(e.request);
      return cached || await net;
    } catch {
      const cached = await caches.match(e.request);
      if (cached) return cached;
      if (e.request.mode === 'navigate') return caches.match('./index.html');
      return Response.error();
    }
  })());
});
