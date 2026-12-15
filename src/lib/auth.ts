import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { compareSync, hashSync } from "bcryptjs";
import { randomBytes, timingSafeEqual, createHmac } from "crypto";
import {
  hasPermission,
  hasAnyPermission,
  isSystemAdmin,
  getAdminPermissions,
  getAdminRoleNames,
  invalidatePermissionCache,
} from "@/lib/rbac";
import { getClientIP, csrfCheck, logSecurity, checkRateLimit } from "@/lib/security";
import { isIntact } from "@/lib/integrity-verifier";
import { hashToken, assertSecrets } from "@/lib/crypto-utils";

// Fail fast on missing production secrets — better to crash on boot than
// to silently fall back to an HMAC key shipped in the source code.
assertSecrets();

// ============================================================
// Admin authentication — session-based with HTTP-only cookie
// ------------------------------------------------------------
// Sessions are stored in the DB (AdminSession) so they can be
// inspected/revoked from the admin UI. Each session carries:
//   - token (opaque random, 256-bit, in httpOnly cookie)
//   - ipAddress, userAgent, deviceName (parsed)
//   - createdAt, expiresAt, lastUsedAt, isActive
//
// "Remember Me" extends the session to 30 days (vs. 1 day for a
// regular session). A separate RefreshToken (also DB-stored) is
// issued on login and may be used by clients to mint a new
// session after the short-lived one expires.
//
// SECURITY notes:
//   - Session tokens are 32-byte (256-bit) opaque random strings. We do
//     NOT encode the adminId in the token (that leaked the admin's cuid
//     + login timestamp to anyone holding the cookie). The session row
//     is looked up by the unique token alone.
//   - PINs are stored as bcrypt hashes (cost 10). `hashPin`/`verifyPin`
//     are the ONLY sanctioned helpers — never compare with `===`.
//   - `issuePinToken`/`verifyPinToken` implement a short-lived signed
//     token (5 min) that the frontend must send in the `X-PIN-Token`
//     header on destructive operations. This closes the client-side-only
//     PIN guard bypass (direct API calls previously skipped the PIN).
// ============================================================

export const SESSION_COOKIE = "admin_session";
export const REFRESH_COOKIE = "admin_refresh";

// Standard session = 1 day. "Remember me" = 30 days.
const SESSION_MAX_AGE_STANDARD = 60 * 60 * 24; // 1 day
const SESSION_MAX_AGE_REMEMBER = 60 * 60 * 24 * 30; // 30 days
const REFRESH_TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days

// HMAC key for signing short-lived PIN-verified tokens. Rotating this
// invalidates all pending PIN tokens (e.g. on server restart).
// SECURITY: strict env requirement in EVERY environment — the historical
// dev fallback constant ("dev-pin-token-secret-change-in-prod") was removed
// because a fallback secret silently weakens every issued PIN token.
// assertSecrets() at module load guarantees the env vars are present and
// non-placeholder, so the empty-string branch is unreachable in practice.
const PIN_TOKEN_SECRET =
  process.env.PIN_TOKEN_SECRET || process.env.NEXTAUTH_SECRET || "";
const PIN_TOKEN_TTL_MS = 5 * 60 * 1000; // 5 minutes

// ---------- Session token format ----------
// 256-bit opaque random hex string. The session row is looked up by the
// unique token; we do NOT encode the adminId in the token.
function createSessionToken(): string {
  return randomBytes(32).toString("hex");
}

// ---------- Password helpers (bcrypt) ----------
// Cost 12 — the OWASP 2025 recommendation for a balance of security and
// responsiveness. Successful logins on a cost-10 hash are transparently
// re-hashed at cost 12 (see `authenticateAdmin`).
const BCRYPT_COST = 12;
export function hashPassword(password: string): string {
  return hashSync(password, BCRYPT_COST);
}

export function verifyPassword(password: string, hash: string): boolean {
  try {
    return compareSync(password, hash);
  } catch {
    return false;
  }
}

/** Returns true if the given hash uses a cost factor lower than the current
 * standard. Used to trigger transparent re-hashing on successful login. */
export function needsRehash(hash: string): boolean {
  // bcrypt hashes start with `$2a$XX$` / `$2b$XX$` / `$2y$XX$` where XX is
  // the two-digit cost. Parse it out and compare to BCRYPT_COST.
  const m = /^\$2[aby]\$(\d{2})\$/.exec(hash);
  if (!m) return true;
  return parseInt(m[1], 10) < BCRYPT_COST;
}

