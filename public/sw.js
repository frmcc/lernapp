// Service Worker — a minimal offline story (EM-8/MT-9/PP-8).
//
// Caching contract (deliberately conservative):
// - HTML navigations are network-first and NEVER cached — zero staleness risk;
//   offline they fall back to the precached branded /offline.html.
// - Only content-hashed immutable assets (/_next/static/, incl. fonts) and the
//   precached icons are served cache-first, so warm launches skip the network.
// - /api is never touched by the SW.
//
// Bump CACHE_NAME whenever the caching logic or precache list changes so
// stale caches are dropped on deploy (see the activate handler) — and when a
// precached file's content changes: they are served cache-first (v5: the
// manifest and the offline page lost the old app name; v6: no push handlers).
const CACHE_NAME = "srs-static-v6";
const OFFLINE_URL = "/offline.html";
const PRECACHE = [OFFLINE_URL, "/icon-192.png", "/icon-192.svg", "/icon-512.svg", "/manifest.json"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      // Cache each item independently (allSettled) rather than addAll: a single
      // failing precache URL (e.g. a 500 on /manifest.json) must NOT reject the
      // install.
      .then((cache) => Promise.allSettled(PRECACHE.map((url) => cache.add(url))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // API (incl. auth) stays strictly network — never cached, never faked offline.
  if (url.pathname.startsWith("/api/")) return;

  // Navigations: network-first so HTML is never stale; offline → branded fallback.
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req).catch(() => caches.match(OFFLINE_URL).then((cached) => cached ?? Response.error()))
    );
    return;
  }

  // Immutable content-hashed assets (+ the precached icons): cache-first.
  // Dev exception: `next dev` serves /_next/static/ chunks under STABLE paths
  // (no content hash) and rewrites them on every edit — cache-first there pins
  // stale code and causes hydration mismatches, so skip caching on localhost.
  const isDev = ["localhost", "127.0.0.1", "[::1]"].includes(self.location.hostname);
  const cacheable = !isDev && (url.pathname.startsWith("/_next/static/") || PRECACHE.includes(url.pathname));
  if (!cacheable) return;
  event.respondWith(
    caches.match(req).then(
      (cached) =>
        cached ||
        fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        })
    )
  );
});
