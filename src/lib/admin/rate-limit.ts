import { NextRequest, NextResponse } from "next/server";
import { getClientIP } from "@/lib/security";
import { checkRateLimit } from "./rate-limit-store";

// ============================================================
// Admin rate-limit helpers — thin, cycle-free re-export layer.
// The engine (pluggable stores, predictable TTL, Redis/KV hooks,
// fallback-safe memory) lives in ./rate-limit-store.ts; lib/security
// re-exports checkRateLimit from the same engine so every existing
// import keeps working unchanged.
// ============================================================

export {
  checkRateLimit,
  setRateLimitStore,
  setRateLimitViolationLogger,
  rateLimitBackend,
  MemoryRateLimitStore,
} from "./rate-limit-store";
export type {
  RateLimitOptions,
  RateLimitResult,
  RateLimitStore,
} from "./rate-limit-store";

// ---------- Admin route helper (unchanged public API) ----------

/**
 * Rate limiting middleware helper for admin API routes.
 * Usage at the top of any handler:
 *   const rl = adminRateLimit(req, "media", 30);
 *   if (rl) return rl;
 */
export function adminRateLimit(
  req: NextRequest,
  module: string,
  max = 30
): NextResponse | null {
  const ip = getClientIP(req);
  const { allowed } = checkRateLimit(`admin:${module}:${ip}`, {
    windowMs: 60_000,
    max,
  });
  if (!allowed) {
    return NextResponse.json(
      { error: "Too many requests. Please try again later." },
      { status: 429, headers: { "Retry-After": "60" } }
    );
  }
  return null;
}