// ---------- PIN helpers (bcrypt — constant-time) ----------
// The `pin` column stores a bcrypt hash. The default seed value is
// bcrypt("123456"); admins are FORCED to change it on first sensitive
// action (see `requirePinVerified` below).
export function hashPin(pin: string): string {
  return hashSync(pin, BCRYPT_COST);
}

export function verifyPin(pin: string, hash: string): boolean {
  try {
    return compareSync(pin, hash);
  } catch {
    return false;
  }
}

// ---------- PIN-verified operation token (server-side PIN guard) ----------
// After a successful /verify-pin call, the server issues a short-lived
// signed token. Destructive endpoints call `requirePinVerified(req)` to
// enforce it, so direct API calls without the PIN dialog are rejected.
//
// Token format: `${adminId}.${exp}.${hmac}`  where hmac = HMAC-SHA256(secret, `${adminId}.${exp}`)
export function issuePinToken(adminId: string): string {
  const exp = Date.now() + PIN_TOKEN_TTL_MS;
  const payload = `${adminId}.${exp}`;
  const mac = createHmac("sha256", PIN_TOKEN_SECRET)
    .update(payload)
    .digest("hex");
  return `${payload}.${mac}`;
}

export function verifyPinToken(token: string | null | undefined, adminId: string): boolean {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [tid, expStr, mac] = parts;
  if (tid !== adminId) return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Date.now()) return false;
  const payload = `${tid}.${expStr}`;
  const expected = createHmac("sha256", PIN_TOKEN_SECRET)
    .update(payload)
    .digest("hex");
  // Constant-time compare to prevent MAC oracle attacks.
  try {
    const a = Buffer.from(mac, "hex");
    const b = Buffer.from(expected, "hex");
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

/**
 * Helper for destructive endpoints: requires BOTH the admin session AND
 * a valid, recent `X-PIN-Token` header matching the admin's id.
 * Returns `{ admin, response: null }` on success or `{ admin: null, response }`.
 *
 * SECURITY: also rejects the request if the admin is still using the
 * default PIN (`pinChangedAt === null`). This closes the "stolen cookie +
 * default PIN" escalation path — the PIN token alone is not enough; the
 * admin must have actually rotated their PIN at least once.
 */
export async function requirePinVerified(req: NextRequest) {
  const { admin, response } = await requireAdmin(req);
  if (response) return { admin: null as null, response };

  // CSRF defense-in-depth: state-changing mutations must be same-origin.
  const csrf = csrfCheck(req);
  if (csrf) return { admin: null as null, response: csrf };

  // Enforce PIN rotation: an admin still on the default `123456` PIN
  // cannot perform destructive operations even with a valid PIN token.
  // We need to read pinChangedAt from the DB (not in the default select).
  const adminRow = await db.admin.findUnique({
    where: { id: admin!.id },
    select: { pinChangedAt: true },
  });
  if (!adminRow || adminRow.pinChangedAt === null) {
    return {
      admin: null as null,
      response: NextResponse.json(
        {
          error: "You must change your default PIN before performing this action.",
          code: "PIN_MUST_CHANGE",
        },
        { status: 403 }
      ),
    };
  }

  const pinToken = req.headers.get("x-pin-token");
  if (!verifyPinToken(pinToken, admin!.id)) {
    return {
      admin: null as null,
      response: NextResponse.json(
        { error: "PIN confirmation required", code: "PIN_REQUIRED" },
        { status: 403 }
      ),
    };
  }
  return { admin, response: null as null };
}

// ---------- Refresh tokens ----------
export function generateRefreshToken(): string {
  return randomBytes(32).toString("hex");
}

// ---------- User-agent parser ----------
/**
 * Parse a User-Agent header into a short human-readable label
 * like "Chrome on Windows" / "Safari on iOS".
 */
export function parseUserAgent(ua: string): string {
  if (!ua) return "Unknown on Unknown";

  let browser = "Unknown";
  let os = "Unknown";

  // Order matters — check Edge/Opera before Chrome (they share the
  // Chrome token in their UAs).
  if (ua.includes("Edg/")) browser = "Edge";
  else if (ua.includes("OPR/") || ua.includes("Opera")) browser = "Opera";
  else if (ua.includes("Firefox")) browser = "Firefox";
  else if (ua.includes("Chrome")) browser = "Chrome";
  else if (ua.includes("Safari")) browser = "Safari";

  if (ua.includes("Windows")) os = "Windows";
  else if (ua.includes("iPhone") || ua.includes("iPad")) os = "iOS";
  else if (ua.includes("Mac")) os = "macOS";
  else if (ua.includes("Android")) os = "Android";
  else if (ua.includes("Linux")) os = "Linux";

  return `${browser} on ${os}`;
}

// ---------- Admin lookup (supports email OR username) ----------
// TIMING-ATTACK HARDENING: bcrypt verification takes ~100ms at cost 12.
// Returning early when the account does not exist creates a measurable
// timing oracle that enumerates valid emails/usernames. We therefore run
// one bcrypt comparison against a static dummy hash on the no-account
// path so both paths cost the same. The hash below is bcrypt("timing-equalizer-do-not-match")
// — no real password matches it.
const TIMING_DUMMY_HASH =
  "$2b$12$wgvyu0x2OUiArptdGVc/2OPg7diIkfFvfEwl7EZiwm7Y9t4Rd/kVS";

export async function authenticateAdmin(login: string, password: string) {
  const normalized = login.trim().toLowerCase();
  // Try email first, then username
  const admin = await db.admin.findFirst({
    where: {
      OR: [
        { email: normalized },
        { username: normalized },
      ],
    },
  });
  if (!admin || !admin.isActive) {
    // Equalize the response time with the credential-check path so an
    // attacker cannot distinguish "unknown account" from "wrong password".
    verifyPassword(password, TIMING_DUMMY_HASH);
    return null;
  }
  if (!verifyPassword(password, admin.passwordHash)) return null;

  // Transparent re-hash: if the stored hash uses a lower cost factor than
  // the current standard, replace it with a fresh cost-12 hash now that
  // we know the password is correct. Non-blocking — best-effort.
  if (needsRehash(admin.passwordHash)) {
    db.admin
      .update({
        where: { id: admin.id },
        data: { passwordHash: hashPassword(password) },
      })
      .catch(() => {
        /* non-critical — next login will retry */
      });
  }

  await db.admin.update({
    where: { id: admin.id },
    data: { lastLoginAt: new Date() },
  });

  return admin;
}

// ---------- Session cookie helpers ----------

/**
 * True when the request arrived over TLS — either directly or via
 * the trusted reverse proxy (`X-Forwarded-Proto: https`, which our
 * Caddy gateway sets from the real connection scheme).
 *
 * SECURITY (cookie hardening): auth cookies carry the `Secure` flag
 * in production AND whenever the actual connection is HTTPS (e.g.
 * a preview/production deployment served through an HTTPS gateway
 * while NODE_ENV is still `development`). The browser then refuses
 * to send them over plain HTTP. Plain-HTTP dev (localhost) keeps a
 * non-Secure cookie so login still works out of the box.
 */
export function isHttpsRequest(req: NextRequest): boolean {
  const proto = req.headers
    .get("x-forwarded-proto")
    ?.split(",")
    .map((s) => s.trim().toLowerCase())
    .find(Boolean);
  if (proto) return proto === "https";
  // No proxy header — use Next's own URL scheme (direct access).
  try {
    return req.nextUrl.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Set the session cookie AND persist a session row in the DB.
 * If `remember` is true, the session lasts 30 days; otherwise 1 day.
 */
export async function setSessionCookie(
  res: NextResponse,
  adminId: string,
  opts?: {
    remember?: boolean;
    ipAddress?: string;
    userAgent?: string;
    /** Set when the client connection is HTTPS — forces the Secure
     *  flag even outside production (see isHttpsRequest). */
    secureConnection?: boolean;
  }
): Promise<{ token: string; sessionId: string; expiresAt: Date }> {
  const remember = opts?.remember ?? false;
  const maxAge = remember
    ? SESSION_MAX_AGE_REMEMBER
    : SESSION_MAX_AGE_STANDARD;
  const token = createSessionToken();
  const expiresAt = new Date(Date.now() + maxAge * 1000);
  const userAgent = opts?.userAgent ?? null;
  const deviceName = userAgent ? parseUserAgent(userAgent) : null;

  // SECURITY: store only the HMAC of the token in the DB so a DB-only
  // attacker cannot forge a session cookie. The cookie carries the raw
  // token; lookups hash it first (see getAdminFromRequest / logout).
  const session = await db.adminSession.create({
    data: {
      adminId,
      token: hashToken(token),
      ipAddress: opts?.ipAddress ?? null,
      userAgent,
      deviceName,
      expiresAt,
      isActive: true,
      lastUsedAt: new Date(),
    },
  });

  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure:
      process.env.NODE_ENV === "production" || !!opts?.secureConnection,
    sameSite: "strict",
    path: "/",
    maxAge,
  });

  return { token, sessionId: session.id, expiresAt };
}

/**
 * Set the refresh-token cookie AND persist a RefreshToken row.
 * Refresh tokens are independent of sessions so a client can mint
 * a new session after the short-lived one expires.
 */
export async function setRefreshCookie(
  res: NextResponse,
  adminId: string,
  opts?: { ipAddress?: string; userAgent?: string; secureConnection?: boolean }
): Promise<string> {
  const token = generateRefreshToken();
  // SECURITY: store only the HMAC of the refresh token in the DB so a
  // DB-only attacker cannot mint refresh tokens.
  await db.refreshToken.create({
    data: {
      adminId,
      token: hashToken(token),
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
      isRevoked: false,
      ipAddress: opts?.ipAddress ?? null,
      userAgent: opts?.userAgent ?? null,
    },
  });

  res.cookies.set(REFRESH_COOKIE, token, {
    httpOnly: true,
    secure:
      process.env.NODE_ENV === "production" || !!opts?.secureConnection,
    sameSite: "strict",
    path: "/",
    maxAge: REFRESH_TOKEN_TTL_MS / 1000,
  });

  return token;
}

export function clearSessionCookie(
  res: NextResponse,
  secureConnection?: boolean
): void {
  const secure = process.env.NODE_ENV === "production" || !!secureConnection;
  res.cookies.set(SESSION_COOKIE, "", {
    httpOnly: true,
    secure,
    sameSite: "strict",
    path: "/",
    maxAge: 0,
  });
  res.cookies.set(REFRESH_COOKIE, "", {
    httpOnly: true,
    secure,
    sameSite: "strict",
    path: "/",
    maxAge: 0,
  });
}

// ---------- IP whitelist enforcement (Node.js runtime) ----------
// The middleware can't do this (Edge runtime can't reach Prisma), so
// enforcement lives here in `getAdminFromRequest`. A 60-second
// in-memory cache avoids re-querying the Setting + IpWhitelist tables
// on every authenticated request.
//
// Behavior:
//   - If `ip_whitelist_enabled` is false → allow (cache the negative).
//   - If enabled but the active-IP set is empty → allow (the UI warns
//     the admin; enforcing here would lock everyone out).
//   - If enabled AND the active-IP set is non-empty → the request IP
//     must be in the set. Loopback / "unknown" IPs always pass so dev
//     probes and health checks keep working.
//
// On a cache miss we re-fetch. Mutations in /api/admin/ip-whitelist/**
// call `invalidateIpWhitelistCache()` so changes take effect immediately.

export class IpBlockedError extends Error {
  readonly ip: string;
  constructor(ip: string) {
    super("IP_BLOCKED");
    this.name = "IpBlockedError";
    this.ip = ip;
  }
}

interface IpWhitelistCacheEntry {
  enabled: boolean;
  ips: Set<string>;
  expiresAt: number;
}

let ipWhitelistCache: IpWhitelistCacheEntry = {
  enabled: false,
  ips: new Set<string>(),
  expiresAt: 0,
};

const IP_WHITELIST_CACHE_TTL_MS = 60_000; // 60 seconds

// Loopback / undeterminable IPs always pass — otherwise dev probes,
// health checks, and `next dev` (where req.ip is often absent) would
// be locked out the moment the whitelist is enabled.
//
// SECURITY: "unknown" is NOT in this set. If `getClientIP` cannot
// determine the request IP (e.g. the request bypassed the trusted
// proxy and the runtime didn't set `req.ip`), the IP whitelist treats
// it as untrusted. This closes a bypass where a malformed
// `X-Forwarded-For` header forced `getClientIP` to return "unknown",
// which would then sail past the whitelist. Genuine loopback traffic
// is explicitly enumerated below.
const IP_BYPASS = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);

