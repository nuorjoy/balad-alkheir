import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { withAdminAuth } from "@/lib/admin/api";
import { badRequest, sanitizeMediaUrl } from "@/lib/security";
import { z } from "zod";

// ============================================================
// Media API — CRUD + soft delete + restore
// ------------------------------------------------------------
// Round 7 architecture: handlers are wrapped in withAdminAuth
// (src/lib/admin/api.ts) — method allowlist, CSRF, rate gates,
// session, RBAC, Zod body validation and opaque 500 containment
// all live in the shared middleware.
// ============================================================

const mediaSchema = z.object({
  // Title is intentionally allowed to be empty: batch uploads create
  // UNTITLED items (the public gallery then shows a clean, premium card
  // with only the category badge — uploaded file names are never exposed).
  // Admins curate titles later via the edit modal. Single-add keeps the
  // required-title UX on the frontend.
  title: z.string().trim().max(200).default(""),
  titleEn: z.string().trim().max(200).optional().or(z.literal("")),
  description: z.string().max(1000).optional().or(z.literal("")),
  descriptionEn: z.string().max(1000).optional().or(z.literal("")),
  type: z.enum(["PHOTO", "VIDEO"]),
  // Category is now a String key (e.g. "RELIEF") — must match a row in
  // MediaCategoryModel. We validate existence below to keep referential
  // integrity without a hard FK (SQLite makes ALTER hard).
  category: z.string().trim().min(1).max(50),
  src: z.string().trim().min(1).max(500),
  thumbnail: z.string().trim().max(500).optional().or(z.literal("")),
  location: z.string().trim().max(200).optional().or(z.literal("")),
  locationEn: z.string().trim().max(200).optional().or(z.literal("")),
  date: z.string().optional(),
  isPublished: z.boolean().default(true),
  // Optional album assignment. If provided, must reference a live album.
  albumId: z.string().trim().max(100).optional().or(z.literal("")),
});

/**
 * URL-safety gate for media sources — blocks `javascript:` / `data:` /
 * protocol-relative (`//host`) / traversal values that would become
 * stored XSS the moment the public gallery renders them. Returns the
 * cleaned value or null when the input must be rejected.
 */
function safeMediaSource(raw: string): string | null {
  const cleaned = sanitizeMediaUrl(raw);
  return cleaned.length > 0 ? cleaned : null;
}

// GET — list media (with filters) + optional aggregate stats
//
// `?include=stats` additionally returns a `stats` object (photos /
// videos / albums / categories / views) computed with parallel
// aggregates — the admin media-center header stat cards read it.
// Stats are scoped to the PANEL view (not deleted; drafts included,
// unlike the public /api/media/stats band which counts published
// only) so the numbers match what the admin manages.
export const GET = withAdminAuth(
  async (req) => {
    const { searchParams } = new URL(req.url);
    const type = searchParams.get("type");
    const category = searchParams.get("category");
    const albumId = searchParams.get("albumId");
    const includeDeleted = searchParams.get("includeDeleted") === "true";
    // TRASH FIX: onlyDeleted=true serves ONLY soft-deleted rows — the
    // trash page previously fetched the first 100 rows of the MIXED
    // list and client-filtered, so once a table grew past ~100 live
    // rows its deleted items silently vanished from the trash.
    const onlyDeleted = searchParams.get("onlyDeleted") === "true";
    const includeStats = searchParams.get("include") === "stats";
    const search = searchParams.get("search");
    const page = parseInt(searchParams.get("page") || "1", 10) || 1;
    const limit = Math.min(parseInt(searchParams.get("limit") || "50", 10) || 1, 100);

    const where: Record<string, unknown> = {};
    if (onlyDeleted) {
      where.isDeleted = true;
    } else if (!includeDeleted) {
      where.isDeleted = false;
    }
    if (type && type !== "all") where.type = type;
    if (category && category !== "all") where.category = category;
    // "none" → items with no album; "<id>" → items in that album;
    // "all" (or omitted) → no album filter.
    if (albumId && albumId === "none") {
      where.albumId = null;
    } else if (albumId && albumId !== "all") {
      where.albumId = albumId;
    }
    if (search) {
      where.OR = [
        { title: { contains: search } },
        { titleEn: { contains: search } },
        { description: { contains: search } },
        { descriptionEn: { contains: search } },
        { location: { contains: search } },
        { locationEn: { contains: search } },
      ];
    }

    const [items, total, stats] = await Promise.all([
      db.mediaItem.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
        include: { album: true },
      }),
      db.mediaItem.count({ where }),
      includeStats
        ? (async () => {
            const live = { isDeleted: false };
            const [photos, videos, albums, categories, viewsAgg] =
              await Promise.all([
                db.mediaItem.count({ where: { ...live, type: "PHOTO" } }),
                db.mediaItem.count({ where: { ...live, type: "VIDEO" } }),
                db.mediaAlbum.count({ where: live }),
                db.mediaCategoryModel.count({ where: { isActive: true } }),
                db.mediaItem.aggregate({
                  where: live,
                  _sum: { views: true },
                }),
              ]);
            return {
              photos,
              videos,
              albums,
              categories,
              views: viewsAgg._sum.views ?? 0,
            };
          })()
        : Promise.resolve(null),
    ]);

    return NextResponse.json({
      items,
      total,
      page,
      totalPages: Math.ceil(total / limit),
      ...(stats ? { stats } : {}),
    });
  },
  { methods: ["GET"], permission: "media.read" }
);

