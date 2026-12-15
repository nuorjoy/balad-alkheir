import { NextRequest, NextResponse } from "next/server";
import {
  checkRateLimit as engineCheckRateLimit,
  setRateLimitViolationLogger,
} from "@/lib/admin/rate-limit-store";

// ============================================================
// Shared security utilities for API routes
// ============================================================

// ---------- Rate limiting (engine in lib/admin/rate-limit-store) ----------
// The implementation lives in an encapsulated, fallback-safe
// module: a pluggable `RateLimitStore` interface (register a Redis /
// KV backend with setRateLimitStore — see the store module), the
// memory backend with a PREDICTABLE TTL sweep (expired buckets are
// deleted every 60s + a hard MAX_ENTRIES ceiling — no unbounded
// growth under key-diversity attacks), and automatic degradation
// to memory if an external store ever throws (never fails OPEN).
// security.ts re-exports the same `checkRateLimit` signature every
// route already calls — zero call-site changes.

// Wire the structured security-event logger INTO the engine
// (dependency-injected — keeps the store module import-free).
setRateLimitViolationLogger((key, windowMs, max, backend) => {
  // Throttled by the engine contract: logged at most once per
  // bucket-window overflow to avoid log flooding.
  logSecurity("RATE_LIMIT_VIOLATION", { key, windowMs, max, backend });
});

export function checkRateLimit(
  key: string,
  options: { windowMs: number; max: number }
): { allowed: boolean; remaining: number } {
  return engineCheckRateLimit(key, options);
}

/**
 * Rate limit response (429) with standard headers.
 * Standardized shape: { success: false, error } (additive — the
 * `error` field is what existing clients check).
 */
export function rateLimitResponse(retryAfter: number = 60): NextResponse {
  return NextResponse.json(
    { success: false, error: "Too many requests. Please try again later." },
    {
      status: 429,
      headers: {
        "Retry-After": String(retryAfter),
        "X-RateLimit-Remaining": "0",
      },
    }
  );
}

// ---------- Security event logging ----------
// Structured, secret-free security event stream (JSON to stderr —
// pipe into the log aggregator in production). NEVER logs
// passwords, tokens, session cookies or secrets — only the event
// name plus non-sensitive correlation data (route, method, IP,
// permission name, admin id).

export function logSecurity(
  event: string,
  meta?: Record<string, unknown>
): void {
  const payload = {
    level: "warn",
    scope: "security",
    event,
    at: new Date().toISOString(),
    ...meta,
  };
  console.warn(JSON.stringify(payload));
}

// ---------- Client IP extraction ----------
// SECURITY: We only trust the X-Forwarded-For / X-Real-IP headers when the
// request is coming through the trusted reverse proxy (Caddy in this
// stack). An attacker CANNOT spoof these headers through Caddy because
// Caddy REPLACES them with the real remote host on every proxied request
// (see Caddyfile `header_up X-Forwarded-For {remote_host}` — a replace,
// not append). This has an important consequence we now enforce:
//
//   A request that arrives at the app with a MULTI-ENTRY
//   X-Forwarded-For list ("a, b, c") did NOT come through our
//   single-hop gateway — our Caddy always produces EXACTLY ONE entry.
//   A multi-entry list means the client sent its own XFF chain
//   directly to the app port (bypassing the proxy). The entries in
//   such a list are client-controlled and therefore UNTRUSTED —
//   trusting the first entry (the classic behavior) lets a direct
//   attacker pick ANY IP for rate-limit keys, the account-lockout
//   counters and the IP whitelist.
//
// Hardened rules, in order:
//   1. TRUST_XFF_DEPTH (opt-in, for multi-layer edges like Vercel /
//      Heroku / AWS ALB): trust the entry the proxy chain APPENDED —
//      counted from the RIGHT (rightmost = added by the proxy that
//      touched the request LAST; depth 1 = one trusted proxy in
//      front of the app, e.g. Vercel). Left-side entries stay
//      client-controlled and ignored. Off by default (0).
//   2. XFF with exactly ONE valid entry → trust it (this is exactly
//      what our gateway sets — the real client IP).
//   3. XFF with MULTIPLE entries → distrust the whole list; fall
//      through to X-Real-IP / req.ip.
//   4. X-Real-IP → only meaningful when set by the proxy; validated.
//   5. req.ip (the socket peer, when the runtime exposes it).
//   6. "unknown".
//
// DEPLOYMENT NOTE: keep direct access to the app port firewalled in
// production — only the gateway should be able to reach the app.
// For Vercel set TRUST_XFF_DEPTH=1; behind Cloudflare set
// TRUST_XFF_DEPTH=2 and strip client-supplied CF headers at the edge
// (or terminate the chain there).

