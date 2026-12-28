// Scope-relative so one file works at any base (/gp-ref/ and /gp-ref/darwin/),
// and each edition keeps its own isolated cache bucket on the shared origin.
const ROOT = new URL('./', self.location).pathname   // e.g. /gp-ref/ or /gp-ref/darwin/
const PREFIX = `gpos:${ROOT}:`
const CACHE = `${PREFIX}v1`

// ── INSTALL ──────────────────────────────────────────────────────────────────
// Pre-cache the app shell (index.html) so the app loads offline immediately.
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE).then(cache => cache.add(ROOT))
  )
})

// ── ACTIVATE ─────────────────────────────────────────────────────────────────
// Delete only THIS edition's previous-version caches, then claim all open tabs.
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith(PREFIX) && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  )
})

// ── FETCH ─────────────────────────────────────────────────────────────────────
self.addEventListener('fetch', event => {
  const req = event.request
  if (req.method !== 'GET') return

  const url = new URL(req.url)
  if (url.origin !== location.origin) return

  const path = url.pathname

  // Navigation requests → network-first, fall back to cached shell (offline SPA)
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then(res => {
          if (res.ok) {
            caches.open(CACHE).then(c => c.put(req, res.clone()))
          }
          return res
        })
        .catch(() => caches.match(ROOT))
    )
    return
  }

  // PDFs → network-first, so a replaced form is never hidden by an old copy.
  // The saved copy is used only when offline.
  if (/\.pdf$/i.test(path)) {
    event.respondWith(fetchAndCache(req))
    return
  }

  // Static assets (images, fonts) → cache-first, fetch & store on miss
  if (/\.(png|jpe?g|webp|svg|gif|avif|woff2?)$/i.test(path)) {
    event.respondWith(
      caches.match(req).then(cached => cached ?? fetchAndCache(req))
    )
    return
  }

  // JS / CSS and everything else → stale-while-revalidate
  // Serve cached copy immediately, refresh cache in the background.
  event.respondWith(
    caches.open(CACHE).then(cache =>
      cache.match(req).then(cached => {
        const fresh = fetch(req).then(res => {
          if (res.ok) cache.put(req, res.clone())
          return res
        })
        return cached ?? fresh
      })
    )
  )
})

async function fetchAndCache(req) {
  const cache = await caches.open(CACHE)
  try {
    const res = await fetch(req)
    if (res.ok) cache.put(req, res.clone())
    return res
  } catch {
    const cached = await cache.match(req)
    if (cached) return cached
    throw new Error('No cache and network unavailable')
  }
}

// ── SKIP WAITING ─────────────────────────────────────────────────────────────
// The update banner posts this message to make the new SW take over immediately.
self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting()
})