// POST — create media item
export const POST = withAdminAuth(
  async (req, { admin, ip, body }) => {
    const data = body as z.infer<typeof mediaSchema>;

    // SECURITY (stored XSS): the media `src` / `thumbnail` end up in
    // the PUBLIC gallery markup. Only http(s) URLs or safe
    // site-relative paths are accepted — javascript:, data: and
    // protocol-relative URLs are rejected with 400.
    const safeSrc = safeMediaSource(data.src);
    if (!safeSrc) {
      return badRequest("Invalid media source URL");
    }
    let safeThumbnail: string | null = null;
    if (data.thumbnail) {
      const t = safeMediaSource(data.thumbnail);
      if (!t) return badRequest("Invalid thumbnail URL");
      safeThumbnail = t;
    }

    // Validate that the category exists (any active or inactive category
    // counts — admin can still set inactive ones explicitly).
    const catExists = await db.mediaCategoryModel.findUnique({
      where: { name: data.category },
    });
    if (!catExists) {
      return NextResponse.json(
        { error: `Unknown category: ${data.category}` },
        { status: 400 }
      );
    }

    // Validate albumId existence (if provided). A live, non-deleted album
    // is required — assigning to a soft-deleted album is rejected so the
    // admin sees the inconsistency immediately.
    let albumId: string | null = null;
    if (data.albumId) {
      const album = await db.mediaAlbum.findUnique({
        where: { id: data.albumId },
      });
      if (!album || album.isDeleted) {
        return NextResponse.json(
          { error: "Unknown or deleted album" },
          { status: 400 }
        );
      }
      albumId = album.id;
    }

    // ATOMIC: the media row and its audit entry are written in ONE
    // transaction — no half-applied state, no audit-less mutation.
    const item = await db.$transaction(async (tx) => {
      const created = await tx.mediaItem.create({
        data: {
          title: data.title,
          titleEn: data.titleEn || null,
          description: data.description || null,
          descriptionEn: data.descriptionEn || null,
          type: data.type,
          category: data.category,
          src: safeSrc,
          thumbnail: safeThumbnail,
          location: data.location || null,
          locationEn: data.locationEn || null,
          date: data.date ? new Date(data.date) : new Date(),
          isPublished: data.isPublished,
          albumId,
        },
        include: { album: true },
      });
      await tx.activityLog.create({
        data: {
          action: "CREATE",
          entity: "MediaItem",
          entityId: created.id,
          entityName: created.title,
          summary: `إضافة وسيلة إعلامية: ${created.title}`,
          adminId: admin.id,
          ipAddress: ip,
          userAgent: req.headers.get("user-agent") ?? null,
        },
      });
      return created;
    });

    return NextResponse.json({ success: true, item }, { status: 201 });
  },
  { methods: ["POST"], permission: "media.create", bodySchema: mediaSchema }
);