const IPV4_RE = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
const IPV6_RE = /^[0-9a-fA-F:]{2,45}$/; // simplified — full validation is expensive

/**
 * Validate an IPv4 or IPv6 address. Strips the IPv6-mapped IPv4 prefix
 * (`::ffff:`) before checking. Exported so API routes (e.g. IP whitelist
 * POST) can share the exact same validation as `getClientIP`.
 */
export function isValidIp(ip: string): boolean {
  if (!ip) return false;
  // Strip IPv6-mapped IPv4 prefix (::ffff:)
  const v4 = ip.replace(/^::ffff:/, "");
  return IPV4_RE.test(v4) || IPV6_RE.test(ip);
}

/**
 * Extract client IP from request, handling proxy headers safely.
 * Returns "unknown" if not determinable.
 *
 * ANTI-SPOOFING: a multi-entry X-Forwarded-For list is treated as
 * UNTRUSTED (our single-hop gateway never produces one — see the
 * comment block above). Single-entry XFF is the gateway-normal form
 * and is trusted after validation. Deployments whose edge APPENDS to
 * the chain (Vercel & friends) can opt in with TRUST_XFF_DEPTH=N —
 * the Nth entry from the RIGHT is then the proxy-observed client IP.
 */
export function getClientIP(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const entries = forwarded
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    // Opt-in multi-proxy deployments (Vercel/ALB/Heroku-style edges
    // that APPEND the real client to the XFF chain): trust the
    // rightmost entry(s) the trusted proxy wrote. With depth 1 the
    // LAST entry is the client IP as the edge observed it; anything
    // to its left is client-supplied and stays ignored.
    const depth = parseInt(process.env.TRUST_XFF_DEPTH || "0", 10);
    if (depth >= 1 && entries.length >= depth) {
      const proxyObserved = entries[entries.length - depth];
      if (isValidIp(proxyObserved)) return proxyObserved;
    }

    if (entries.length === 1) {
      // Gateway-normal form: exactly one entry, replaced by Caddy
      // with the real remote host on every proxied request.
      if (isValidIp(entries[0])) return entries[0];
    }
    // 0 entries (empty header) or >1 entries (client-supplied chain
    // that bypassed the proxy) → do NOT trust the list; fall through.
  }
  const real = req.headers.get("x-real-ip");
  if (real && isValidIp(real)) return real;
  // Fallback to Next.js's own IP (set by the runtime when no proxy header)
  const direct = (req as NextRequest & { ip?: string }).ip;
  if (direct && isValidIp(direct)) return direct;
  return "unknown";
}

// ---------- CSRF: Origin / Referer validation ----------
// SameSite=Strict cookies block most CSRF, but older browsers + subdomains
// can bypass it. For state-changing requests we additionally verify that
// the request comes from our own origin.

/**
 * Returns true if the request is same-origin.
 *
 * PROXY-TOLERANT DESIGN (fixed 2026-08):
 * The previous implementation compared the FULL `Origin` host (hostname:port)
 * against the FULL `Host` header. Behind the sandbox gateway (Caddy), the
 * `header_up Host {host}` directive strips the port from the Host header,
 * so a preview URL like `https://domain:81` produced:
 *   Origin: https://domain:81   →   u.host = "domain:81"
 *   Host:   "domain"            →   mismatch → 403 CSRF_BLOCKED
 * …blocking EVERY mutation (upload / create / update / delete) while GETs
 * kept working. This is now fixed with a layered strategy:
 *
 * 1. `Sec-Fetch-Site: same-origin` — the strongest signal. Set by the
 *    browser itself; JavaScript cannot spoof it. When present and equal
 *    to "same-origin", the request is same-origin by definition.
 * 2. Hostname-only comparison for Origin/Referer vs Host. Ports are
 *    ignored because reverse proxies legitimately rewrite/drop them.
 *    A different *hostname* still fails (cross-site), and the
 *    SameSite=Strict session cookie remains the primary CSRF defense.
 * 3. The configured public site URL host (NEXT_PUBLIC_SITE_URL) is always
 *    an allowed origin — covers production domains behind CDNs/proxies.
 */