async function refreshIpWhitelistCache(): Promise<IpWhitelistCacheEntry> {
  const now = Date.now();
  if (ipWhitelistCache.expiresAt > now) {
    return ipWhitelistCache;
  }
  try {
    const [settingRow, ipRows] = await Promise.all([
      db.setting.findUnique({ where: { key: "ip_whitelist_enabled" } }),
      db.ipWhitelist.findMany({
        where: { isActive: true },
        select: { ipAddress: true },
      }),
    ]);
    const enabled = settingRow?.value === "true";
    const ips = new Set<string>();
    for (const row of ipRows) ips.add(row.ipAddress);
    ipWhitelistCache = { enabled, ips, expiresAt: now + IP_WHITELIST_CACHE_TTL_MS };
  } catch {
    // DB error → fail OPEN (don't lock everyone out because the DB is
    // briefly unreachable). The cache stays at its last known value.
    ipWhitelistCache = {
      enabled: ipWhitelistCache.enabled,
      ips: ipWhitelistCache.ips,
      expiresAt: now + IP_WHITELIST_CACHE_TTL_MS,
    };
  }
  return ipWhitelistCache;
}

/**
 * Force the next request to re-fetch the whitelist from the DB.
 * Called by /api/admin/ip-whitelist/** after every mutation so the
 * change takes effect immediately (no 60s lag).
 */
