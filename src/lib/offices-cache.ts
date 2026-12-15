// ============================================================
// Offices cache — shared in-memory cache for the PUBLIC
// /api/offices payload
// ------------------------------------------------------------
// Same pattern as donations-cache.ts: the cache lives in a shared
// module so the ADMIN write-paths (POST /api/admin/offices,
// PATCH/DELETE /api/admin/offices/[id]) can evict it in the same
// request that commits the change — a renamed headquarters or a
// newly added branch office appears on the very next visit, with
// the 60s TTL kept purely as scraper burst-protection.
// ============================================================

import { NextResponse } from "next/server";

const CACHE_TTL_MS = 60_000;

let cache: { body: string; expiresAt: number } | null = null;

/** Store a fresh serialized payload (called by /api/offices GET). */
export function setOfficesCache(body: string): void {
  cache = { body, expiresAt: Date.now() + CACHE_TTL_MS };
}

/**
 * Read the cached payload when still fresh, else null.
 * Returns the stored body + remaining TTL so the route can emit
 * accurate Cache-Control headers.
 */
export function getOfficesCache(): {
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
 * changes offices (create / update / restore / delete / HQ swap).
 * Safe to call when nothing is cached.
 */
export function invalidateOfficesCache(): void {
  cache = null;
}

/** Re-emit a cached payload as a NextResponse with live headers. */
export function officesCacheResponse(cached: {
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
