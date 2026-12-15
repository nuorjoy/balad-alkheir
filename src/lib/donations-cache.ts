// ============================================================
// Donations cache — shared in-memory cache for the PUBLIC
// /api/donations payload
// ------------------------------------------------------------
// Why a separate module? The cache used to live inside the route
// file, which meant NO other module could evict it. When an admin
// added/edited a bank or wallet, the donate page kept serving the
// stale account list (and stale bank/wallet names inside the
// donation-proof form) for up to 60 seconds.
//
// Moving the cache here lets the ADMIN write-paths
// (POST /api/admin/donations, PUT/DELETE /api/admin/donations/[id])
// call invalidateDonationsCache() in the same request that commits
// the change — so the very next visitor sees the new name. The
// TTL stays as burst-protection for scrapers, not as a source of
// staleness.
// ============================================================

import { NextResponse } from "next/server";

const CACHE_TTL_MS = 60_000;

let cache: { body: string; expiresAt: number } | null = null;

/** Store a fresh serialized payload (called by /api/donations GET). */
export function setDonationsCache(body: string): void {
  cache = { body, expiresAt: Date.now() + CACHE_TTL_MS };
}

/**
 * Read the cached payload when still fresh, else null.
 * Returns the stored body + remaining TTL so the route can emit
 * accurate Cache-Control headers.
 */
export function getDonationsCache(): {
  body: string;
  maxAge: number;
} | null {
  if (!cache) return null;
  const remaining = cache.expiresAt - Date.now();
  if (remaining <= 0) {
    cache = null;
    return null;
  }
  return { body: cache.body, maxAge: Math.ceil(remaining / 1000) };
}

/**
 * Evict the cache — MUST be called by every admin mutation that
 * changes donation accounts (create / update / restore / delete).
 * Safe to call when nothing is cached.
 */
export function invalidateDonationsCache(): void {
  cache = null;
}

/** Re-emit a cached payload as a NextResponse with live headers. */
export function donationsCacheResponse(cached: {
  body: string;
  maxAge: number;
}): NextResponse {
  return new NextResponse(cached.body, {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": `public, max-age=${cached.maxAge}, stale-while-revalidate=15`,
      "X-Cache": "HIT",
    },
  });
}