export function invalidateIpWhitelistCache(): void {
  ipWhitelistCache = {
    enabled: ipWhitelistCache.enabled,
    ips: ipWhitelistCache.ips,
    expiresAt: 0,
  };
}

/**
 * Check whether the request IP is allowed under the current whitelist
 * configuration. Throws `IpBlockedError` if the whitelist is enabled,
 * non-empty, and the request IP is not in the active set.
 */
async function enforceIpWhitelist(req: NextRequest): Promise<void> {
  const cache = await refreshIpWhitelistCache();
  if (!cache.enabled) return;
  if (cache.ips.size === 0) return; // fail-open: avoid lockout
  const ip = getClientIP(req);
  if (IP_BYPASS.has(ip)) return;
  // Also accept the IPv6-mapped form of any whitelisted IPv4.
  if (cache.ips.has(ip)) return;
  if (ip.startsWith("::ffff:") && cache.ips.has(ip.replace(/^::ffff:/, ""))) return;
  throw new IpBlockedError(ip);
}

// ---------- Admin retrieval from request ----------
/**
 * Look up the admin attached to a request. Touches the session's
 * `lastUsedAt` (throttled to once per 5 minutes) so the sessions list
 * reflects real activity without write-per-read amplification on SQLite.
 * Returns null if the cookie is missing, the session is unknown /
 * expired / revoked, or the admin is inactive.
 *
 * The returned object includes `roles` (role names) and
 * `permissions` (effective permission set) so handlers can do
 * RBAC checks without a second DB round-trip.
 */
