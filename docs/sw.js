/* 我的知识库 · Service Worker
   策略：网络优先（联网时永远拿最新内容）→ 失败回退本地缓存（离线可看） */
const CACHE = 'kb-cache-v12';
const CORE = [
  './', './index.html', './css/style.css', './js/app.js',
  './data/entries.js', './data/books.js', './data/files.js', './data/resources.js', './data/radar.js', './data/ai.js',
  './assets/ui/study-bg.jpg', './assets/ui/study-bg-mobile.jpg',
  './vendor/marked/marked.min.js', './vendor/mathjax/tex-svg.js',
  './manifest.webmanifest', './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => Promise.all(CORE.map((u) => c.add(u).catch(() => null))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('/data/local-personal.js')) return;

  e.respondWith(
    fetch(req)
      .then((resp) => {
        if (resp && resp.status === 200 && resp.type === 'basic') {
          const copy = resp.clone();
          caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
        }
        return resp;
      })
      .catch(() =>
        caches.match(req, { ignoreSearch: true }).then((cached) => cached || (req.mode === 'navigate' ? caches.match('./index.html') : undefined))
      )
  );
});