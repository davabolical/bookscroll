// Bookscroll's service worker. It keeps the app itself on the device, so it opens with no connection, and
// it receives books shared to Bookscroll from other apps. Books are never sent anywhere: the page reads
// them and keeps them in IndexedDB. The build fills in VERSION and PRECACHE.
const VERSION = '__VERSION__';
const PRECACHE = __PRECACHE__;
const SHELL = 'bookscroll-shell-' + VERSION, RUNTIME = 'bookscroll-runtime', SHARED = 'bookscroll-shared';
const scoped = p => new URL(p, self.registration.scope).href;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL)
    .then(c => c.addAll(PRECACHE.map(p => new Request(scoped(p), { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('bookscroll-shell-') && k !== SHELL) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.method === 'POST' && url.href === scoped('share')){ e.respondWith(receiveShare(req)); return; }
  if (req.method !== 'GET') return;
  // the app's page: from the device, so it opens offline; a new version arrives with the next worker
  if (req.mode === 'navigate'){
    e.respondWith(caches.match(scoped('index.html'), { cacheName: SHELL }).then(r => r || fetch(req)));
    return;
  }
  e.respondWith((async () => {
    const hit = await caches.match(req, { ignoreSearch: true });
    if (hit) return hit;
    const res = await fetch(req);
    // fonts for other alphabets are kept the first time a book needs them
    if (res.ok && url.href.startsWith(scoped('vendor/'))) (await caches.open(RUNTIME)).put(req, res.clone());
    return res;
  })());
});

// A shared book comes as a form post. It waits in a cache until the page, opened at ?shared, takes it.
async function receiveShare(req){
  try {
    const form = await req.formData();
    const f = form.getAll('book').find(x => x && typeof x === 'object' && x.size);
    if (f) await (await caches.open(SHARED)).put(scoped('shared-book'), new Response(f, {
      headers: { 'content-type': f.type || 'application/octet-stream', 'x-name': encodeURIComponent(f.name || 'book') },
    }));
  } catch (_){ /* the page opens as usual and shows the shelf */ }
  return Response.redirect(scoped('./?shared=1'), 303);
}