const LAST_USED_AT_THROTTLE_MS = 5 * 60 * 1000; // 5 minutes

export async function getAdminFromRequest(req: NextRequest) {
  // Generic admin-API rate ceiling — Defense-in-Depth applied at the TRUE
  // shared auth chokepoint so EVERY admin route is bounded, including the
  // ~35 endpoints that authenticate via requirePermission /
  // requireAnyPermission / direct getAdminFromRequest calls (previously
  // only requireAdmin throttled them):
  //   - per-IP (runs BEFORE the session lookup): stops unauthenticated
  //     hammering / session-token brute-forcing through any admin path.
  //   - per-admin (post-auth): stops a compromised low-priv account from
  //     scraping at full speed.
  // 300/min per IP and 240/min per admin are far above any real UI usage
  // (a panel page fires 1-3 requests) yet block scripted abuse.
  const ipCeiling = checkRateLimit(`admin:gate-ip:${getClientIP(req)}`, {
    windowMs: 60_000,
    max: ADMIN_GATE_IP_MAX,
  });
  if (!ipCeiling.allowed) {
    logSecurity("ADMIN_GATE_RATE_LIMIT", {
      path: req.nextUrl?.pathname,
      method: req.method,
      scope: "ip",
    });
    throw new AdminGateRateLimitError("ip");
  }

  const token = req.cookies.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  try {
    // Hash the cookie token before lookup — the DB stores only the HMAC.
    const tokenHash = hashToken(token);
    const session = await db.adminSession.findUnique({
      where: { token: tokenHash },
      select: {
        id: true,
        adminId: true,
        isActive: true,
        expiresAt: true,
        lastUsedAt: true,
      },
    });

    if (!session || !session.isActive) return null;
    if (session.expiresAt.getTime() < Date.now()) return null;

    // Look up the admin via the session row (the token no longer carries
    // the adminId, so we trust the DB record).
    // NOTE: passwordHash is included for the SERVER-SIDE default-password
    // rotation gate (isUsingDefaultPassword — see requireAdmin). It is
    // never serialized into any API response: every route builds its own
    // curated response object (verified — no `...admin` spreads).
    const admin = await db.admin.findUnique({
      where: { id: session.adminId },
      select: {
        id: true,
        username: true,
        nameAr: true,
        nameEn: true,
        title: true,
        titleEn: true,
        address: true,
        dateOfBirth: true,
        gender: true,
        phone: true,
        email: true,
        photo: true,
        isActive: true,
        passwordHash: true,
      },
    });
    if (!admin || !admin.isActive) return null;

    // ---------- IP whitelist enforcement ----------
    // Done AFTER the admin is confirmed valid (so an unauthenticated
    // request still gets 401, not 403 IP_BLOCKED — avoids leaking
    // information about the auth state). Throws IpBlockedError if the
    // request IP is not in the active whitelist.
    await enforceIpWhitelist(req);

    // ---------- Integrity gate ----------
    // Refuse to authenticate if the system integrity is compromised.
    // This is the AUTH-LAYER lockdown gate (the DB layer has its own
    // gate in db.ts). Looks like a stale session to the caller (401)
    // so an attacker probing the system doesn't learn the real reason.
    if (!isIntact()) return null;

    // Touch lastUsedAt — but only if it hasn't been touched in the last
    // 5 minutes. This avoids a write-per-read on every authenticated
    // request (SQLite's single-writer lock makes that a real bottleneck).
    const now = Date.now();
    if (!session.lastUsedAt || now - session.lastUsedAt.getTime() > LAST_USED_AT_THROTTLE_MS) {
      db.adminSession
        .update({
          where: { id: session.id },
          data: { lastUsedAt: new Date() },
        })
        .catch(() => {
          /* ignore — non-critical */
        });
    }

    // Generic per-admin ceiling (post-auth — bounded per admin id).
    const adminCeiling = checkRateLimit(`admin:gate-id:${admin.id}`, {
      windowMs: 60_000,
      max: ADMIN_GATE_ADMIN_MAX,
    });
    if (!adminCeiling.allowed) {
      logSecurity("ADMIN_GATE_RATE_LIMIT", {
        path: req.nextUrl?.pathname,
        method: req.method,
        scope: "admin",
        adminId: admin.id,
      });
      throw new AdminGateRateLimitError("admin");
    }

    const [roles, permissions] = await Promise.all([
      getAdminRoleNames(admin.id),
      getAdminPermissions(admin.id),
    ]);

    return {
      ...admin,
      sessionId: session.id,
      roles,
      permissions: Array.from(permissions),
    };
  } catch (err) {
    // Re-throw IP-blocked / rate-limited so callers can surface the
    // proper 403 / 429 instead of a misleading 401.
    if (err instanceof IpBlockedError) throw err;
    if (err instanceof AdminGateRateLimitError) throw err;
    return null;
  }
}

