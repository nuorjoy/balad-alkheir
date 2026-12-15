import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { withAdminAuth } from "@/lib/admin/api";
import { z } from "zod";

// ============================================================
// Media Categories [id] API — update + delete
// ------------------------------------------------------------
// Default categories (isDefault = true) cannot be deleted, but can
// be renamed / re-colored / hidden. A category that still has media
// items using it cannot be deleted (return 409 with a hint).
//
// Round 7 architecture: handlers are wrapped in withAdminAuth
// (src/lib/admin/api.ts) — method allowlist, CSRF, rate gates,
// session, RBAC, Zod body validation and opaque 500 containment
// all live in the shared middleware. GET passes NO permission
// option (plain admin auth — the category dropdown lookups are for
// every authed admin, same requireAdmin gate as before); PUT and
// DELETE gate on settings.update (no dedicated
// `media_categories.*` permission exists in the seed).
// ============================================================

const updateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2)
    .max(50)
    .regex(/^[A-Z][A-Z0-9_]*$/, "Name must be UPPER_SNAKE_CASE")
    .optional(),
  nameAr: z.string().trim().min(1).max(80).optional(),
  nameEn: z.string().trim().min(1).max(80).optional(),
  color: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, "Color must be #RRGGBB")
    .optional(),
  icon: z.string().trim().min(1).max(60).optional(),
  sortOrder: z.number().int().min(0).max(9999).optional(),
  isActive: z.boolean().optional(),
});

export const GET = withAdminAuth<{ id: string }>(
  async (req, { params }) => {
    const { id } = await params;
    const item = await db.mediaCategoryModel.findUnique({ where: { id } });
    if (!item) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    return NextResponse.json({ item });
  },
  { methods: ["GET"] }
);

export const PUT = withAdminAuth<{ id: string }>(
  async (req, { admin, params, body }) => {
    const { id } = await params;
    const incoming = body as z.infer<typeof updateSchema>;

    const existing = await db.mediaCategoryModel.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const data: Record<string, unknown> = {};

    // If renaming the key (name), cascade-rename MediaItem.category.
    // ATOMICITY (audit fix): the category rename + the media-item
    // cascade now run in ONE transaction — a failure mid-cascade can
    // no longer leave a half-renamed state (category updated but items
    // pointing at the old key, or vice versa).
    let renameCascade: { from: string; to: string } | null = null;
    if (incoming.name !== undefined && incoming.name !== existing.name) {
      // Enforce uniqueness on the new name
      const conflict = await db.mediaCategoryModel.findUnique({
        where: { name: incoming.name },
      });
      if (conflict && conflict.id !== id) {
        return NextResponse.json(
          { error: "Category name already exists" },
          { status: 409 }
        );
      }
      data.name = incoming.name;
      renameCascade = { from: existing.name, to: incoming.name };
    }
    if (incoming.nameAr !== undefined) data.nameAr = incoming.nameAr;
    if (incoming.nameEn !== undefined) data.nameEn = incoming.nameEn;
    if (incoming.color !== undefined) data.color = incoming.color;
    if (incoming.icon !== undefined) data.icon = incoming.icon;
    if (incoming.sortOrder !== undefined) data.sortOrder = incoming.sortOrder;
    if (incoming.isActive !== undefined) data.isActive = incoming.isActive;

    const item = await db.$transaction(async (tx) => {
      if (renameCascade) {
        // Cascade-update all media items using the old name (inside
        // the transaction — atomic with the category rename above).
        await tx.mediaItem.updateMany({
          where: { category: renameCascade.from },
          data: { category: renameCascade.to },
        });
      }
      return tx.mediaCategoryModel.update({ where: { id }, data });
    });

    await db.activityLog.create({
      data: {
        action: "UPDATE",
        entity: "MediaCategoryModel",
        entityId: id,
        entityName: item.nameAr,
        summary: `تعديل فئة إعلامية: ${item.nameAr}`,
        adminId: admin.id,
      },
    });

    return NextResponse.json({ success: true, item });
  },
  // Same gate as the collection route — category management is a
  // settings-level op.
  { methods: ["PUT"], permission: "settings.update", bodySchema: updateSchema }
);

export const DELETE = withAdminAuth<{ id: string }>(
  async (req, { admin, params }) => {
    const { id } = await params;
    const existing = await db.mediaCategoryModel.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    if (existing.isDefault) {
      return NextResponse.json(
        { error: "Default categories cannot be deleted" },
        { status: 400 }
      );
    }
    // Check if any media items still use this category
    const usageCount = await db.mediaItem.count({
      where: { category: existing.name, isDeleted: false },
    });
    if (usageCount > 0) {
      return NextResponse.json(
        {
          error: `Cannot delete: ${usageCount} media item(s) still use this category. Move them first.`,
        },
        { status: 409 }
      );
    }

    await db.mediaCategoryModel.delete({ where: { id } });

    await db.activityLog.create({
      data: {
        action: "DELETE",
        entity: "MediaCategoryModel",
        entityId: id,
        entityName: existing.nameAr,
        summary: `حذف فئة إعلامية: ${existing.nameAr}`,
        adminId: admin.id,
      },
    });

    return NextResponse.json({ success: true });
  },
  { methods: ["DELETE"], permission: "settings.update" }
);
