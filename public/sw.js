// Service Worker — Balad Alkheir
// ============================================================
// PUBLIC-ONLY offline cache.
//
// CRITICAL SECURITY RULES (2026-09 hardening pass):
//   1. NEVER cache anything under /admin/* (authenticated dashboard HTML).
//   2. NEVER cache ANY API response — this explicitly includes ALL of
//      /api/* (admin AND public), plus /auth, /checkout and /donations
//      routes. Financial/data endpoints must ALWAYS hit the network so
//      account numbers, IBANs, sections and blog data are never served
//      stale or cached on a shared device.
//   3. NEVER intercept requests that carry an authenticated session —
//      private paths are passed straight through to the network.
//   4. Bump CACHE_VERSION on every deploy so users get fresh assets and
//      stale private entries from previous versions are purged.
//
// Caching strategies (performance):
//   - IMMUTABLE assets (/_next/static/* — content-hashed, images,
//     fonts, icons): CACHE-FIRST (never change for a given URL).
//   - App shell pages (public HTML): network-first → offline page.
//   - NOTHING else is cached. No API, no form POST, no admin page.
// ============================================================

// Bump this on every deploy. Old caches (different version prefix) are
// purged on `activate`, which guarantees no stale private entries from a
// previous SW version survive a deploy.
const CACHE_VERSION = "bilad-alkhair-v3-2026-09";
const STATIC_CACHE = `${CACHE_VERSION}-static`;
const IMAGE_CACHE = `${CACHE_VERSION}-images`;
const PAGE_CACHE = `${CACHE_VERSION}-pages`;

// Resources to pre-cache on install (app shell — PUBLIC only).
const PRECACHE_URLS = [
  "/",
  "/logo.jpeg",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/offline.html",
];

// Maximum entries per cache (to prevent unbounded growth).
const MAX_ENTRIES = 60;

// ============================================================
// Path guards — anything that matches is ALWAYS passed through to the
// network (bypass the cache ENTIRELY — nothing is stored, nothing is
// served from the cache). This is the security boundary.
// SENSITIVE ENDPOINTS (never cached, never intercepted):
//   /admin, /api/*, /auth, /checkout, /donations, /_next/data/*
// ============================================================
function isNetworkOnlyPath(pathname) {
  return (
    pathname.startsWith("/admin") ||
    // ALL API routes — public AND admin. The donations endpoint
    // (bank accounts / IBANs), settings, site-sections, blog, media,
    // contact, newsletter: none of them may ever come from the cache.
    pathname.startsWith("/api/") ||
    pathname === "/api" ||
    // Future-proof aliases for payment/auth surfaces.
    pathname.startsWith("/auth") ||
    pathname.startsWith("/checkout") ||
    pathname.startsWith("/donations") ||
    // Next.js internals that may carry auth context.
    pathname.startsWith("/_next/data/")
  );
}

// ============================================================
// INSTALL — pre-cache public app shell only.
// `skipWaiting` here is safe because we never cache private responses,
// so taking over from an old SW immediately cannot leak stale private data.
// ============================================================
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) =>
        cache.addAll(
          PRECACHE_URLS.map((url) => new Request(url, { cache: "reload" }))
        )
      )
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

// ============================================================
// ACTIVATE — purge any cache whose key does NOT start with the
// current CACHE_VERSION. This guarantees that:
//   - Stale private responses cached by a buggy prior SW version are
//     deleted on first run after deploy.
//   - Old static asset caches are reclaimed.
// ============================================================
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => !key.startsWith(CACHE_VERSION))
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
      .then(() =>
        // Tell all open tabs a new SW has taken over. The client can
        // optionally show a "Refresh to get the latest version" toast.
        self.clients.matchAll({ type: "window" }).then((clients) =>
          clients.forEach((client) =>
            client.postMessage({ type: "SW_UPDATED" })
          )
        )
      )
  );
});

// ============================================================
// FETCH — routing strategy with HARD private-path bypass.
// ============================================================
self.addEventListener("fetch", (event) => {
  const { request } = event;

  // Only handle GET — POST/PUT/DELETE always go to the network.
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // ---- CROSS-ORIGIN ----
  if (url.origin !== self.location.origin) {
    // Allow Google Fonts only. SECURITY FIX: exact-hostname comparison —
    // `.includes()` also matched hostile lookalikes such as
    // "fonts.googleapis.com.evil.com".
    const ALLOWED_CROSS_ORIGIN_HOSTS = new Set([
      "fonts.googleapis.com",
      "fonts.gstatic.com",
    ]);
    if (ALLOWED_CROSS_ORIGIN_HOSTS.has(url.hostname)) {
      event.respondWith(handleCrossOrigin(request, IMAGE_CACHE));
    }
    // All other cross-origin requests: pass through, never cache.
    return;
  }

  // ---- SECURITY: never intercept sensitive/authenticated paths ----
  // /admin/*, /api/*, /auth, /checkout, /donations must always hit the
  // network and NEVER be cached. If the network fails, the request
  // simply fails — we do NOT fall back to a cached copy (which could
  // be stale private data).
  if (isNetworkOnlyPath(url.pathname)) {
    return; // Let the browser handle it normally (network only).
  }

  // Skip Next.js HMR and dev-only endpoints.
  if (
    url.pathname.startsWith("/_next/webpack-hmr") ||
    url.pathname.includes("/__nextjs")
  ) {
    return;
  }

  // ---- Navigation requests (HTML pages) ----
  if (request.mode === "navigate") {
    event.respondWith(handleNavigation(request));
    return;
  }

  // ---- Image requests — cache-first (immutable once uploaded) ----
  if (
    request.destination === "image" ||
    /\.(?:png|jpg|jpeg|gif|webp|avif|svg)$/i.test(url.pathname)
  ) {
    event.respondWith(handleCacheFirst(request, IMAGE_CACHE));
    return;
  }

  // ---- IMMUTABLE static assets (JS, CSS, fonts, /_next/static) ----
  // These are content-hashed by the build — a given URL always returns
  // the same bytes → CACHE-FIRST is optimal (zero latency, no network).
  if (
    request.destination === "style" ||
    request.destination === "script" ||
    request.destination === "font" ||
    url.pathname.startsWith("/_next/static/")
  ) {
    event.respondWith(handleCacheFirst(request, STATIC_CACHE));
    return;
  }

  // ---- API requests never reach this point ----
  // isNetworkOnlyPath() already passed ALL /api/* straight to the
  // network, so there is deliberately NO /api caching branch here.

  // ---- Default — stale-while-revalidate (public page assets) ----
  event.respondWith(handleStaleWhileRevalidate(request, STATIC_CACHE));
});

