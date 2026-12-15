import { randomBytes, createHash, timingSafeEqual } from "crypto";

// ============================================================
// 2FA pending-login temp-token store
// ------------------------------------------------------------
// When an admin with 2FA enabled logs in successfully (password
// verified), the login route issues a short-lived temp token that
// lets the client call /api/admin/2fa/verify-login to submit the
// 6-digit TOTP code (or 8-digit backup code) — without setting the
// session cookie yet.
//
// SECURITY (v15): the temp token is now BOUND to the issuing IP +
// User-Agent hash. A temp token intercepted by an attacker from a
// different network position can no longer be used to complete the
// login — verify-login rejects it with "Session expired" (same
// opaque message as a real expiry, so the attacker learns nothing
// about WHY the token was rejected).
//
// In-memory, single-process — fine for a single-node deployment.
// TTL = 5 minutes.
// ============================================================

export interface PendingTwoFactor {
  adminId: string;
  email: string;
  expiresAt: number;
  // SECURITY (v15): binding the temp token to the issuing IP + UA
  // hash prevents an intercepted temp token from being used to
  // complete the login from a different network position. The
  // binding is a SHA-256 hash (not the raw IP/UA — even an
  // attacker who reads the in-memory store can't recover them).
  ipHash: string;
  uaHash: string;
}

const TEMP_TTL_MS = 5 * 60 * 1000;
const pendingStore = new Map<string, PendingTwoFactor>();

// Fixed salt for the binding hashes — stable across hot-reloads so
// the verify-login check matches the login-route issuance. Not a
// secret (the binding value is the security control, not the salt).
const BINDING_SALT = "balad-alkheir-2fa-binding-v1";

function cleanupPending(): void {
  const now = Date.now();
  for (const [k, v] of pendingStore.entries()) {
    if (v.expiresAt < now) pendingStore.delete(k);
  }
}

/**
 * Hash an IP / UA pair for the temp-token binding. Uses SHA-256 with
 * a fixed salt so the hashes are stable within a single process run
 * (and across hot-reloads). The hash is one-way — even if the
 * in-memory store is dumped, the IP/UA can't be recovered.
 */
function hashBinding(
  ip: string,
  userAgent: string
): { ipHash: string; uaHash: string } {
  const ipHash = createHash("sha256").update(BINDING_SALT + ":" + ip).digest("hex");
  const uaHash = createHash("sha256").update(BINDING_SALT + ":" + userAgent).digest("hex");
  return { ipHash, uaHash };
}

/** Constant-time hex-string comparison (length-safe + timing-safe). */
function timingSafeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  try {
    const ba = Buffer.from(a, "hex");
    const bb = Buffer.from(b, "hex");
    if (ba.length !== bb.length) return false;
    return timingSafeEqual(ba, bb);
  } catch {
    return false;
  }
}

export function issueTwoFactorTempToken(
  adminId: string,
  email: string,
  ip: string,
  userAgent: string
): string {
  cleanupPending();
  const token = randomBytes(24).toString("hex");
  const { ipHash, uaHash } = hashBinding(ip, userAgent);
  pendingStore.set(token, {
    adminId,
    email,
    expiresAt: Date.now() + TEMP_TTL_MS,
    ipHash,
    uaHash,
  });
  return token;
}

/**
 * Consume (peek) a temp token. SECURITY (v15): the caller passes the
 * CURRENT request's IP + UA; this function verifies they match the
 * issuing IP + UA before returning the entry. A mismatch returns
 * null (same as an expired/missing token — opaque to the caller so
 * the attacker learns nothing).
 */
export function consumeTwoFactorTempToken(
  token: string,
  ip: string,
  userAgent: string
): PendingTwoFactor | null {
  cleanupPending();
  const entry = pendingStore.get(token);
  if (!entry) return null;
  if (entry.expiresAt < Date.now()) {
    pendingStore.delete(token);
    return null;
  }
  // SECURITY (v15): verify the binding. A temp token issued from IP A
  // must be used from IP A; ditto for the User-Agent. Mismatch = reject
  // (opaque — the caller treats it as "expired", the attacker can't
  // distinguish a binding failure from a real expiry).
  const { ipHash, uaHash } = hashBinding(ip, userAgent);
  if (
    !timingSafeHexEqual(entry.ipHash, ipHash) ||
    !timingSafeHexEqual(entry.uaHash, uaHash)
  ) {
    // Don't delete the token here — a legitimate admin whose IP
    // changed mid-session (mobile network handoff) gets a clear
    // "session expired" prompt and can re-login. An attacker whose
    // IP never matched keeps an unusable token that expires in 5 min.
    return null;
  }
  // Don't delete yet — caller may need to look it up again on a failed
  // attempt (so the user can retry with another code without re-logging-in).
  // The token is removed on success in the verify-login route.
  return entry;
}

export function revokeTwoFactorTempToken(token: string): void {
  pendingStore.delete(token);
}
