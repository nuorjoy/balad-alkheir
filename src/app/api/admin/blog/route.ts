import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { withAdminAuth } from "@/lib/admin/api";
import { sanitizeMediaUrl } from "@/lib/security";
import { z } from "zod";
import { parseTagNames, syncBlogPostTags } from "@/lib/tag-utils";

// ============================================================
// Blog API — list (with filters) + create
// ------------------------------------------------------------
// Round 7 architecture: every handler is wrapped in withAdminAuth
// (src/lib/admin/api.ts) — method allowlist, CSRF, rate gates,
// session extraction, RBAC, Zod body validation and opaque 500
// containment all live in the shared middleware. What remains
// below is pure business logic.
// ============================================================

const blogSchema = z.object({
  titleAr: z.string().trim().min(2).max(300),
  titleEn: z.string().trim().min(2).max(300),
  // STRICT: excerpts are REQUIRED in both languages (the public blog
  // cards show them — a missing language would render an empty card).
  excerptAr: z.string().trim().min(2).max(1000),
  excerptEn: z.string().trim().min(2).max(1000),
  contentAr: z.string().trim().min(1).max(50000),
  contentEn: z.string().trim().min(1).max(50000),
  coverImage: z.string().trim().max(500).optional().or(z.literal("")),
  tags: z.string().trim().max(500).optional().or(z.literal("")),
  slug: z.string().trim().max(300).optional().or(z.literal("")),
  isPublished: z.boolean().default(false),
  publishedAt: z.string().optional().or(z.literal("")),
  // authorId intentionally ABSENT from the schema: zod strips unknown
  // keys, so any client-provided authorId is silently discarded. The
  // author is ALWAYS the authenticated admin (auto-author policy).
});

function slugify(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^\w\u0600-\u06FF\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 300);
}

// GET — list blog posts (with filters, include author relation)
export const GET = withAdminAuth(
  async (req) => {
    const { searchParams } = new URL(req.url);
    const isPublished = searchParams.get("isPublished");
    const includeDeleted = searchParams.get("includeDeleted") === "true";
    // TRASH FIX: onlyDeleted=true serves ONLY soft-deleted rows — the
    // trash page previously fetched the first 100 rows of the MIXED
    // list and client-filtered, so once a table grew past ~100 live
    // rows its deleted items silently vanished from the trash.
    const onlyDeleted = searchParams.get("onlyDeleted") === "true";
    const search = searchParams.get("search");
    const page = parseInt(searchParams.get("page") || "1", 10) || 1;
    const limit = Math.min(parseInt(searchParams.get("limit") || "20", 10) || 1, 100);

    const where: Record<string, unknown> = {};
    if (onlyDeleted) {
      where.isDeleted = true;
    } else if (!includeDeleted) {
      where.isDeleted = false;
    }
    if (isPublished === "true") where.isPublished = true;
    if (isPublished === "false") where.isPublished = false;
    if (search) {
      where.OR = [
        { titleAr: { contains: search } },
        { titleEn: { contains: search } },
        { excerptAr: { contains: search } },
        { excerptEn: { contains: search } },
        // M2M tag search — queries the junction table instead of
        // LIKE '%tag%' on a comma-separated string column.
        { blogPostTags: { some: { tag: { name: { contains: search } } } } },
        { slug: { contains: search } },
      ];
    }

    const [items, total, globalStats] = await Promise.all([
      db.blogPost.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          author: {
            select: {
              id: true,
              nameAr: true,
              nameEn: true,
              title: true,
              titleEn: true,
              photo: true,
              gender: true,
            },
          },
          // Eager-load tags via M2M so the frontend gets them in one query.
          blogPostTags: {
            include: { tag: { select: { id: true, name: true, slug: true } } },
            orderBy: { tag: { name: "asc" } },
          },
        },
      }),
      db.blogPost.count({ where }),
      // STATS FIX: the dashboard cards used to aggregate the CURRENT PAGE
      // only — with >limit posts the "Total posts" card contradicted the
      // header total. groupBy gives the true global counts in one query.
      db.blogPost.groupBy({
        by: ["isPublished"],
        where: { isDeleted: false },
        _count: { _all: true },
        _sum: { views: true },
      }),
    ]);

    const stats = {
      total: globalStats.reduce((acc, g) => acc + g._count._all, 0),
      published:
        globalStats.find((g) => g.isPublished)?._count._all ?? 0,
      drafts: globalStats.find((g) => !g.isPublished)?._count._all ?? 0,
      views: globalStats.reduce((acc, g) => acc + (g._sum.views ?? 0), 0),
    };

    // Serialize tags from the M2M relationship into a comma-separated
    // string so the API contract is unchanged (frontend expects `tags:
    // string | null`). We also include a `tagList` array for any
    // frontend code that prefers the structured form.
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
      // True global stats (not page-local) for the dashboard cards.
      stats,
    });
  },
  { methods: ["GET"], permission: "blog.read" }
);