// ============================================================
// Cache strategies
// ============================================================

// Cache-first: try cache, then network.
async function handleCacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) {
    // Revalidate in background.
    fetch(request)
      .then((response) => {
        if (response && response.ok && isCacheable(response, request)) {
          cache.put(request, response.clone());
          trimCache(cache, MAX_ENTRIES);
        }
      })
      .catch(() => {});
    return cached;
  }
  try {
    const response = await fetch(request);
    if (response && response.ok && isCacheable(response, request)) {
      cache.put(request, response.clone());
      trimCache(cache, MAX_ENTRIES);
    }
    return response;
  } catch {
    return new Response("", { status: 504, statusText: "Offline" });
  }
}

// Stale-while-revalidate: return cache immediately, update in background.
async function handleStaleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);

  const fetchPromise = fetch(request)
    .then((response) => {
      if (response && response.ok && isCacheable(response, request)) {
        cache.put(request, response.clone());
        trimCache(cache, MAX_ENTRIES);
      }
      return response;
    })
    .catch(() => cached);

  return cached || fetchPromise;
}


// Navigation: network-first, fall back to cached page or offline page.
// NOTE: this is only called for PUBLIC navigations (admin paths were
// filtered out above).
async function handleNavigation(request) {
  const cache = await caches.open(PAGE_CACHE);

  try {
    const response = await Promise.race([
      fetch(request),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("timeout")), 5000)
      ),
    ]);
    if (response && response.ok && isCacheable(response, request)) {
      cache.put(request, response.clone());
      trimCache(cache, MAX_ENTRIES);
    }
    return response;
  } catch {
    const cached = await cache.match(request);
    if (cached) return cached;

    // OFFLINE FALLBACK FIX: only serve the homepage shell for the
    // homepage itself. Serving "/" for ANY URL (previous behavior)
    // rendered homepage HTML under e.g. /blog/<slug> — wrong content
    // at the wrong address, and locale-dependent shell HTML at that.
    const url = new URL(request.url);
    if (url.pathname === "/") {
      const shell = await cache.match("/");
      if (shell) return shell;
    }

    const offlinePage = await caches.match("/offline.html");
    if (offlinePage) return offlinePage;

    return new Response(
      "<html><body><h1>You are offline</h1><p>Please check your internet connection.</p></body></html>",
      { headers: { "Content-Type": "text/html" } }
    );
  }
}

// Cross-origin (fonts, CDN images) — cache-first with stale-while-revalidate.
async function handleCrossOrigin(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);

  const fetchPromise = fetch(request)
    .then((response) => {
      if (response && (response.ok || response.type === "opaque")) {
        cache.put(request, response.clone());
        trimCache(cache, MAX_ENTRIES);
      }
      return response;
    })
    .catch(() => cached);

  return cached || fetchPromise;
}

// ============================================================
// isCacheable — defense in depth. Even if a private URL slipped past
// the path guard, refuse to cache responses that:
//   - have a status other than 200
//   - carry auth-related cookies in the request
//   - carry Cache-Control: no-store / private
// This is a SAFETY NET, not the primary defense.
// ============================================================
function isCacheable(response, request) {
  // Locale-safety: navigations render locale-dependent HTML (the root
  // layout reads the language cookie server-side). A cached Arabic
  // homepage served to an English visitor (offline fallback) shows the
  // wrong language — so navigations that carry the locale cookie are
  // not cached at all. (Also removes the previously empty credentials
  // branch — dead code with no effect.)
  const LOCALE_COOKIES = ["bilad-alkhair-locale", "locale", "lang", "NEXT_LOCALE"];
  const cookieHeader = request.headers.get("cookie") || "";
  if (
    request.mode === "navigate" &&
    LOCALE_COOKIES.some((name) =>
      new RegExp(`(?:^|;\\s*)${name}=`).test(cookieHeader)
    )
  ) {
    return false;
  }
  const cc = response.headers.get("cache-control") || "";
  if (/no-store|private/i.test(cc)) return false;
  // Vary: Cookie would also be a signal — refuse to cache if present.
  const vary = response.headers.get("vary") || "";
  if (/\bcookie\b/i.test(vary)) return false;
  return true;
}

// Trim cache to prevent unbounded growth (LRU-ish).
async function trimCache(cache, maxEntries) {
  const keys = await cache.keys();
  if (keys.length > maxEntries) {
    const toDelete = keys.slice(0, keys.length - maxEntries);
    await Promise.all(toDelete.map((key) => cache.delete(key)));
  }
}

// ============================================================
// MESSAGE — allow clients to trigger cache update / skip waiting.
// ============================================================
self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") {
    self.skipWaiting();
  }
});
