import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { withAdminAuth } from "@/lib/admin/api";
import { badRequest, sanitizeMediaUrl } from "@/lib/security";
import { z } from "zod";

// ============================================================
// Sections [id] API — single + update + delete
// ------------------------------------------------------------
// Round 7 architecture: handlers are wrapped in withAdminAuth
// (src/lib/admin/api.ts) — method allowlist, CSRF, rate gates,
// session, RBAC, Zod body validation and opaque 500 containment
// all live in the shared middleware. The PUT action=delete branch
// keeps its bespoke second requirePermission("sections.delete")
// RBAC escalation check (business logic, unchanged).
// ============================================================

const updateSchema = z.object({
  name: z.string().trim().min(2).max(200).optional(),
  slug: z.string().trim().min(2).max(200).optional().or(z.literal("")),
  titleAr: z.string().trim().min(2).max(300).optional(),
  titleEn: z.string().trim().min(2).max(300).optional(),
  // 20,000 characters per language — raised from 10,000 so admins can
  // author rich, complete section content.
  // STRICT: content REQUIRED in both languages when saving (the editor
  // sends the full bilingual payload; empty strings now fail).
  contentAr: z.string().trim().min(1).max(20000).optional(),
  contentEn: z.string().trim().min(1).max(20000).optional(),
  headerImage: z.string().max(1000).optional().or(z.literal("")),
  isVisible: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(9999).optional(),
  action: z.enum(["update", "delete", "restore"]).optional(),
});

export const GET = withAdminAuth<{ id: string }>(
  async (req, { params }) => {
    const { id } = await params;
    const item = await db.section.findUnique({ where: { id } });
    if (!item) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    return NextResponse.json({ item });
  },
  { methods: ["GET"], permission: "sections.read" }
);

export const PUT = withAdminAuth<{ id: string }>(
  async (req, { admin, params, body }) => {
    const { id } = await params;
    const { action, ...updateData } = body as z.infer<typeof updateSchema>;

    const existing = await db.section.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    if (action === "delete") {
      // SOFT-DELETE-VIA-PUT BYPASS FIX: PUT {action:"delete"} must
      // require sections.delete — same as the DELETE method.
      const del = await requirePermission(req, "sections.delete");
      if (del.response) return del.response;
      const item = await db.section.update({
        where: { id },
        data: { isDeleted: true, deletedAt: new Date(), isVisible: false },
      });
      await db.activityLog.create({
        data: {
          action: "DELETE",
          entity: "Section",
          entityId: id,
          entityName: item.name,
          summary: `حذف قسم: ${item.name}`,
          adminId: admin.id,
        },
      });
      return NextResponse.json({ success: true });
    }

    if (action === "restore") {
      // RESTORE requires the update permission (already checked by the
      // wrapper).
      const item = await db.section.update({
        where: { id },
        data: { isDeleted: false, deletedAt: null },
      });
      await db.activityLog.create({
        data: {
          action: "RESTORE",
          entity: "Section",
          entityId: id,
          entityName: item.name,
          summary: `استرجاع قسم: ${item.name}`,
          adminId: admin.id,
        },
      });
      return NextResponse.json({ success: true });
    }

    // Regular update
    const data: Record<string, unknown> = {};
    if (updateData.name !== undefined) data.name = updateData.name;
    if (updateData.slug !== undefined && updateData.slug) {
      // Ensure uniqueness if slug changed
      if (updateData.slug !== existing.slug) {
        const dup = await db.section.findUnique({
          where: { slug: updateData.slug },
          select: { id: true },
        });
        if (dup && dup.id !== id) {
          return badRequest("Slug already in use");
        }
      }
      data.slug = updateData.slug;
    }
    if (updateData.titleAr !== undefined) data.titleAr = updateData.titleAr;
    if (updateData.titleEn !== undefined) data.titleEn = updateData.titleEn;
    if (updateData.contentAr !== undefined)
      data.contentAr = updateData.contentAr || null;
    if (updateData.contentEn !== undefined)
      data.contentEn = updateData.contentEn || null;
    if (updateData.headerImage !== undefined)
      data.headerImage = sanitizeMediaUrl(updateData.headerImage || "") || null;
    if (updateData.isVisible !== undefined) data.isVisible = updateData.isVisible;
    if (updateData.sortOrder !== undefined) data.sortOrder = updateData.sortOrder;

    const item = await db.section.update({ where: { id }, data });
    await db.activityLog.create({
      data: {
        action: "UPDATE",
        entity: "Section",
        entityId: id,
        entityName: item.name,
        summary: `تعديل قسم: ${item.name}`,
        adminId: admin.id,
      },
    });

    return NextResponse.json({ success: true, item });
  },
  { methods: ["PUT"], permission: "sections.update", bodySchema: updateSchema }
);

export const DELETE = withAdminAuth<{ id: string }>(
  async (req, { admin, params }) => {
    // Soft delete first; hard delete if already in trash.
    const { id } = await params;
    const existing = await db.section.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    if (!existing.isDeleted) {
      await db.section.update({
        where: { id },
        data: { isDeleted: true, deletedAt: new Date(), isVisible: false },
      });
      return NextResponse.json({
        success: true,
        message: "Moved to trash",
      });
    }
    await db.section.delete({ where: { id } });
    await db.activityLog.create({
      data: {
        action: "DELETE",
        entity: "Section",
        entityId: id,
        entityName: existing.name,
        summary: `حذف نهائي: ${existing.name}`,
        adminId: admin.id,
      },
    });
    return NextResponse.json({ success: true });
  },
  { methods: ["DELETE"], permission: "sections.delete" }
);
