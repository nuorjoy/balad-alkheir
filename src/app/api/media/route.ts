import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { methodNotAllowed, serverError, checkRateLimit, getClientIP } from "@/lib/security";

// ============================================================
// Public Media API — returns published media items only.
// No authentication required (public website content).
// Supports server-side pagination + search for 5000+ files.
// ============================================================

export async function GET(req: NextRequest) {
  try {
    // SECURITY FIX (DoS): the limiter helpers were imported but never
    // called — this DB-backed, paginated search endpoint (up to 100
    // rows/page) was unlimited. 60 requests/min/IP now applies
    // (gallery browsing + search; the 60s server cache absorbs real
    // traffic spikes).
    const rl = checkRateLimit(`public:media:${getClientIP(req)}`, {
      windowMs: 60_000,
      max: 60,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Too many requests" },
        { status: 429, headers: { "Retry-After": "60" } }
      );
    }

    const { searchParams } = new URL(req.url);
    const type = searchParams.get("type"); // photo, video
    const category = searchParams.get("category"); // relief, empower, training, peace
    const sort = searchParams.get("sort") || "newest"; // newest, oldest
    const search = searchParams.get("search") || "";
    // Robustness: non-numeric params parse to NaN → Prisma throws 500.
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
    // Allow up to 100 per page so existing callers that omit `page` and
    // use `limit=100` still work transparently.
    const limit = Math.min(
      parseInt(searchParams.get("limit") || "50", 10) || 50,
      100
    );

    const where: Record<string, unknown> = {
      isPublished: true,
      isDeleted: false,
    };
    if (type && type !== "all") where.type = type.toUpperCase();
    // Category is a string key — match exactly (case-insensitive on the way in
    // by uppercasing the query param, since category names are stored uppercase).
    if (category && category !== "all")
      where.category = category.toUpperCase();
    if (search.trim()) {
      where.OR = [
        { title: { contains: search } },
        { titleEn: { contains: search } },
        { description: { contains: search } },
        { descriptionEn: { contains: search } },
        { location: { contains: search } },
        { locationEn: { contains: search } },
      ];
    }

    const [items, total] = await Promise.all([
      db.mediaItem.findMany({
        where,
        orderBy: { date: sort === "oldest" ? "asc" : "desc" },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          title: true,
          titleEn: true,
          description: true,
          descriptionEn: true,
          type: true,
          category: true,
          src: true,
          thumbnail: true,
          location: true,
          locationEn: true,
          date: true,
          views: true,
        },
      }),
      db.mediaItem.count({ where }),
    ]);

    return NextResponse.json({
      items,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    });
  } catch {
    return serverError();
  }
}

export async function POST() {
  return methodNotAllowed("GET");
}
