/* sw.js — keeps Study Buddies working offline once it has been opened from a website. */
var CACHE = 'study-buddies-v10';
var FILES = [
  './', './index.html', './style.css', './logic.js', './figures.js', './app.js', './manifest.webmanifest',
  './icons/squirrel-180.png', './icons/squirrel-192.png', './icons/squirrel-512.png', './icons/squirrel-maskable-512.png'
];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

// Online: take the newest files from the website (so a new upload shows at once) and keep a copy.
// Offline, or if the website takes more than 4 seconds: answer with the saved copy.
self.addEventListener('fetch', function (e) {
  var url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.indexOf('/api/') >= 0) return;
  e.respondWith(caches.open(CACHE).then(function (cache) {
    var saved = function () { return cache.match(e.request, { ignoreSearch: true }); };
    var net = fetch(e.request.url, { cache: 'no-cache' }).then(function (res) {
      if (res && res.ok) cache.put(e.request, res.clone());
      return res;
    });
    var slow = new Promise(function (resolve) {
      setTimeout(function () { saved().then(function (hit) { if (hit) resolve(hit); }); }, 4000);
    });
    return Promise.race([net.catch(function () { return saved().then(function (hit) { return hit || Promise.reject(new Error('offline')); }); }), slow]);
  }));
});

// tapping a notification brings the app to the front
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) if ('focus' in list[i]) return list[i].focus();
    return self.clients.openWindow ? self.clients.openWindow('./') : null;
  }));
});
