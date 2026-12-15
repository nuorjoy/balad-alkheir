import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin, requirePermission } from "@/lib/auth";
import { methodNotAllowed, badRequest, serverError, sanitizeMediaUrl } from "@/lib/security";
import { z } from "zod";

// ============================================================
// Media Albums API — list + create
// ------------------------------------------------------------
// Albums group media items into themed collections (e.g. "Relief
// Operations 2024"). They are bilingual (nameAr/nameEn) and
// soft-deletable. The list endpoint returns each album's live
// item count so the admin UI can show a badge without a second
// round-trip per album.
// ============================================================

const createSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2)
    .max(60)
    .regex(/^[A-Z][A-Z0-9_]*$/, "Name must be UPPER_SNAKE_CASE"),
  nameAr: z.string().trim().min(1).max(120),
  nameEn: z.string().trim().min(1).max(120),
  // STRICT: description REQUIRED — public album cards show it.
  description: z.string().trim().min(2).max(500),
  coverImage: z.string().trim().max(500).optional().or(z.literal("")),
  sortOrder: z.number().int().min(0).max(9999).default(0),
  isActive: z.boolean().default(true),
});

// GET — list all albums (with live item counts).
// Auth: any authenticated admin (the album dropdown is shown to
// everyone who can access the media library).
export async function GET(req: NextRequest) {
  try {
    const { response } = await requireAdmin(req);
    if (response) return response;

    const { searchParams } = new URL(req.url);
    const includeDeleted = searchParams.get("includeDeleted") === "true";

    const where: Record<string, unknown> = {};
    if (!includeDeleted) where.isDeleted = false;

    const albums = await db.mediaAlbum.findMany({
      where,
      orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
      include: {
        _count: {
          select: {
            items: {
              where: { isDeleted: false },
            },
          },
        },
      },
    });

    // Flatten `_count.items` → `itemCount` for the client.
    const items = albums.map((a) => ({
      id: a.id,
      name: a.name,
      nameAr: a.nameAr,
      nameEn: a.nameEn,
      description: a.description,
      coverImage: a.coverImage,
      sortOrder: a.sortOrder,
      isActive: a.isActive,
      isDeleted: a.isDeleted,
      createdAt: a.createdAt,
      updatedAt: a.updatedAt,
      itemCount: a._count.items,
    }));

    return NextResponse.json({ items });
  } catch {
    return serverError();
  }
}

// POST — create a new album.
// Auth: media.create (creating an album is a media-management action).
export async function POST(req: NextRequest) {
  try {
    const { admin, response } = await requirePermission(req, "media.create");
    if (response) return response;

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return badRequest("Invalid JSON body");
    }

    const result = createSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: "Validation failed", details: result.error.issues },
        { status: 400 }
      );
    }

    const data = result.data;

    // Enforce unique name (uppercase key)
    const existing = await db.mediaAlbum.findUnique({
      where: { name: data.name },
    });
    if (existing) {
      return NextResponse.json(
        { error: "Album name already exists" },
        { status: 409 }
      );
    }

    const item = await db.mediaAlbum.create({
      data: {
        name: data.name,
        nameAr: data.nameAr,
        nameEn: data.nameEn,
        description: data.description || null,
        coverImage: sanitizeMediaUrl(data.coverImage || "") || null,
        sortOrder: data.sortOrder,
        isActive: data.isActive,
      },
    });

    await db.activityLog.create({
      data: {
        action: "CREATE",
        entity: "MediaAlbum",
        entityId: item.id,
        entityName: item.nameAr,
        summary: `إضافة ألبوم إعلامي: ${item.nameAr}`,
        adminId: admin.id,
      },
    });

    return NextResponse.json({ success: true, item }, { status: 201 });
  } catch {
    return serverError();
  }
}

export async function PUT() {
  return methodNotAllowed("GET, POST");
}

export async function DELETE() {
  return methodNotAllowed("GET, POST");
}
