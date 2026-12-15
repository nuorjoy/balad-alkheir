import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  methodNotAllowed,
  serverError,
  checkRateLimit,
  rateLimitResponse,
  getClientIP,
} from "@/lib/security";

// ============================================================
// Public Media Stats API — powers the statistics band on the
// media center (/gallery) page.
// ------------------------------------------------------------
// Returns aggregate counts ONLY (no media rows, no PII):
//   photos / videos / categories / views
// The gallery page renders them through the SAME unified
// StatCard component the control panel uses — one design
// system across the whole project.
//
// SECURITY/PERF: rate limited (30 req/min/IP) + 60-second
// in-memory cache (aggregate counts change rarely; bursts
// collapse into a single DB hit).
// ============================================================

const RATE_MAX = 30;
const CACHE_TTL_MS = 60_000;
let cache: { body: string; expiresAt: number } | null = null;

export async function GET(req: NextRequest) {
  try {
    // ---- Rate limit ----
    const ip = getClientIP(req);
    const { allowed } = checkRateLimit(`public:media-stats:${ip}`, {
      windowMs: 60_000,
      max: RATE_MAX,
    });
    if (!allowed) return rateLimitResponse(60);

    // ---- Short-lived cache ----
    const now = Date.now();
    if (cache && cache.expiresAt > now) {
      return new NextResponse(cache.body, {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "public, max-age=60",
          "X-Cache": "HIT",
        },
      });
    }

    const visible = { isDeleted: false, isPublished: true };

    const [photos, videos, categories, views] = await Promise.all([
      db.mediaItem.count({
        where: { ...visible, type: "PHOTO" },
      }),
      db.mediaItem.count({
        where: { ...visible, type: "VIDEO" },
      }),
      db.mediaCategoryModel.count({
        where: { isActive: true },
      }),
      db.mediaItem.aggregate({
        where: visible,
        _sum: { views: true },
      }),
    ]);

    const body = JSON.stringify({
      photos,
      videos,
      categories,
      views: views._sum.views ?? 0,
    });
    cache = { body, expiresAt: now + CACHE_TTL_MS };

    return new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "public, max-age=60",
        "X-Cache": "MISS",
      },
    });
  } catch {
    return serverError();
  }
}

export async function POST() {
  return methodNotAllowed("GET");
}
