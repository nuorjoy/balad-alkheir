// ============================================================
// Rate limiting — encapsulated, fallback-safe, Redis/KV-ready
// ------------------------------------------------------------
// ARCHITECTURE (refactor of the raw Map in security.ts):
//   • `RateLimitStore` — pluggable backend interface. `hit()` adds
//     one event to the bucket and reports the verdict. A Redis /

//     Upstash KV / Vercel KV adapter only needs to implement this
//     single method (INCR + EXPIRE semantics) and register itself
//     via `setRateLimitStore()` — every call site in the codebase
//     switches backends with zero code changes.
//   • `MemoryRateLimitStore` — the default backend. FALLBACK-SAFE:
//     if a registered external store throws (network blip, cold
//     connection), the engine automatically degrades to memory so
//     rate limiting can never fail OPEN.
//   • PREDICTABLE TTL — the old store only cleaned up
//     opportunistically ("when size > 1000, iterate everything"),
//     which meant: (a) a key-diversity attack (random spoofed
//     buckets) grew the Map unboundedly between triggers, and
//     (b) entry lifetimes were nondeterministic. The new store
//     runs a fixed SWEEP interval (60s, timer unref'd so it never
//     keeps the process alive) that deletes every expired bucket,
//     plus a hard MAX_ENTRIES ceiling that force-evicts the
//     soonest-to-expire buckets when under memory pressure.
//     Guarantees: every bucket lives at most windowMs + 60s, and
//     memory is bounded by MAX_ENTRIES.
//   • `checkRateLimit(key, {windowMs, max})` — the stable public
//     API every route already calls (re-exported by lib/security).
// ============================================================

export interface RateLimitOptions {
  windowMs: number;
  max: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
}

export interface RateLimitStore {
  /** Backend name for logs ("memory" | "redis" | "kv" | …). */
  readonly backend: string;
  /**
   * Register one event for the key inside its fixed window and
   * report the verdict. Implementations MUST be crash-safe: a
   * throw is caught by the engine and answered from memory.
   */
  hit(key: string, windowMs: number, max: number): RateLimitResult;
  /** Optional: called periodically so external stores can GC. */
  sweep?(): void;
}

// ---------- Violation logging (injected, cycle-free) ----------
type ViolationLogger = (
  key: string,
  windowMs: number,
  max: number,
  backend: string
) => void;
let violationLogger: ViolationLogger | null = null;

/**
 * Install the structured security-event logger for rate-limit
 * violations (wired from lib/security to avoid a module cycle).
 */
export function setRateLimitViolationLogger(logger: ViolationLogger): void {
  violationLogger = logger;
}

// ---------- Memory store (default + fallback) ----------

interface MemoryEntry {
  count: number;
  resetTime: number;
}

const MAX_ENTRIES = 50_000;
const SWEEP_INTERVAL_MS = 60_000;

export class MemoryRateLimitStore implements RateLimitStore {
  readonly backend = "memory";
  private buckets = new Map<string, MemoryEntry>();
  /** Set by the engine — fires once per bucket-window overflow. */
  reportViolation?: (key: string, windowMs: number, max: number) => void;

  constructor() {
    // PREDICTABLE TTL: periodic sweep of expired buckets. The timer
    // is unref'd where supported so it never keeps the Node event
    // loop (or bun's) alive on shutdown.
    const timer = setInterval(() => this.sweep(), SWEEP_INTERVAL_MS);
    if (typeof timer === "object" && timer && "unref" in timer) {
      (timer as { unref: () => void }).unref();
    }
  }

  hit(key: string, windowMs: number, max: number): RateLimitResult {
    const now = Date.now();
    let entry = this.buckets.get(key);
    if (!entry || now > entry.resetTime) {
      entry = { count: 1, resetTime: now + windowMs };
      this.buckets.set(key, entry);
      this.enforceCeiling();
      return { allowed: true, remaining: max - 1 };
    }
    entry.count++;
    if (entry.count > max) {
      // Report the violation exactly ONCE per bucket-window overflow
      // (the first blocked hit) — the injected logger must not be
      // flooded on every subsequent blocked request.
      if (entry.count === max + 1) this.reportViolation?.(key, windowMs, max);
      return { allowed: false, remaining: 0 };
    }
    return { allowed: true, remaining: max - entry.count };
  }

  sweep(): void {
    const now = Date.now();
    for (const [k, entry] of this.buckets) {
      if (now > entry.resetTime) this.buckets.delete(k);
    }
  }

  /** Hard memory ceiling — evict soonest-to-expire buckets. */
  private enforceCeiling(): void {
    if (this.buckets.size <= MAX_ENTRIES) return;
    this.sweep();
    if (this.buckets.size <= MAX_ENTRIES) return;
    const entries = Array.from(this.buckets.entries()).sort(
      (a, b) => a[1].resetTime - b[1].resetTime
    );
    const overflow = this.buckets.size - MAX_ENTRIES;
    for (let i = 0; i < overflow; i++) {
      this.buckets.delete(entries[i][0]);
    }
  }

  /** Test/introspection helper. */
  get size(): number {
    return this.buckets.size;
  }
}

// ---------- Store registry (memory default + safe fallback) ----------

const memoryStore = new MemoryRateLimitStore();
let externalStore: RateLimitStore | null = null;

// Keep the sweep-timer handle so re-registering a store never leaks a
// previous interval (previously each setRateLimitStore call armed a NEW
// timer without clearing the old one).
let externalSweepTimer: ReturnType<typeof setInterval> | null = null;

/**
 * Register an external rate-limit store (Redis / KV). Pass null to
 * return to the in-memory backend. FALLBACK-SAFE: if the external
 * store throws on any call, the engine permanently degrades to the
 * memory store for the remainder of the process (and logs it once)
 * — rate limiting never fails open.
 */
export function setRateLimitStore(store: RateLimitStore | null): void {
  externalStore = store;
  if (externalSweepTimer) {
    clearInterval(externalSweepTimer);
    externalSweepTimer = null;
  }
  if (store && store.sweep) {
    externalSweepTimer = setInterval(() => {
      try {
        store.sweep?.();
      } catch {
        /* external GC is best-effort */
      }
    }, SWEEP_INTERVAL_MS);
    if (typeof externalSweepTimer === "object" && externalSweepTimer && "unref" in externalSweepTimer) {
      (externalSweepTimer as { unref: () => void }).unref();
    }
  }
}

/** Currently active backend name (observability). */
export function rateLimitBackend(): string {
  return externalStore?.backend ?? memoryStore.backend;
}

let degradedToMemory = false;

/**
 * Check rate limit for a given key (usually IP).
 * Returns { allowed, remaining }.
 */
export function checkRateLimit(
  key: string,
  { windowMs, max }: RateLimitOptions
): RateLimitResult {
  if (externalStore && !degradedToMemory) {
    try {
      // External stores handle their own once-per-overflow logging
      // semantics (the Redis INCR count naturally provides it).
      return externalStore.hit(key, windowMs, max);
    } catch (err) {
      // Fallback-safe: a failing external store degrades to memory.
      degradedToMemory = true;
      externalStore = null;
      console.error(
        JSON.stringify({
          level: "error",
          scope: "rate-limit",
          message: "external store failed — degraded to memory",
          detail: err instanceof Error ? err.message : String(err),
          at: new Date().toISOString(),
        })
      );
    }
  }
  memoryStore.reportViolation = (k, w, m) =>
    violationLogger?.(k, w, m, memoryStore.backend);
  const result = memoryStore.hit(key, windowMs, max);
  return result;
}