// ---------- Auth + permission helpers ----------

/** 403 response for IP-whitelist violations. Surfaces the blocked IP so
 * the admin UI can show a helpful message. */
function ipBlockedResponse(ip: string) {
  return NextResponse.json(
    {
      error: "Your IP address is not in the admin whitelist.",
      code: "IP_BLOCKED",
      ip,
    },
    { status: 403 }
  );
}

// Generic admin-API rate ceiling — Defense-in-Depth applied at the
// shared auth chokepoint so EVERY admin route (even ones that forget
// a route-local limiter) is bounded:
//   - per-IP (pre-auth): stops unauthenticated hammering / session
//     token brute-forcing through the shared gate.
//   - per-admin (post-auth): stops a compromised low-priv account
//     from scraping at full speed.
// 300/min per IP and 240/min per admin are far above any real UI
// usage (a panel page fires 1-3 requests) yet block scripted abuse.
// NOTE (moved): both ceilings now run inside `getAdminFromRequest` —
// the one chokepoint EVERY auth path shares — so requirePermission /
// requireAnyPermission / direct getAdminFromRequest callers are
// throttled too. requireAdmin keeps only its pre-auth responsibilities.
const ADMIN_GATE_IP_MAX = 300;
const ADMIN_GATE_ADMIN_MAX = 240;

function adminGateResponse(retryAfter: number): NextResponse {
  return NextResponse.json(
    { error: "Too many requests. Please try again later." },
    { status: 429, headers: { "Retry-After": String(retryAfter) } }
  );
}

/** Thrown by getAdminFromRequest when the generic admin gate trips.
 * Callers map it to a 429 via adminGateResponseFor(). */
export class AdminGateRateLimitError extends Error {
  readonly scope: "ip" | "admin";
  constructor(scope: "ip" | "admin") {
    super("ADMIN_GATE_RATE_LIMIT");
    this.name = "AdminGateRateLimitError";
    this.scope = scope;
  }
}

/** 429 response for the generic admin-gate limiter. */
export function adminGateResponseFor(err: AdminGateRateLimitError): NextResponse {
  return adminGateResponse(err.scope === "ip" ? 60 : 60);
}

