import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { methodNotAllowed, serverError, checkRateLimit, getClientIP } from "@/lib/security";

// ============================================================
// Public Media Categories API
// ------------------------------------------------------------
// Returns only active categories. Used by the public site gallery
// to render the filter chips with custom colors and icons.
// No auth required.
// ============================================================

export async function GET(req: NextRequest) {
  try {
    // SECURITY FIX (DoS): unlimited DB query endpoint — imported
    // limiter helpers were never called. 60 req/min/IP.
    const rl = checkRateLimit(`public:media-cats:${getClientIP(req)}`, {
      windowMs: 60_000,
      max: 60,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Too many requests" },
        { status: 429, headers: { "Retry-After": "60" } }
      );
    }
    const items = await db.mediaCategoryModel.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        nameAr: true,
        nameEn: true,
        color: true,
        icon: true,
        sortOrder: true,
      },
    });
    return NextResponse.json({ items });
  } catch {
    return serverError();
  }
}

export async function POST() {
  return methodNotAllowed("GET");
}
