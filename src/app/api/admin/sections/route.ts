import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { withAdminAuth } from "@/lib/admin/api";
import { sanitizeMediaUrl } from "@/lib/security";
import { z } from "zod";

// ============================================================
// Sections API — list + create
// ------------------------------------------------------------
// Round 7 architecture: handlers are wrapped in withAdminAuth
// (src/lib/admin/api.ts) — method allowlist, CSRF, rate gates,
// session, RBAC, Zod body validation and opaque 500 containment
// all live in the shared middleware.
// ============================================================

const sectionSchema = z.object({
  name: z.string().trim().min(2).max(200),
  slug: z.string().trim().min(2).max(200).optional().or(z.literal("")),
  titleAr: z.string().trim().min(2).max(300),
  titleEn: z.string().trim().min(2).max(300),
  // 20,000 characters per language — raised from 10,000 so admins can
  // author rich, complete section content.
  // STRICT: content REQUIRED in both languages — the live site renders
  // from these; a missing language shows a half-empty section.
  contentAr: z.string().trim().min(1).max(20000),
  contentEn: z.string().trim().min(1).max(20000),
  headerImage: z.string().max(1000).optional().or(z.literal("")),
  isVisible: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(9999).default(0),
});

function slugify(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^\w\u0600-\u06FF\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 200);
}

// GET — list sections (with includeDeleted filter)
export const GET = withAdminAuth(
  async (req) => {
    const { searchParams } = new URL(req.url);
    const includeDeleted = searchParams.get("includeDeleted") === "true";
    // TRASH FIX: onlyDeleted=true serves ONLY soft-deleted rows — the
    // trash page previously fetched the first 100 rows of the MIXED
    // list and client-filtered, so once a table grew past ~100 live
    // rows its deleted items silently vanished from the trash.
    const onlyDeleted = searchParams.get("onlyDeleted") === "true";
    const search = searchParams.get("search");
    const page = parseInt(searchParams.get("page") || "1", 10) || 1;
    const limit = Math.min(parseInt(searchParams.get("limit") || "50", 10) || 1, 100);

    const where: Record<string, unknown> = {};
    if (onlyDeleted) {
      where.isDeleted = true;
    } else if (!includeDeleted) {
      where.isDeleted = false;
    }
    if (search) {
      where.OR = [
        { name: { contains: search } },
        { slug: { contains: search } },
        { titleAr: { contains: search } },
        { titleEn: { contains: search } },
      ];
    }

    const [items, total] = await Promise.all([
      db.section.findMany({
        where,
        orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      db.section.count({ where }),
    ]);

    return NextResponse.json({
      items,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    });
  },
  { methods: ["GET"], permission: "sections.read" }
);

// POST — create section
export const POST = withAdminAuth(
  async (req, { admin, body }) => {
    const data = body as z.infer<typeof sectionSchema>;

    // Generate slug if empty
    let slug = data.slug ? slugify(data.slug) : slugify(data.name);
    if (!slug) slug = `section-${Date.now()}`;

    // Ensure slug uniqueness
    const existing = await db.section.findUnique({
      where: { slug },
      select: { id: true },
    });
    if (existing) {
      slug = `${slug}-${Date.now().toString(36)}`;
    }

    const item = await db.section.create({
      data: {
        name: data.name,
        slug,
        titleAr: data.titleAr,
        titleEn: data.titleEn,
        contentAr: data.contentAr || null,
        contentEn: data.contentEn || null,
        headerImage: sanitizeMediaUrl(data.headerImage || "") || null,
        isVisible: data.isVisible,
        sortOrder: data.sortOrder,
      },
    });

    await db.activityLog.create({
      data: {
        action: "CREATE",
        entity: "Section",
        entityId: item.id,
        entityName: item.name,
        summary: `إضافة قسم: ${item.name}`,
        adminId: admin.id,
      },
    });

    return NextResponse.json({ success: true, item }, { status: 201 });
  },
  { methods: ["POST"], permission: "sections.create", bodySchema: sectionSchema }
);
