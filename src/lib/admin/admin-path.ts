"use client";

// ============================================================
// admin-path — client-side navigation in the EXTERNAL URL space
// ------------------------------------------------------------
// Under the stealth model (ADMIN_SECRET_PATH configured) the
// dashboard's external URL prefix differs from the internal
// /admin route tree. The admin layout (server component) publishes
// `window.__ADMIN_BASE_PATH__` once — via the AdminBasePathGlobal
// client component (Round 34: React 19 never executes client-
// rendered <script> tags, it swaps them for a placeholder <div>),
// and every admin-side
// navigation/redirect goes through adminPath() so links stay in
// the secret URL space (the guessable /admin path 404s for
// outsiders — see src/proxy.ts).
//
// When the base global is missing (stealth disabled, SSR, or a
// pre-hydration read) everything transparently falls back to
// /admin — identical to the pre-stealth behavior.
// ============================================================

declare global {
  interface Window {
    /** Injected by the admin layout (server) from ADMIN_SECRET_PATH. */
    __ADMIN_BASE_PATH__?: string;
  }
}

const DEFAULT_ADMIN_BASE = "/admin";
const FALLBACK_BASE = "/admin";

/** Sanitize + normalize an externally provided base path. */
function normalizeBase(raw: string | undefined): string | null {
  if (!raw) return null;
  const value = raw.trim().replace(/\/+$/, "");
  if (
    !value.startsWith("/") ||
    value === "/" ||
    value.includes("//") ||
    /[\s"'`<>\\]/.test(value)
  ) {
    return null;
  }
  return value;
}

/**
 * The active external admin base ("/admin" when stealth is off).
 *
 * An EXPLICIT base (server-provided prop, e.g. from the admin
 * layout) takes precedence: during SSR there is no `window`, so
 * the stealth base MUST be passed in for the server to resolve
 * external secret paths — otherwise server and client disagree
 * on the SAME pathname and React hydration fails.
 */
export function adminBase(explicitBase?: string): string {
  if (explicitBase !== undefined) {
    return normalizeBase(explicitBase) ?? FALLBACK_BASE;
  }
  if (typeof window === "undefined") return FALLBACK_BASE;
  return normalizeBase(window.__ADMIN_BASE_PATH__) ?? FALLBACK_BASE;
}

/**
 * Convert an INTERNAL admin path into the EXTERNAL URL the browser
 * must navigate to. Accepts BOTH forms — the relative internal path
 * ("/login", "/donations", "/") and the fully-qualified internal
 * path ("/admin/login", "/admin/donations") used by the sidebar NAV
 * data — and always returns exactly one base prefix (never doubled).
 */
export function adminPath(path: string): string {
  const base = adminBase();
  // Normalize to the relative internal space: "/admin/x" → "/x".
  let internal = path;
  if (internal === "/admin" || internal === DEFAULT_ADMIN_BASE) {
    internal = "/";
  } else if (internal.startsWith(`${DEFAULT_ADMIN_BASE}/`)) {
    internal = internal.slice(DEFAULT_ADMIN_BASE.length);
  }
  const suffix =
    !internal || internal === "/"
      ? ""
      : internal.startsWith("/")
        ? internal
        : `/${internal}`;
  return `${base}${suffix}`;
}

/**
 * Convert a BROWSER pathname (usePathname()) back into the
 * INTERNAL /admin-space so existing `pathname.startsWith(...)`
 * active-state checks keep working under the secret prefix.
 * Foreign/internal pathnames pass through unchanged.
 *
 * `explicitBase` (optional, server-provided) makes the mapping
 * work during SSR too — see adminBase().
 */
export function internalAdminPath(
  pathname: string,
  explicitBase?: string
): string {
  const base = adminBase(explicitBase);
  if (base === FALLBACK_BASE) return pathname;
  if (pathname === base) return FALLBACK_BASE;
  if (pathname.startsWith(`${base}/`)) {
    return `${FALLBACK_BASE}${pathname.slice(base.length)}`;
  }
  return pathname;
}

/**
 * True when the given browser pathname is the admin login page.
 *
 * CRITICAL for hydration: under the stealth proxy the SERVER sees
 * the EXTERNAL secret path (the rewrite is transparent), so this
 * check only matches server-side when the caller forwards the
 * server-resolved base — the admin layout passes it down to
 * AdminContent for exactly that reason.
 */
export function isAdminLoginPage(
  pathname: string,
  explicitBase?: string
): boolean {
  return internalAdminPath(pathname, explicitBase) === "/admin/login";
}

/**
 * STEALTH: derive the admin base from the LOGIN page's own URL.
 *
 * The login page is PRE-SESSION (the layout injects the global only
 * for session-validated admins), but its URL already contains the
 * secret base — "/panel-x/login" → "/panel-x". Publishing it to
 * adminPath()/adminApiUrl() reveals nothing (the visitor is already
 * AT this URL) and lets the login page's fetches + post-login
 * redirects stay inside the secret space while the guessable
 * /api/admin/auth/* URLs stay dark (direct cookie-less requests are
 * masked with 404 by the proxy).
 *
 * Idempotent + SSR-safe — call it from the login page's mount effect.
 */
export function deriveAdminBaseFromLoginUrl(): void {
  if (typeof window === "undefined") return;
  const p = window.location.pathname;
  if (p.length > "/login".length && p.endsWith("/login")) {
    const base = normalizeBase(p.slice(0, p.length - "/login".length));
    if (base && base !== DEFAULT_ADMIN_BASE) {
      window.__ADMIN_BASE_PATH__ = base;
    }
  }
}

/**
 * Admin API URL in the EXTERNAL URL space.
 *
 * Under stealth, admin API calls travel through the secret prefix
 * ("/panel-x/api/admin/…") — the proxy transparently rewrites them
 * to the real routes. Direct cookie-less /api/admin/* requests are
 * masked with 404, so pre-session flows (login, 2FA) MUST use this
 * helper. In classic mode (or before the base is known) it returns
 * the plain "/api/admin/…" path — byte-identical to the legacy URL.
 */
export function adminApiUrl(path: string): string {
  const suffix = path.startsWith("/") ? path : `/${path}`;
  const base = adminBase();
  if (base === FALLBACK_BASE) return `/api/admin${suffix}`;
  return `${base}/api/admin${suffix}`;
}
