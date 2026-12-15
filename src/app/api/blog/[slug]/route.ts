import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  methodNotAllowed,
  serverError,
  checkRateLimit,
  getClientIP,
  rateLimitResponse,
} from "@/lib/security";

// ============================================================
// Public Blog Post API — single published post by slug
// Increments views count. No auth required.
// Returns full post data including content + author.
// ============================================================

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  try {
    const ip = getClientIP(req);
    const rateLimit = checkRateLimit(`public:blog:${ip}`, { windowMs: 60_000, max: 60 });
    if (!rateLimit.allowed) {
      return rateLimitResponse(60);
    }

    const { slug: rawSlug } = await params;
    if (!rawSlug || rawSlug.length > 900) {
      return NextResponse.json(
        { error: "Not found" },
        { status: 404 },
      );
    }

    // Defensive decode: params arrive URL-decoded by Next.js, but some
    // callers may pass a still-percent-encoded slug (e.g. double-encoded
    // fetches). Decode once when it still looks encoded so the DB lookup
    // matches the stored (decoded) slug.
    let slug = rawSlug;
    if (/%[0-9a-fA-F]{2}/.test(slug)) {
      try {
        slug = decodeURIComponent(slug);
      } catch {
        // keep raw if malformed
      }
    }
    if (!slug || slug.length > 300) {
      return NextResponse.json(
        { error: "Not found" },
        { status: 404 },
      );
    }

    const post = await db.blogPost.findUnique({
      where: { slug },
      include: {
        author: {
          select: {
            id: true,
            nameAr: true,
            nameEn: true,
            photo: true,
            gender: true,
            title: true,
          },
        },
        // Eager-load tags via M2M.
        blogPostTags: {
          include: { tag: { select: { id: true, name: true, slug: true } } },
          orderBy: { tag: { name: "asc" } },
        },
      },
    });

    if (!post || !post.isPublished || post.isDeleted) {
      return NextResponse.json(
        { error: "Not found" },
        { status: 404 },
      );
    }

    // Increment views (non-blocking — best-effort, doesn't fail the request)
    db.blogPost
      .update({
        where: { id: post.id },
        data: { views: { increment: 1 } },
      })
      .catch(() => {
        /* swallow — view count is non-critical */
      });

    // Related posts: same primary tag (first tag) or fall back to recent posts.
    // Tags now come from the M2M relationship — we extract the names from the
    // eager-loaded junction and use the first one as the primary tag.
    const tagNames = post.blogPostTags.map((bt) => bt.tag.name);
    const primaryTag = tagNames[0] ?? null;

    const relatedSelect = {
      id: true,
      titleAr: true,
      titleEn: true,
      excerptAr: true,
      excerptEn: true,
      coverImage: true,
      slug: true,
      publishedAt: true,
    } as const;

    let related: Awaited<
      ReturnType<typeof db.blogPost.findMany<{ select: typeof relatedSelect }>>
    > = [];

    try {
      if (primaryTag) {
        related = await db.blogPost.findMany({
          where: {
            isPublished: true,
            isDeleted: false,
            id: { not: post.id },
            // M2M tag query — finds posts that share the same tag name.
            blogPostTags: { some: { tag: { name: primaryTag } } },
          },
          orderBy: { publishedAt: "desc" },
          take: 3,
          select: relatedSelect,
        });
      }
      if (related.length < 3) {
        const more = await db.blogPost.findMany({
          where: {
            isPublished: true,
            isDeleted: false,
            id: { not: post.id },
            ...(related.length > 0
              ? { id: { notIn: related.map((r) => r.id) } }
              : {}),
          },
          orderBy: { publishedAt: "desc" },
          take: 3 - related.length,
          select: relatedSelect,
        });
        related = [...related, ...more];
      }
    } catch {
      // related posts are best-effort
    }

    // Serialize M2M tags into comma-separated string for API compat.
    const { blogPostTags, ...postRest } = post;
    return NextResponse.json({
      item: {
        ...postRest,
        tags: tagNames.length > 0 ? tagNames.join(", ") : null,
        tagList: post.blogPostTags.map((bt) => bt.tag),
        views: post.views + 1, // optimistic increment so the client sees fresh count
      },
      related,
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
  return methodNotAllowed("GET");
}
