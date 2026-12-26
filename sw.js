// Offline support: the app itself, chart tiles you have already looked at, and the last forecasts and depths fetched.
const V = 'fairlead-4', SHELL = V + '-shell', TILES = 'fairlead-tiles', DATA = 'fairlead-data';
const FILES = ['./', 'index.html', 'app.css', 'manifest.webmanifest', 'js/app.js', 'js/core.js', 'js/data.js', 'js/info.js', 'js/router-worker.js', 'js/offline.js', 'vendor/leaflet.js', 'vendor/leaflet.css', 'icons/180.png', 'icons/192.png', 'icons/512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.endsWith('-shell') && n !== SHELL).map(n => caches.delete(n)))).then(() => clients.claim())));
const trim = async (name, max) => { const c = await caches.open(name), k = await c.keys(); if (k.length > max) await Promise.all(k.slice(0, k.length - max).map(r => c.delete(r))); };
async function stamped(r) { const h = new Headers(r.headers); h.set('x-stored-at', Date.now()); return new Response(await r.blob(), { status: r.status, headers: h }); }
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET') return;
  if (u.origin === location.origin) return e.respondWith(caches.open(SHELL).then(async c => { // stored copy first, so it opens at once on a weak signal. Change V above to ship an update.
    if (u.search.startsWith('?ping')) return fetch(e.request); return await c.match(e.request, { ignoreSearch: true }) || fetch(e.request).catch(() => c.match('index.html')); }));
  if (/^(tile\.openstreetmap\.org|tiles\.openseamap\.org)$/.test(u.hostname)) return e.respondWith(caches.open(TILES).then(async c => {
    const hit = await c.match(e.request); if (hit && Date.now() - hit.headers.get('x-stored-at') < 14 * 864e5) return hit;
    try { const r = await fetch(e.request); if (r.ok) { c.put(e.request, await stamped(r.clone())); if (Math.random() < .02) trim(TILES, 5000); } return r; } catch (x) { if (hit) return hit; throw x; } }));
  if (/open-meteo\.com$|emodnet-bathymetry\.eu$|^overpass-api\.de$|^s3\.amazonaws\.com$/.test(u.hostname)) return e.respondWith(caches.open(DATA).then(async c => {
    try { const r = await fetch(e.request); if (r.ok && !/xml/.test(r.headers.get('content-type'))) { c.put(e.request, await stamped(r.clone())); if (Math.random() < .1) trim(DATA, 250); } return r; } catch (x) { const hit = await c.match(e.request); if (hit) return hit; throw x; } }));
});