export function isSameOrigin(req: NextRequest): boolean {
  // (1) Browser-attested same-origin — cannot be forged by page JavaScript.
  const secFetchSite = req.headers.get("sec-fetch-site");
  if (secFetchSite === "same-origin") return true;

  const origin = req.headers.get("origin");
  const referer = req.headers.get("referer");
  const host = req.headers.get("host");
  if (!host) return false;

  // (3) Allowed hostnames: the request host + the configured site host.
  const allowedHostnames = new Set<string>([normalizeHostname(host)]);
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  if (siteUrl) {
    try {
      allowedHostnames.add(normalizeHostname(new URL(siteUrl).host));
    } catch {
      // Malformed NEXT_PUBLIC_SITE_URL — ignore silently.
    }
  }

  // (2) Compare hostnames only (ports are unreliable behind proxies).
  const candidate = origin || referer;
  if (candidate) {
    try {
      const u = new URL(candidate);
      return allowedHostnames.has(normalizeHostname(u.host));
    } catch {
      return false;
    }
  }

  // No Origin/Referer and no Sec-Fetch-Site — a direct non-browser call
  // (curl, server-to-server). For mutation requests we treat this as
  // invalid; callers should reject.
  return false;
}

/** Lowercased hostname without any port (`example.com:81` → `example.com`). */
function normalizeHostname(host: string): string {
  return host.split(":")[0].trim().toLowerCase();
}

/**
 * Reject cross-origin state-changing requests (POST/PUT/DELETE/PATCH).
 * Returns null if allowed, or a 403 NextResponse if blocked.
 */
export function csrfCheck(req: NextRequest): NextResponse | null {
  const method = req.method.toUpperCase();
  if (!["POST", "PUT", "DELETE", "PATCH"].includes(method)) return null;
  if (isSameOrigin(req)) return null;
  // Security event: cross-origin state-changing request blocked.
  // Path/method/IP only — no headers (they may carry tokens).
  logSecurity("CSRF_BLOCKED", {
    path: req.nextUrl?.pathname,
    method,
    ip: getClientIP(req),
  });
  return NextResponse.json(
    { error: "Cross-origin request blocked", code: "CSRF_BLOCKED" },
    { status: 403 }
  );
}

// ---------- Input sanitization ----------

/**
 * Strip HTML-like content from a string to prevent injection
 * when the value is reflected in URLs or messages.
 * Removes < > " ' to prevent tag breakout.
 * Truncates to maxLength.
 */
