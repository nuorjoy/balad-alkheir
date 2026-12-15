import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  methodNotAllowed,
  serverError,
  badRequest,
  checkRateLimit,
  getClientIP,
  rateLimitResponse,
} from "@/lib/security";

// ============================================================
// Public Blog API — returns published blog posts
// No authentication required. Only returns published, non-deleted posts.
// Supports: ?page=1&limit=10&search=keyword
// Returns: { items: [...], total, page, totalPages }
// Each item includes: id, titleAr, titleEn, excerptAr, excerptEn,
//   coverImage, tags, slug, views, publishedAt,
//   author (nameAr, nameEn, photo, gender)
// ============================================================

export async function GET(req: NextRequest) {
  try {
    // Public endpoint, but rate-limited to deter scraping
    const ip = getClientIP(req);
    const rateLimit = checkRateLimit(`public:blog:${ip}`, { windowMs: 60_000, max: 60 });
    if (!rateLimit.allowed) {
      return rateLimitResponse(60);
    }

    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search")?.trim() || "";
    const page =
      Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1); // NaN-safe
    const limit = Math.min(
      Math.min(
        Math.max(1, parseInt(searchParams.get("limit") || "10", 10) || 1),
        50
      ), // NaN-safe + capped
      50,
    );

    const where: Record<string, unknown> = {
      isPublished: true,
      isDeleted: false,
    };
    if (search) {
      where.OR = [
        { titleAr: { contains: search } },
        { titleEn: { contains: search } },
        { excerptAr: { contains: search } },
        { excerptEn: { contains: search } },
        // M2M tag search — queries the junction table instead of
        // LIKE '%tag%' on the legacy comma-separated column.
        { blogPostTags: { some: { tag: { name: { contains: search } } } } },
        { slug: { contains: search } },
      ];
    }

    const [items, total] = await Promise.all([
      db.blogPost.findMany({
        where,
        orderBy: { publishedAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          titleAr: true,
          titleEn: true,
          excerptAr: true,
          excerptEn: true,
          coverImage: true,
          slug: true,
          views: true,
          publishedAt: true,
          createdAt: true,
          author: {
            select: {
              id: true,
              nameAr: true,
              nameEn: true,
              photo: true,
              gender: true,
            },
          },
          // Eager-load tags via M2M.
          blogPostTags: {
            include: { tag: { select: { id: true, name: true, slug: true } } },
            orderBy: { tag: { name: "asc" } },
          },
        },
      }),
      db.blogPost.count({ where }),
    ]);

    // Serialize M2M tags into comma-separated string for API compat.
    const itemsWithTags = items.map((item) => {
      const tagNames = item.blogPostTags.map((bt) => bt.tag.name);
      const { blogPostTags, ...rest } = item;
      return {
        ...rest,
        tags: tagNames.length > 0 ? tagNames.join(", ") : null,
        tagList: item.blogPostTags.map((bt) => bt.tag),
      };
    });

    return NextResponse.json({
      items: itemsWithTags,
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

export async function PUT() {
  return methodNotAllowed("GET");
}

export async function DELETE() {
  return badRequest();
}
