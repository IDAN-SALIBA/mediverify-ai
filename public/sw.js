/*
 * MediVerify AI service worker. Hand-written (no build plugin) so its behaviour is easy to
 * audit:
 *  - App shell: core pages are cached on install so the app opens on a weak or absent signal.
 *  - /_next/static/*, /icons/*: content-hashed or versioned, so cache-first.
 *  - Page navigations: network-first; fall back to the cached copy, then to /offline.
 *  - /api/*: NEVER cached or intercepted. Checks must always use live results, and
 *    medicine photos must never be stored on the device by us.
 * Bump CACHE_VERSION whenever this file's strategy or the shell list changes.
 */
const CACHE_VERSION = "v1";
const SHELL_CACHE = `mediverify-shell-${CACHE_VERSION}`;
const STATIC_CACHE = `mediverify-static-${CACHE_VERSION}`;
const SHELL_PAGES = ["/", "/check", "/nafdac", "/lookup", "/privacy", "/offline"];
const OFFLINE_URL = "/offline";
const MAX_STATIC_ENTRIES = 120;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_PAGES))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("mediverify-") && key !== SHELL_CACHE && key !== STATIC_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

async function trimCache(cacheName, maxEntries) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  for (let index = 0; index < keys.length - maxEntries; index += 1) {
    await cache.delete(keys[index]);
  }
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) {
    const cache = await caches.open(STATIC_CACHE);
    await cache.put(request, response.clone());
    trimCache(STATIC_CACHE, MAX_STATIC_ENTRIES);
  }
  return response;
}

async function networkFirstPage(request) {
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(SHELL_CACHE);
      // Cache by path only, so ?q=... variants don't fill the cache.
      const url = new URL(request.url);
      if (SHELL_PAGES.includes(url.pathname)) await cache.put(url.pathname, response.clone());
    }
    return response;
  } catch {
    const url = new URL(request.url);
    return (
      (await caches.match(url.pathname)) ||
      (await caches.match(OFFLINE_URL)) ||
      new Response("You are offline.", { status: 503, headers: { "content-type": "text/plain" } })
    );
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith(networkFirstPage(request));
    return;
  }
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(cacheFirst(request));
  }
});
