import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  methodNotAllowed,
  serverError,
  checkRateLimit,
  rateLimitResponse,
  getClientIP,
} from "@/lib/security";
import {
  getOfficesCache,
  setOfficesCache,
  officesCacheResponse,
} from "@/lib/offices-cache";

// ============================================================
// Public Offices API — GET /api/offices
// ------------------------------------------------------------
// Powers the contact-section office cards and the about page
// cards. Returns the ACTIVE, non-deleted offices ordered
// headquarters-first, then sortOrder, then creation date.
//
// The response carries BOTH locales' fields (label/labelEn,
// state/stateEn, locality/localityEn) — the client provider picks
// the active locale, so one cached payload serves both languages.
//
// SECURITY/PERF: rate limited (30 req/min/IP) + 60-second shared
// in-memory cache (evicted instantly by every admin mutation).
// ============================================================

const RATE_MAX = 30;

export async function GET(req: NextRequest) {
  try {
    // ---- Rate limit ----
    const ip = getClientIP(req);
    const { allowed } = checkRateLimit(`public:offices:${ip}`, {
      windowMs: 60_000,
      max: RATE_MAX,
    });
    if (!allowed) return rateLimitResponse(60);

    // ---- Shared cache ----
    const cached = getOfficesCache();
    if (cached) return officesCacheResponse(cached);

    const offices = await db.office.findMany({
      where: { isActive: true, isDeleted: false },
      orderBy: [{ isHeadquarters: "desc" }, { sortOrder: "asc" }, { createdAt: "asc" }],
      select: {
        id: true,
        label: true,
        labelEn: true,
        state: true,
        stateEn: true,
        locality: true,
        localityEn: true,
        isHeadquarters: true,
        sortOrder: true,
      },
    });

    const body = JSON.stringify({ offices });
    setOfficesCache(body);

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
