// ============================================================
// Account verification lock — SHARED cross-route lockout store
// ------------------------------------------------------------
// AUDIT FIX (A2): verify-pin, change-pin and 2fa-verify-login each
// kept their OWN in-memory lockout Map. An attacker with a stolen
// cookie / temp token could grind each route independently —
// 5 failures per route × 3 routes = 15 guesses before every route
// is locked. This module replaces the three per-route Maps with
// ONE shared store keyed by admin id: failures accumulate ACROSS
// routes (5 consecutive failures anywhere → 15-minute lock
// everywhere), and any SUCCESS on any of the three routes resets
// the counter.
//
// Semantics (identical to the previous per-route locks):
//   • 5 consecutive failures → 15-minute lock (429 + Retry-After).
//   • A real lock that has EXPIRED is dropped so the counter
//     restarts fresh; counting entries (lockedUntil === 0) survive
//     so consecutive failures actually accumulate.
//   • Success on any protected route clears the account's state.
//
// The Map is globalThis-guarded so dev hot-reloads never lose the
// lock state (module-level Maps silently reset on reload — a locked
// attacker would be un-locked by every code save in development).
// Bounded growth: entries are keyed by admin id (small, real set),
// and expired entries are swept opportunistically once the store
// passes the ceiling. Multi-instance deployments should swap the
// Map for Redis SETEX semantics (documented in DEPLOYMENT-GUIDE).
// ============================================================

interface VerifLockState {
  /** Consecutive failures since the last success (or expired lock). */
  failCount: number;
  /** 0 = counting (not locked); >0 = real lock expiry timestamp. */
  lockedUntil: number;
}

const VERIF_LOCK_MAX_FAILS = 5;
const VERIF_LOCK_MS = 15 * 60_000;
// Hard ceiling — far above any real admin count; only a key-diversity
// style attack could push past it, and sweeping then keeps memory flat.
const MAX_ENTRIES = 10_000;

const storeGlobal = globalThis as unknown as {
  __BA_VERIF_LOCKS__?: Map<string, VerifLockState>;
};
const locks: Map<string, VerifLockState> =
  storeGlobal.__BA_VERIF_LOCKS__ ?? new Map();
storeGlobal.__BA_VERIF_LOCKS__ = locks;

export interface VerifLockStatus {
  /** True while a real lock is active — the caller must 429. */
  locked: boolean;
  /** Seconds until the lock lifts (≥1 when locked, 0 otherwise). */
  retryAfterSec: number;
}

/**
 * Pre-attempt gate. Call AFTER identifying the admin, BEFORE
 * verifying the credential. Mirrors the previous per-route check
 * blocks exactly (including the expired-lock reset subtlety).
 */
export function checkAccountVerifLock(adminId: string): VerifLockStatus {
  const lock = locks.get(adminId);
  if (!lock) return { locked: false, retryAfterSec: 0 };
  if (lock.lockedUntil > Date.now()) {
    return {
      locked: true,
      retryAfterSec: Math.max(
        1,
        Math.ceil((lock.lockedUntil - Date.now()) / 1000)
      ),
    };
  }
  // Only EXPIRED real locks are cleared — counting entries
  // (lockedUntil === 0) must survive so consecutive failures
  // actually accumulate.
  if (lock.lockedUntil > 0) locks.delete(adminId);
  return { locked: false, retryAfterSec: 0 };
}

/**
 * Record one failed verification attempt. Returns whether THIS
 * failure triggered the lock (so the caller logs its own
 * SECURITY_EVENT exactly once, at lock-creation time).
 */
export function recordAccountVerifFailure(adminId: string): {
  locked: boolean;
  retryAfterSec: number;
} {
  const lock = locks.get(adminId) ?? { failCount: 0, lockedUntil: 0 };
  lock.failCount += 1;
  let locked = false;
  if (lock.failCount >= VERIF_LOCK_MAX_FAILS) {
    lock.lockedUntil = Date.now() + VERIF_LOCK_MS;
    lock.failCount = 0;
    locked = true;
  }
  locks.set(adminId, lock);

  // Bounded growth: sweep expired entries once past the ceiling.
  if (locks.size > MAX_ENTRIES) {
    const now = Date.now();
    for (const [id, state] of locks) {
      // Drop real locks that expired; keep counting entries only
      // while they are plausibly recent (lockedUntil === 0 with no
      // timestamp can't expire — cap via size after the sweep below).
      if (state.lockedUntil > 0 && state.lockedUntil <= now) {
        locks.delete(id);
      }
    }
    // Still over the ceiling (pathological key diversity): drop the
    // oldest counting entries — the lockout state is best-effort
    // memory, never a source of truth.
    if (locks.size > MAX_ENTRIES) {
      const overflow = locks.size - MAX_ENTRIES;
      let dropped = 0;
      for (const id of locks.keys()) {
        if (dropped++ >= overflow) break;
        locks.delete(id);
      }
    }
  }

  return {
    locked,
    retryAfterSec: locked ? Math.ceil(VERIF_LOCK_MS / 1000) : 0,
  };
}

/**
 * Clear the account's failure state — call on any SUCCESSFUL
 * verification on any of the protected routes.
 */
export function clearAccountVerifLock(adminId: string): void {
  locks.delete(adminId);
}

/** Shared policy constants (re-exported for route docs/logging). */
export const ACCOUNT_VERIF_LOCK_POLICY = {
  maxFails: VERIF_LOCK_MAX_FAILS,
  lockMs: VERIF_LOCK_MS,
} as const;