// ---------- Default-password rotation gate (server-enforced) ----------
// Seed accounts ship with the KNOWN password "admin123". The PIN has a
// server-side MUST_CHANGE gate (requirePinVerified); the password now has
// the same one: while the hash still verifies against the default, every
// admin API call outside the exempt auth paths returns
// 403 { code: "PASSWORD_MUST_CHANGE" }. This closes the "operator never
// rotated the seeded password" takeover path — a default-password admin
// retains NO data access until the password is rotated.
export const DEFAULT_ADMIN_PASSWORD = "admin123";

// bcrypt verify is expensive (~100ms at cost 12) — cache the result per
// password-hash so each unique hash is verified at most once per process.
// Keyed by hash (not adminId): a password change naturally produces a
// cache miss and re-verification, so enforcement is immediate.
const defaultPasswordCache = new Map<string, boolean>();

export function isUsingDefaultPassword(passwordHash: string): boolean {
  const cached = defaultPasswordCache.get(passwordHash);
  if (cached !== undefined) return cached;
  const isDefault = verifyPassword(DEFAULT_ADMIN_PASSWORD, passwordHash);
  // Bound the cache (defensive — one entry per unique hash in use).
  if (defaultPasswordCache.size > 256) defaultPasswordCache.clear();
  defaultPasswordCache.set(passwordHash, isDefault);
  return isDefault;
}

// Endpoints that must stay reachable while the default password is still
// in effect: the auth-management endpoints (login/logout/refresh/me/
// change-password all live under /api/admin/auth/*) and verify-pin (the
// change-password dialog performs a PIN check — without this exemption
// the rotation flow would deadlock against its own gate).
const PASSWORD_ROTATION_EXEMPT_PATHS = [
  "/api/admin/auth/",
  "/api/admin/verify-pin",
];

function isPasswordRotationExempt(pathname: string): boolean {
  return PASSWORD_ROTATION_EXEMPT_PATHS.some(
    (p) => pathname === p || pathname.startsWith(p + "/")
  );
}

function passwordRotationResponse(): NextResponse {
  return NextResponse.json(
    {
      error: "You must change the default password before continuing",
      code: "PASSWORD_MUST_CHANGE",
    },
    { status: 403 }
  );
}

function enforcePasswordRotation(
  req: NextRequest,
  admin: { id: string; passwordHash: string }
): NextResponse | null {
  const pathname = req.nextUrl?.pathname || "";
  if (isPasswordRotationExempt(pathname)) return null;
  if (!isUsingDefaultPassword(admin.passwordHash)) return null;
  logSecurity("DEFAULT_PASSWORD_BLOCK", {
    path: pathname,
    method: req.method,
    adminId: admin.id,
  });
  return passwordRotationResponse();
}

/**
 * Shared gate for routes that authenticate via `getAdminFromRequest`
 * DIRECTLY (bypassing requireAdmin/requirePermission, where the same
 * check already runs). Insert right after the admin-null check:
 *
 *   const block = blockDefaultPasswordAdmin(admin);
 *   if (block) return block;
 *
 * Closes the "default-password admin still manages sessions / admins
 * / IP whitelist / 2FA / PIN" paths — everything except the exempt
 * auth-management endpoints refuses until the password is rotated.
 */
export function blockDefaultPasswordAdmin(
  admin: { passwordHash?: string } | null
): NextResponse | null {
  if (!admin?.passwordHash) return null;
  if (!isUsingDefaultPassword(admin.passwordHash)) return null;
  return passwordRotationResponse();
}

// Shared try/catch wrapper: map IpBlockedError / AdminGateRateLimitError
// thrown by getAdminFromRequest to their proper HTTP responses.
function adminFromRequestError(err: unknown): NextResponse | null {
  if (err instanceof IpBlockedError) return ipBlockedResponse(err.ip);
  if (err instanceof AdminGateRateLimitError) return adminGateResponseFor(err);
  return null;
}

export async function requireAdmin(req: NextRequest) {
  // CSRF defense-in-depth: reject cross-origin state-changing requests.
  // SameSite=Strict cookies block most CSRF, but older browsers + subdomain
  // attacks can bypass it. Same-origin requests from the admin UI pass this
  // check transparently — no contract change.
  if (req.method !== "GET" && req.method !== "HEAD") {
    const csrf = csrfCheck(req);
    if (csrf) return { admin: null as null, response: csrf };
  }

  let admin;
  try {
    admin = await getAdminFromRequest(req);
  } catch (err) {
    const mapped = adminFromRequestError(err);
    if (mapped) return { admin: null as null, response: mapped };
    throw err;
  }
  if (!admin) {
    return {
      admin: null as null,
      response: NextResponse.json(
        { error: "Unauthorized", code: "UNAUTHORIZED" },
        { status: 401 }
      ),
    };
  }

  // SECURITY: default-password rotation gate (see enforcePasswordRotation).
  const rotationBlock = enforcePasswordRotation(req, admin);
  if (rotationBlock) {
    return { admin: null as null, response: rotationBlock };
  }

  return { admin, response: null as null };
}

