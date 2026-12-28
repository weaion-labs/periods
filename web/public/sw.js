// Only keeps the "can't reach Periods" page. Nothing else is stored, so the app never shows old
// numbers as if they were current.
const CACHE = 'periods-offline-1'
const PAGE = '/offline.html'

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.add(new Request(PAGE, { cache: 'reload' }))).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (e) => {
  if (e.request.mode !== 'navigate' || new URL(e.request.url).pathname !== '/') return
  const offline = async (fallback) => (await caches.match(PAGE)) || fallback || Response.error()
  // 502 to 504 come from the proxy when Periods itself is down.
  e.respondWith(fetch(e.request).then((r) => (r.status >= 502 && r.status <= 504 ? offline(r) : r), () => offline()))
})