export function sanitizeForUrl(str: string, maxLength = 500): string {
  return str
    .replace(/[<>"'`]/g, "")
    .replace(/[\r\n]/g, " ")
    .slice(0, maxLength)
    .trim();
}

/**
 * Strict alphanumeric + whitespace sanitizer for names.
 */
export function sanitizeName(str: string, maxLength = 100): string {
  return str
    .replace(/[^\p{L}\s'.-]/gu, "")
    .slice(0, maxLength)
    .trim();
}

/**
 * Strict phone sanitizer — only digits, +, spaces, parentheses, hyphens.
 */
export function sanitizePhone(str: string, maxLength = 20): string {
  return str
    .replace(/[^\d+\s()-]/g, "")
    .slice(0, maxLength)
    .trim();
}

/**
 * Strict URL sanitizer — only allow http(s) URLs, no javascript: or data:.
 */
export function sanitizeUrl(str: string, maxLength = 200): string {
  const trimmed = str.trim().slice(0, maxLength);
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return "";
}

/**
 * MEDIA URL sanitizer — for admin-provided media `src` / `thumbnail`
 * / cover-image fields. Accepts ONLY:
 *   - absolute http(s) URLs (remote CDN / demo video links), or
 *   - site-RELATIVE paths that start with a single "/" and stay
 *     inside the site ("/uploads/…", "/images/…") — "//evil.com",
 *     "/\", ".." and scheme-injection ("javascript:…", "data:…")
 *     are all rejected (stored-XSS / open-redirect prevention).
 * Returns the cleaned value, or "" when the input is unsafe.
 */
export function sanitizeMediaUrl(str: string, maxLength = 500): string {
  const trimmed = str.trim().slice(0, maxLength);
  if (!trimmed) return "";
  // Absolute http(s) URL — fine.
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  // Site-relative path: single leading slash, no protocol-relative
  // ("//"), no backslashes, no dot-dot traversal, no scheme colon
  // before the first slash (javascript:, data:, vbscript:…).
  if (
    /^\/[^\\]/.test(trimmed) &&
    !/^\/\//.test(trimmed) &&
    !/^[^\\/]*:/i.test(trimmed.slice(1)) &&
    !trimmed.split("/").includes("..")
  ) {
    return trimmed;
  }
  return "";
}

/**
 * CSV/Formula-Injection escape (OWASP guidance). Spreadsheet
 * applications (Excel, LibreOffice, Google Sheets) evaluate cell
 * values that START with "=", "+", "-", "@", a tab or a carriage
 * return as FORMULAS. User-controlled strings (names, subjects,
 * message bodies) must therefore be neutralized before export.
 *
 * Strategy: prefix an apostrophe (') — the spreadsheet-safe marker
 * that forces the cell to be interpreted as text — for any value
 * whose first character is dangerous. Applied BEFORE RFC-4180
 * quoting, so the marker itself is preserved inside the quotes.
 */
const CSV_FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

export function sanitizeCsvValue(value: unknown): string {
  if (value === null || value === undefined) return "";
  let str = String(value);
  // Defensive: strip stray control characters except tab/newline
  // (which the CSV quoting layer handles).
  str = str.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, "");
  if (CSV_FORMULA_PREFIX_RE.test(str)) {
    str = `'${str}`;
  }
  return str;
}

/**
 * Generic text sanitizer — removes control chars and HTML.
 */
export function sanitizeText(str: string, maxLength = 1000): string {
  return str
    .replace(/[<>"'`]/g, "")
    .replace(/[\x00-\x1f\x7f]/g, "") // control chars
    .slice(0, maxLength)
    .trim();
}

// ---------- Method restriction ----------

/**
 * Returns a 405 response for disallowed methods.
 * Standardized shape: { success: false, error }.
 */
export function methodNotAllowed(allowed: string): NextResponse {
  return NextResponse.json(
    { success: false, error: "Method Not Allowed" },
    { status: 405, headers: { Allow: allowed } }
  );
}

/**
 * Returns a generic 400 Bad Request response (no internal details).
 * Standardized shape: { success: false, error }.
 */
export function badRequest(message = "Bad Request"): NextResponse {
  return NextResponse.json({ success: false, error: message }, { status: 400 });
}

/**
 * Returns a generic 403 Forbidden response.
 * Standardized shape: { success: false, error }.
 */
export function forbidden(message = "Forbidden"): NextResponse {
  return NextResponse.json({ success: false, error: message }, { status: 403 });
}

/**
 * Returns a generic 500 response (no stack trace, no internal info).
 * Standardized shape: { success: false, error }.
 */
export function serverError(): NextResponse {
  return NextResponse.json(
    { success: false, error: "Internal Server Error" },
    { status: 500 }
  );
}

// ---------- Structured logging ----------
// Minimal logger — writes JSON to stderr with a correlation id. In
// production, pipe these into your log aggregator (Loki, Datadog, …).
// Avoids console.log in request paths.

export function logError(
  scope: string,
  err: unknown,
  meta?: Record<string, unknown>
): void {
  const payload = {
    level: "error",
    scope,
    message: err instanceof Error ? err.message : String(err),
    stack: err instanceof Error ? err.stack : undefined,
    at: new Date().toISOString(),
    ...meta,
  };
  console.error(JSON.stringify(payload));
}

export function logInfo(
  scope: string,
  message: string,
  meta?: Record<string, unknown>
): void {
  const payload = {
    level: "info",
    scope,
    message,
    at: new Date().toISOString(),
    ...meta,
  };
  console.warn(JSON.stringify(payload));
}