/**
 * Check auth + a single permission. Returns either `{ admin, response: null }`
 * on success or `{ admin: null, response }` on failure (401 or 403).
 */
export async function requirePermission(
  req: NextRequest,
  permission: string
) {
  // CSRF defense-in-depth (see requireAdmin).
  if (req.method !== "GET" && req.method !== "HEAD") {
    const csrf = csrfCheck(req);
    if (csrf) return { admin: null as null, response: csrf };
  }
  let admin;
  try {
    admin = await getAdminFromRequest(req);
  } catch (err) {
    const mapped = adminFromRequestError(err);
    if (mapped) return { admin: null as null, response: mapped };
    throw err;
  }
  if (!admin) {
    return {
      admin: null as null,
      response: NextResponse.json(
        { error: "Unauthorized", code: "UNAUTHORIZED" },
        { status: 401 }
      ),
    };
  }
  // SECURITY: default-password rotation gate (see enforcePasswordRotation).
  const rotationBlock = enforcePasswordRotation(req, admin);
  if (rotationBlock) {
    return { admin: null as null, response: rotationBlock };
  }
  const allowed = await hasPermission(admin.id, permission);
  if (!allowed) {
    // Security event: an authenticated admin attempted an operation
    // their role does not grant (RBAC boundary hit).
    logSecurity("AUTHZ_DENIED", {
      path: req.nextUrl?.pathname,
      method: req.method,
      permission,
      adminId: admin.id,
    });
    return {
      admin: null as null,
      response: NextResponse.json(
        {
          error: "Forbidden",
          code: "FORBIDDEN",
          required: permission,
        },
        { status: 403 }
      ),
    };
  }
  return { admin, response: null as null };
}

/**
 * Check auth + ANY of the given permissions.
 */
export async function requireAnyPermission(
  req: NextRequest,
  permissions: string[]
) {
  // CSRF defense-in-depth (see requireAdmin).
  if (req.method !== "GET" && req.method !== "HEAD") {
    const csrf = csrfCheck(req);
    if (csrf) return { admin: null as null, response: csrf };
  }
  let admin;
  try {
    admin = await getAdminFromRequest(req);
  } catch (err) {
    const mapped = adminFromRequestError(err);
    if (mapped) return { admin: null as null, response: mapped };
    throw err;
  }
  if (!admin) {
    return {
      admin: null as null,
      response: NextResponse.json(
        { error: "Unauthorized", code: "UNAUTHORIZED" },
        { status: 401 }
      ),
    };
  }
  // SECURITY: default-password rotation gate (see enforcePasswordRotation).
  const rotationBlock = enforcePasswordRotation(req, admin);
  if (rotationBlock) {
    return { admin: null as null, response: rotationBlock };
  }
  const allowed = await hasAnyPermission(admin.id, permissions);
  if (!allowed) {
    return {
      admin: null as null,
      response: NextResponse.json(
        { error: "Forbidden", code: "FORBIDDEN" },
        { status: 403 }
      ),
    };
  }
  return { admin, response: null as null };
}

/**
 * Backward-compat helper for routes that previously checked
 * `admin.role === "SUPER_ADMIN"`. Now resolves through the RBAC
 * system — admins with the `system_admin` role pass.
 */
export async function requireSuperAdmin(req: NextRequest) {
  // CSRF defense-in-depth (see requireAdmin).
  if (req.method !== "GET" && req.method !== "HEAD") {
    const csrf = csrfCheck(req);
    if (csrf) return { admin: null as null, response: csrf };
  }
  const result = await requireAdmin(req);
  if (result.response) return result;
  const ok = await isSystemAdmin(result.admin!.id);
  if (!ok) {
    return {
      admin: null as null,
      response: NextResponse.json(
        { error: "Forbidden — system admin only", code: "FORBIDDEN" },
        { status: 403 }
      ),
    };
  }
  return result;
}

// Re-export the cache invalidator so callers don't have to import
// from "@/lib/rbac" separately when they're already importing auth.
export { invalidatePermissionCache };
