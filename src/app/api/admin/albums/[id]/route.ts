import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin, requirePermission } from "@/lib/auth";
import { methodNotAllowed, badRequest, serverError, sanitizeMediaUrl } from "@/lib/security";
import { z } from "zod";

// ============================================================
// Media Albums API — single album CRUD
// ------------------------------------------------------------
// GET    /api/admin/albums/[id]  → album + its (non-deleted) items
// PUT    /api/admin/albums/[id]  → update fields (or action=delete / restore)
// DELETE /api/admin/albums/[id]  → soft-delete (or hard-delete if already trashed)
// ============================================================

const updateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2)
    .max(60)
    .regex(/^[A-Z][A-Z0-9_]*$/, "Name must be UPPER_SNAKE_CASE")
    .optional(),
  nameAr: z.string().trim().min(1).max(120).optional(),
  nameEn: z.string().trim().min(1).max(120).optional(),
  // STRICT: description REQUIRED when provided (no empty-string escape).
  description: z.string().trim().min(2).max(500).optional(),
  coverImage: z.string().trim().max(500).optional().or(z.literal("")),
  sortOrder: z.number().int().min(0).max(9999).optional(),
  isActive: z.boolean().optional(),
  action: z.enum(["update", "delete", "restore"]).optional(),
});

// GET — single album + its (non-deleted) media items, newest first.
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { response } = await requireAdmin(req);
    if (response) return response;
    const { id } = await params;

    const album = await db.mediaAlbum.findUnique({
      where: { id },
      include: {
        items: {
          where: { isDeleted: false },
          orderBy: { createdAt: "desc" },
        },
        _count: {
          select: { items: { where: { isDeleted: false } } },
        },
      },
    });

    if (!album || album.isDeleted) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    return NextResponse.json({
      album: {
        id: album.id,
        name: album.name,
        nameAr: album.nameAr,
        nameEn: album.nameEn,
        description: album.description,
        coverImage: album.coverImage,
        sortOrder: album.sortOrder,
        isActive: album.isActive,
        isDeleted: album.isDeleted,
        createdAt: album.createdAt,
        updatedAt: album.updatedAt,
        itemCount: album._count.items,
      },
      items: album.items,
    });
  } catch {
    return serverError();
  }
}

// PUT — update fields, or action=delete (soft) / action=restore.
export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { admin, response } = await requirePermission(req, "media.update");
    if (response) return response;
    const { id } = await params;

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return badRequest("Invalid JSON body");
    }

    const result = updateSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: "Validation failed", details: result.error.issues },
        { status: 400 }
      );
    }

    const existing = await db.mediaAlbum.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const { action, ...updateData } = result.data;

    if (action === "delete") {
      // SOFT-DELETE-VIA-PUT BYPASS FIX: requires media.delete.
      const del = await requirePermission(req, "media.delete");
      if (del.response) return del.response;
      const album = await db.mediaAlbum.update({
        where: { id },
        data: { isDeleted: true, deletedAt: new Date(), isActive: false },
      });
      await db.activityLog.create({
        data: {
          action: "DELETE",
          entity: "MediaAlbum",
          entityId: id,
          entityName: album.nameAr,
          summary: `حذف ألبوم إعلامي: ${album.nameAr}`,
          adminId: admin.id,
        },
      });
      return NextResponse.json({ success: true });
    }

    if (action === "restore") {
      const album = await db.mediaAlbum.update({
        where: { id },
        data: { isDeleted: false, deletedAt: null },
      });
      await db.activityLog.create({
        data: {
          action: "RESTORE",
          entity: "MediaAlbum",
          entityId: id,
          entityName: album.nameAr,
          summary: `استرجاع ألبوم إعلامي: ${album.nameAr}`,
          adminId: admin.id,
        },
      });
      return NextResponse.json({ success: true });
    }

    // Regular update — only set provided fields.
    const data: Record<string, unknown> = {};
    if (updateData.name !== undefined) {
      // Enforce uniqueness of the new key.
      const conflict = await db.mediaAlbum.findUnique({
        where: { name: updateData.name },
      });
      if (conflict && conflict.id !== id) {
        return NextResponse.json(
          { error: "Album name already exists" },
          { status: 409 }
        );
      }
      data.name = updateData.name;
    }
    if (updateData.nameAr !== undefined) data.nameAr = updateData.nameAr;
    if (updateData.nameEn !== undefined) data.nameEn = updateData.nameEn;
    if (updateData.description !== undefined)
      data.description = updateData.description || null;
    if (updateData.coverImage !== undefined)
      data.coverImage = sanitizeMediaUrl(updateData.coverImage || "") || null;
    if (updateData.sortOrder !== undefined) data.sortOrder = updateData.sortOrder;
    if (updateData.isActive !== undefined) data.isActive = updateData.isActive;

    const album = await db.mediaAlbum.update({ where: { id }, data });
    await db.activityLog.create({
      data: {
        action: "UPDATE",
        entity: "MediaAlbum",
        entityId: id,
        entityName: album.nameAr,
        summary: `تعديل ألبوم إعلامي: ${album.nameAr}`,
        adminId: admin.id,
      },
    });

    return NextResponse.json({ success: true, item: album });
  } catch {
    return serverError();
  }
}

// DELETE — soft-delete (if live) or hard-delete (if already trashed).
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { admin, response } = await requirePermission(req, "media.delete");
    if (response) return response;
    const { id } = await params;

    const existing = await db.mediaAlbum.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    if (!existing.isDeleted) {
      // Soft delete first — items keep their albumId (album is just hidden).
      await db.mediaAlbum.update({
        where: { id },
        data: { isDeleted: true, deletedAt: new Date(), isActive: false },
      });
      return NextResponse.json({
        success: true,
        message: "Moved to trash",
      });
    }

    // Already in trash — hard delete. Media items' albumId is SetNull
    // (per the schema's onDelete: SetNull), so they survive ungrouped.
    await db.mediaAlbum.delete({ where: { id } });
    await db.activityLog.create({
      data: {
        action: "DELETE",
        entity: "MediaAlbum",
        entityId: id,
        entityName: existing.nameAr,
        summary: `حذف نهائي للألبوم: ${existing.nameAr}`,
        adminId: admin.id,
      },
    });
    return NextResponse.json({ success: true });
  } catch {
    return serverError();
  }
}

export async function POST() {
  return methodNotAllowed("GET, PUT, DELETE");
}