// POST — create blog post
export const POST = withAdminAuth(
  async (req, { admin, body }) => {
    const data = body as z.infer<typeof blogSchema>;

    // Generate slug if empty
    let slug = data.slug
      ? slugify(data.slug)
      : slugify(data.titleEn || data.titleAr);
    if (!slug) slug = `post-${Date.now()}`;

    // Ensure slug uniqueness
    const existing = await db.blogPost.findUnique({
      where: { slug },
      select: { id: true },
    });
    if (existing) {
      slug = `${slug}-${Date.now().toString(36)}`;
    }

    // AUTO-AUTHOR POLICY: the author is ALWAYS the authenticated admin
    // (the creator). Any client-provided authorId was already stripped by
    // the zod schema, and no author selection is offered in the UI. The
    // post is never left "without an author" because requirePermission
    // guarantees an authenticated, active admin here.
    const authorId = admin.id || null;

    // ATOMICITY (audit fix): the post create + the M2M tag sync run in
    // ONE transaction — a failure mid-sync can no longer leave the post
    // tagless/half-tagged. Either the fully-tagged post is created or
    // nothing is.
    const item = await db.$transaction(async (tx) => {
      const created = await tx.blogPost.create({
        data: {
          titleAr: data.titleAr,
          titleEn: data.titleEn,
          excerptAr: data.excerptAr || null,
          excerptEn: data.excerptEn || null,
          contentAr: data.contentAr,
          contentEn: data.contentEn,
          coverImage: sanitizeMediaUrl(data.coverImage || "") || null,
          // Legacy column kept in sync for transition safety — new code
          // reads from the M2M relationship, not from this column.
          tags: data.tags || null,
          slug,
          isPublished: data.isPublished,
          publishedAt: data.isPublished
            ? data.publishedAt
              ? new Date(data.publishedAt)
              : new Date()
            : null,
          authorId,
        },
        include: {
          author: {
            select: {
              id: true,
              nameAr: true,
              nameEn: true,
              title: true,
              titleEn: true,
              photo: true,
              gender: true,
            },
          },
        },
      });

      // Sync tags to the M2M junction (Tag + BlogPostTag) INSIDE the
      // transaction. parseTagNames splits the comma-separated string;
      // syncBlogPostTags upserts each Tag by slug and creates the
      // junction rows.
      const tagNames = parseTagNames(data.tags);
      if (tagNames.length > 0) {
        await syncBlogPostTags(created.id, tagNames, tx);
      }
      return created;
    });

    // Re-fetch with tags so the response includes them.
    const itemWithTags = await db.blogPost.findUnique({
      where: { id: item.id },
      include: {
        author: {
          select: {
            id: true,
            nameAr: true,
            nameEn: true,
            title: true,
            titleEn: true,
            photo: true,
            gender: true,
          },
        },
        blogPostTags: {
          include: { tag: { select: { id: true, name: true, slug: true } } },
          orderBy: { tag: { name: "asc" } },
        },
      },
    });

    const returnItem = itemWithTags
      ? (() => {
          const tagNames2 = itemWithTags.blogPostTags.map((bt) => bt.tag.name);
          const { blogPostTags, ...rest } = itemWithTags;
          return {
            ...rest,
            tags: tagNames2.length > 0 ? tagNames2.join(", ") : null,
            tagList: itemWithTags.blogPostTags.map((bt) => bt.tag),
          };
        })()
      : item;

    await db.activityLog.create({
      data: {
        action: data.isPublished ? "PUBLISH" : "CREATE",
        entity: "BlogPost",
        entityId: item.id,
        entityName: item.titleAr,
        summary: data.isPublished
          ? `نشر تدوينة: ${item.titleAr}`
          : `إضافة تدوينة (مسودة): ${item.titleAr}`,
        adminId: admin.id,
      },
    });

    return NextResponse.json({ success: true, item: returnItem }, { status: 201 });
  },
  { methods: ["POST"], permission: "blog.create", bodySchema: blogSchema }
);
