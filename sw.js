// Map tiles are never cached: the OpenStreetMap tile policy forbids offline use.
// The suffix is a hash of FILES; `npm test` fails and prints the new one when they change.
const CACHE = 'trip-line-9324559671';
const FILES = ['./', 'index.html', 'app.css', 'charts.css', 'ready.css', 'vault.css', 'finder.css', 'app.js', 'ask.js', 'assist.js', 'booklet.js', 'bookings.js', 'charts.js', 'core.js', 'countries.js', 'day.js', 'db.js', 'destinations.js', 'eats.js', 'example.js', 'finder.js', 'formats.js', 'helper.js', 'home.js', 'inflate.js', 'look.js', 'map.js', 'memories.js', 'money.js', 'now.js', 'online.js', 'packing.js', 'pdf.js', 'pen.js', 'photos.js', 'picks.js', 'pictures.js', 'places.js', 'plan.js', 'poster.js', 'question.js', 'ready.js', 'report.js', 'routes.js', 'send.js', 'share.js', 'sights.js', 'state.js', 'stations.js', 'stops.js', 'talk.js', 'themes.js', 'typeset.js', 'ui.js', 'vault.js', 'vaultviews.js', 'ways.js', 'wording.js', 'manifest.webmanifest', 'icon.svg', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'covers/coast.svg', 'covers/coast-dusk.svg', 'covers/mountain.svg', 'covers/mountain-dusk.svg', 'covers/field.svg', 'covers/field-dusk.svg', 'covers/island.svg', 'covers/island-dusk.svg', 'covers/temple.svg', 'covers/temple-dusk.svg', 'covers/city.svg', 'covers/city-dusk.svg', 'covers/snow.svg', 'covers/snow-dusk.svg', 'covers/night.svg', 'vendor/leaflet.js', 'vendor/leaflet.css'];

// For some minutes after an update a web host can still hand out old files. A mix of old and new would break the app
// and then stay on the phone, so a version is only kept when it is exactly the one CACHE is named after. Otherwise the
// phone carries on with the version it has, and the browser tries again later.
async function fill() {
  const signal = AbortSignal.timeout?.(60000); // iOS 15 does not have it.
  const names = FILES.filter((name) => name !== './');
  const files = await Promise.all(names.map((name) => fetch(name === 'index.html' ? './' : name, { cache: 'reload', signal })));
  const contents = await Promise.all(files.map(async (file, i) => (names[i].endsWith('.png') ? file.clone().arrayBuffer() : (await file.clone().text()).replaceAll('\r\n', '\n'))));
  const digest = await crypto.subtle.digest('SHA-256', await new Blob(names.flatMap((name, i) => [name, contents[i]])).arrayBuffer());
  const hash = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('').slice(0, 10);
  if (CACHE !== `trip-line-${hash}`) throw new Error('Some files are still from another version.');
  const cache = await caches.open(CACHE);
  await cache.put('./', files[names.indexOf('index.html')].clone());
  await Promise.all(names.map((name, i) => cache.put(name, files[i])));
}
self.addEventListener('install', (event) => event.waitUntil(fill().then(() => self.skipWaiting())));
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('trip-line-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== location.origin) return;
  event.respondWith(answer(event));
});
let filling = null;
async function answer(event) {
  // A phone can lose its cache, or refuse to open it. Then the network has to do, and the cache is filled again.
  const hit = await caches.open(CACHE).then((cache) => cache.match(event.request, { ignoreSearch: true })).catch(() => null);
  if (hit) return hit;
  filling ??= fill().catch(() => { /* offline, or an update is on its way */ }).finally(() => { filling = null; });
  event.waitUntil(filling);
  return fetch(event.request);
}
