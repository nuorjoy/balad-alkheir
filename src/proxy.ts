import { NextRequest, NextResponse } from "next/server";
import {
  resolveAdminBasePath,
  DEFAULT_ADMIN_BASE,
} from "@/lib/admin/admin-base";

// ============================================================
// Centralized proxy (runs on /admin/*, /api/admin/* and the
// STEALTH admin base path). Next.js 16 successor of the
// deprecated middleware.ts convention.
// ------------------------------------------------------------
// RUNTIME NOTE (verified against next@16): proxy files execute in
// the NODE runtime by default — that is what makes reading the
// globalThis integrity flag below possible in production. Do NOT
// "migrate" this file to an Edge-only runtime.
//
// INTEGRITY GATE: the proxy reads a global flag set by the Node.js
// runtime (integrity-verifier.ts) on the first request:
//   - `true`  → integrity verified, allow the request.
//   - `false` → integrity FAILED, block with 503.
//   - `undefined` → the Node.js runtime hasn't run the check yet →
//     ALLOW (the Node-layer gates — db, auth — are the primary
//     defense; this proxy gate is defense-in-depth).
//
// ------------------------------------------------------------
// STEALTH GATE (dashboard discovery protection):
//   When ADMIN_SECRET_PATH is configured (e.g. "/panel-a7f3c2"):
//     * Secret-base PAGE requests are transparently REWRITTEN to
//       the internal /admin tree (the browser URL never changes).
//     * Secret-base API requests ("/panel-x/api/admin/…") are
//       rewritten to the real API routes — the login page derives
//       its API URLs from its own secret URL (it is already there;
//       no secret is revealed), so the guessable /api/admin/auth/*
//       endpoints can stay dark.
//     * Direct requests to the guessable /admin/* PAGES from
//       visitors WITHOUT a session cookie are rewritten to an
//       unmatched route → styled 404. Fake-cookie visitors are
//       masked SERVER-SIDE by the admin layout (session validation
//       against the DB + notFound()) using the x-admin-path marker
//       this proxy sets exclusively on secret-space rewrites.
//     * Direct /api/admin/* requests WITHOUT a session cookie are
//       masked with 404 JSON (any response would reveal the admin
//       infrastructure exists).
//     * Unauthenticated secret-area pages redirect to the SECRET
//       login — never to the public /admin/login.
//   Without ADMIN_SECRET_PATH the proxy behaves exactly as before
//   (login at /admin/login, redirects unchanged).
//
//   Every admin-area response (secret path, /admin, /api/admin)
//   also carries:
//     * X-Robots-Tag: noindex, nofollow — belt-and-suspenders on
//       top of robots.txt + the layout's noindex metadata.
//     * Cache-Control: no-store — admin HTML must never be cached
//       by the service worker, a CDN or the browser.
// ============================================================

// Internal request marker set ONLY by this proxy on secret-space
// rewrites (pages and API). The admin layout reads it to tell
// "arrived through the secret base" apart from "direct /admin
// request". Incoming copies are always stripped first — an
// attacker must not be able to forge secret-space provenance.
const ADMIN_PATH_HEADER = "x-admin-path";

// Paths that DON'T require an authenticated admin session.
// Under stealth these stay reachable ONLY through the secret base
// (the login page fetches via its own secret-prefixed URL); direct
// cookie-less requests are masked with 404.
const PUBLIC_ADMIN_PATHS = [
  "/admin/login",
  "/api/admin/auth/login",
  "/api/admin/auth/refresh",
  "/api/admin/2fa/verify-login",
];

function isPublicAdminPath(pathname: string): boolean {
  return PUBLIC_ADMIN_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/"));
}

/** Read the integrity flag set by the Node.js runtime. */
function isIntact(): boolean {
  // The flag is set by integrity-verifier.ts at boot time.
  const g = globalThis as unknown as { __INTEGRITY_OK?: boolean };
  // If the flag is explicitly false, the Node runtime detected tampering.
  // If it's undefined, the Node runtime hasn't run yet — allow and let
  // the Node-layer gates handle it.
  return g.__INTEGRITY_OK !== false;
}

/** The configured external admin base ("/admin" = stealth off). */
const ADMIN_BASE = resolveAdminBasePath();
const STEALTH = ADMIN_BASE !== DEFAULT_ADMIN_BASE;

/** Deterministic unmatched route — renders the styled 404 page. */
const STEALTH_404_ROUTE = "/__not_found__";

/** noindex + no-store for every admin-area response. */
function applyAdminResponseHeaders(res: NextResponse): NextResponse {
  res.headers.set("X-Robots-Tag", "noindex, nofollow");
  res.headers.set("Cache-Control", "no-store, max-age=0");
  return res;
}

/** Rewrite to the deterministic unmatched route → styled 404. */
function stealthNotFound(req: NextRequest): NextResponse {
  const url = req.nextUrl.clone();
  url.pathname = STEALTH_404_ROUTE;
  url.search = "";
  return applyAdminResponseHeaders(NextResponse.rewrite(url));
}

/**
 * Strip any forged ADMIN_PATH_HEADER, then (optionally) set it to the
 * given internal path and forward the request upstream. Used for both
 * rewrites and plain pass-through — the header is PROXY-ONLY.
 */
