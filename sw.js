// Service worker: precache semua file aplikasi, sajikan cache-first.
// PENTING: naikkan VERSI setiap kali file aplikasi diubah, agar HP pengguna
// mengunduh versi baru. Data (harga, qty) di IndexedDB tidak tersentuh.

const VERSI = 'v1.1.0';
const CACHE = 'telur-' + VERSI;

const FILE = [
  './',
  './index.html',
  './styles.css',
  './manifest.webmanifest',
  './js/app.js',
  './js/db.js',
  './js/hitung.js',
  './js/impor-ekspor.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      // cache: 'reload' melewati cache HTTP agar benar-benar dapat versi terbaru.
      cache.addAll(FILE.map((url) => new Request(url, { cache: 'reload' }))),
    ),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k.startsWith('telur-') && k !== CACHE).map((k) => caches.delete(k)),
      ))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cocok = await cache.match(req, { ignoreSearch: true });
    if (cocok) return cocok;
    try {
      return await fetch(req);
    } catch (e) {
      // Offline dan halaman tidak ada di cache: tampilkan aplikasi.
      if (req.mode === 'navigate') {
        const halaman = await cache.match('./index.html');
        if (halaman) return halaman;
      }
      throw e;
    }
  })());
});