function forwardRequest(
  req: NextRequest,
  internalPath: string | null
): NextResponse {
  const headers = new Headers(req.headers);
  headers.delete(ADMIN_PATH_HEADER);
  if (internalPath) headers.set(ADMIN_PATH_HEADER, internalPath);

  const url = req.nextUrl.clone();
  if (internalPath) url.pathname = internalPath;

  return applyAdminResponseHeaders(
    internalPath
      ? NextResponse.rewrite(url, { request: { headers } })
      : NextResponse.next({ request: { headers } })
  );
}

/** 404 JSON that reveals nothing about the admin infrastructure. */
function maskedNotFoundJson(): NextResponse {
  return NextResponse.json({ error: "Not found" }, { status: 404 });
}

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  const isAdminApi = pathname.startsWith("/api/admin/");
  const isAdminPage =
    pathname === "/admin" || pathname.startsWith("/admin/");
  const isSecretArea =
    STEALTH &&
    (pathname === ADMIN_BASE || pathname.startsWith(`${ADMIN_BASE}/`));

  if (!isAdminApi && !isAdminPage && !isSecretArea) {
    return NextResponse.next();
  }

  // ---- INTEGRITY GATE — fail-closed for ALL admin/API traffic ----
  // If the Node.js runtime has detected tampering (flag = false), refuse
  // to serve any admin/API request.
  if (!isIntact()) {
    if (isAdminApi) {
      return NextResponse.json(
        {
          error: "Service temporarily unavailable",
          code: "SERVICE_UNAVAILABLE",
        },
        { status: 503, headers: { "Retry-After": "300" } }
      );
    }
    return new NextResponse(
      `<!DOCTYPE html><html><body style="font-family:sans-serif;text-align:center;padding:4rem">
        <h1>503 — Service temporarily unavailable</h1>
        <p>The application is undergoing maintenance. Please try again later.</p>
      </body></html>`,
      { status: 503, headers: { "Content-Type": "text/html", "Retry-After": "300" } }
    );
  }

  // ---- STEALTH GATE — secret-path rewrite / masking ----
  if (STEALTH && isSecretArea) {
    const sub = pathname.slice(ADMIN_BASE.length); // "" | "/login" | "/api/…"…

    // Secret-prefixed API ("/panel-x/api/admin/…") → real API route.
    // The API routes enforce their own auth (session/RBAC/PIN/CSRF) —
    // the page-level session gate below never applies to APIs.
    if (sub.startsWith("/api/")) {
      return forwardRequest(req, sub);
    }

    // Secret-prefixed page → internal /admin tree (transparent).
    const internal = `${DEFAULT_ADMIN_BASE}${sub}`;

    // Session gate on the INTERNAL path (public login still open).
    if (!isPublicAdminPath(internal)) {
      const token = req.cookies.get("admin_session")?.value;
      if (!token) {
        // Redirect to the SECRET login — never the public one.
        const url = req.nextUrl.clone();
        url.pathname = `${ADMIN_BASE}/login`;
        url.search = `?next=${encodeURIComponent(pathname)}`;
        return NextResponse.redirect(url);
      }
    }

    return forwardRequest(req, internal);
  }

  // Direct /admin PAGE traffic under stealth:
  //   - cookie-less → masked 404 (panel "does not exist");
  //   - fake cookie → masked SERVER-SIDE by the admin layout
  //     (DB-validated session + notFound(), keyed on the
  //     proxy-only x-admin-path marker);
  //   - valid session → passes through (legacy bookmarks).
  if (STEALTH && isAdminPage) {
    const token = req.cookies.get("admin_session")?.value;
    if (!token) {
      return stealthNotFound(req);
    }
  }

  // ---- STEALTH: mask direct admin-API requests without a session ----
  // The ONLY sanctioned entry to the admin API under stealth is the
  // secret base (login page fetches are secret-prefixed; every other
  // caller holds a session cookie). A direct cookie-less /api/admin/*
  // request is a scanner → 404 (any other status would confirm the
  // admin infrastructure exists at the guessable URL).
  if (STEALTH && isAdminApi) {
    const token = req.cookies.get("admin_session")?.value;
    if (!token) {
      return maskedNotFoundJson();
    }
  }

  // ---- Session cookie presence check (skip public paths) ----
  if (!isPublicAdminPath(pathname)) {
    const token = req.cookies.get("admin_session")?.value;
    if (!token) {
      if (isAdminApi) {
        return NextResponse.json(
          { error: "Unauthorized", code: "UNAUTHORIZED" },
          { status: 401 }
        );
      }
      const url = req.nextUrl.clone();
      // Stealth mode: the login lives at the SECRET base; classic
      // mode keeps the historical /admin/login redirect.
      url.pathname = STEALTH ? `${ADMIN_BASE}/login` : "/admin/login";
      url.search = `?next=${encodeURIComponent(pathname)}`;
      return NextResponse.redirect(url);
    }
  }

  // Pass through — with any forged admin-path marker stripped.
  return forwardRequest(req, null);
}

export const config = {
  // Runs on every path except Next.js static/image internals so the
  // DYNAMIC secret base path can be matched (the proxy early-returns
  // for everything that isn't admin/API traffic — negligible cost).
  matcher: ["/((?!_next/static|_next/image).*)"],
};
