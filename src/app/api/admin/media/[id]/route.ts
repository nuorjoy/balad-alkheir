import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { withAdminAuth } from "@/lib/admin/api";
import { badRequest, sanitizeMediaUrl } from "@/lib/security";
import { z } from "zod";

// ============================================================
// Media [id] API — single + update + delete
// ------------------------------------------------------------
// Round 7 architecture: handlers are wrapped in withAdminAuth
// (src/lib/admin/api.ts) — method allowlist, CSRF, rate gates,
// session, RBAC, Zod body validation and opaque 500 containment
// all live in the shared middleware. The PUT action=delete branch
// keeps its bespoke second requirePermission("media.delete") RBAC
// escalation check (business logic, unchanged).
// ============================================================

const updateSchema = z.object({
  // Allow empty titles (batch-uploaded untitled items / clearing a title).
  title: z.string().trim().max(200).optional().or(z.literal("")),
  titleEn: z.string().trim().max(200).optional().or(z.literal("")),
  description: z.string().max(1000).optional().or(z.literal("")),
  descriptionEn: z.string().max(1000).optional().or(z.literal("")),
  type: z.enum(["PHOTO", "VIDEO"]).optional(),
  // Category is now a String key — must match a MediaCategoryModel row.
  // Existence is validated below when provided.
  category: z.string().trim().min(1).max(50).optional(),
  src: z.string().trim().max(500).optional(),
  thumbnail: z.string().trim().max(500).optional().or(z.literal("")),
  location: z.string().trim().max(200).optional().or(z.literal("")),
  locationEn: z.string().trim().max(200).optional().or(z.literal("")),
  date: z.string().optional(),
  isPublished: z.boolean().optional(),
  // albumId: empty string = clear album; non-empty = reassign.
  albumId: z.string().trim().max(100).optional().or(z.literal("")),
  action: z.enum(["update", "delete", "restore", "toggle-publish"]).optional(),
});

/**
 * URL-safety gate for media sources — blocks `javascript:` / `data:` /
 * protocol-relative (`//host`) / traversal values that would become
 * stored XSS in the public gallery. Empty string ("clear the field")
 * stays empty; anything unsafe-but-nonempty returns null (reject).
 */
function safeMediaSource(raw: string): string | null {
  if (raw === "") return "";
  const cleaned = sanitizeMediaUrl(raw);
  return cleaned.length > 0 ? cleaned : null;
}

export const GET = withAdminAuth<{ id: string }>(
  async (req, { params }) => {
    const { id } = await params;
    const item = await db.mediaItem.findUnique({
      where: { id },
      include: { album: true },
    });
    if (!item) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    return NextResponse.json({ item });
  },
  { methods: ["GET"], permission: "media.read" }
);

export const PUT = withAdminAuth<{ id: string }>(
  async (req, { admin, ip, params, body }) => {
    const { id } = await params;
    const { action, ...updateData } = body as z.infer<typeof updateSchema>;

    const existing = await db.mediaItem.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    if (action === "delete") {
      // SOFT-DELETE-VIA-PUT BYPASS FIX: PUT {action:"delete"} must
      // require media.delete — same as the DELETE method.
      const del = await requirePermission(req, "media.delete");
      if (del.response) return del.response;
      await db.$transaction(async (tx) => {
        const updated = await tx.mediaItem.update({
          where: { id },
          data: { isDeleted: true, deletedAt: new Date(), isPublished: false },
        });
        await tx.activityLog.create({
          data: {
            action: "DELETE",
            entity: "MediaItem",
            entityId: id,
            entityName: updated.title,
            summary: `حذف وسيلة إعلامية: ${updated.title}`,
            adminId: admin.id,
            ipAddress: ip,
            userAgent: req.headers.get("user-agent") ?? null,
          },
        });
        return updated;
      });
      return NextResponse.json({ success: true });
    }

    if (action === "restore") {
      // RESTORE requires the update permission (already checked by the
      // wrapper).
      await db.$transaction(async (tx) => {
        const updated = await tx.mediaItem.update({
          where: { id },
          data: { isDeleted: false, deletedAt: null },
        });
        await tx.activityLog.create({
          data: {
            action: "RESTORE",
            entity: "MediaItem",
            entityId: id,
            entityName: updated.title,
            summary: `استرجاع وسيلة إعلامية: ${updated.title}`,
            adminId: admin.id,
            ipAddress: ip,
            userAgent: req.headers.get("user-agent") ?? null,
          },
        });
        return updated;
      });
      return NextResponse.json({ success: true });
    }

    if (action === "toggle-publish") {
      const item = await db.$transaction(async (tx) => {
        const updated = await tx.mediaItem.update({
          where: { id },
          data: { isPublished: !existing.isPublished },
        });
        await tx.activityLog.create({
          data: {
            action: updated.isPublished ? "PUBLISH" : "UNPUBLISH",
            entity: "MediaItem",
            entityId: id,
            entityName: updated.title,
            summary: `${updated.isPublished ? "نشر" : "إخفاء"}: ${updated.title}`,
            adminId: admin.id,
            ipAddress: ip,
            userAgent: req.headers.get("user-agent") ?? null,
          },
        });
        return updated;
      });
      return NextResponse.json({ success: true, item });
    }

    // Regular update
    const data: Record<string, unknown> = {};

    // STRICT REQUIRED FIELDS (full edit only): when the client sends a
    // full "update" payload (the edit modal always does), the bilingual
    // content fields must be complete — Arabic AND English — because
    // English visitors read the En fields on the public site. A missing
    // language would publish a half-empty card. (The batch-upload POST
    // path stays lenient by design — items are staged untitled and
    // curated afterwards through THIS endpoint, which now enforces
    // completeness on save.)
    const isFullEdit =
      updateData.title !== undefined ||
      updateData.titleEn !== undefined ||
      updateData.description !== undefined ||
      updateData.descriptionEn !== undefined ||
      updateData.location !== undefined ||
      updateData.locationEn !== undefined;
    if (isFullEdit) {
      const bilingualMissing: string[] = [];
      const mergedTitle =
        updateData.title !== undefined ? updateData.title : existing.title;
      const mergedTitleEn =
        updateData.titleEn !== undefined ? updateData.titleEn : existing.titleEn;
      const mergedDesc =
        updateData.description !== undefined
          ? updateData.description
          : existing.description;
      const mergedDescEn =
        updateData.descriptionEn !== undefined
          ? updateData.descriptionEn
          : existing.descriptionEn;
      const mergedLoc =
        updateData.location !== undefined ? updateData.location : existing.location;
      const mergedLocEn =
        updateData.locationEn !== undefined
          ? updateData.locationEn
          : existing.locationEn;
      if (!mergedTitle?.trim()) bilingualMissing.push("title");
      if (!mergedTitleEn?.trim()) bilingualMissing.push("titleEn");
      if (!mergedDesc?.trim()) bilingualMissing.push("description");
      if (!mergedDescEn?.trim()) bilingualMissing.push("descriptionEn");
      if (!mergedLoc?.trim()) bilingualMissing.push("location");
      if (!mergedLocEn?.trim()) bilingualMissing.push("locationEn");
      if (bilingualMissing.length > 0) {
        return NextResponse.json(
          {
            error: `Required bilingual fields are empty: ${bilingualMissing.join(", ")}. Fill both Arabic and English before saving.`,
          },
          { status: 400 }
        );
      }
    }

    if (updateData.title !== undefined) data.title = updateData.title;
    if (updateData.titleEn !== undefined)
      data.titleEn = updateData.titleEn || null;
    if (updateData.description !== undefined)
      data.description = updateData.description || null;
    if (updateData.descriptionEn !== undefined)
      data.descriptionEn = updateData.descriptionEn || null;
    if (updateData.type !== undefined) data.type = updateData.type;
    if (updateData.category !== undefined) {
      // Validate category exists (referential integrity without FK)
      const catExists = await db.mediaCategoryModel.findUnique({
        where: { name: updateData.category },
      });
      if (!catExists) {
        return NextResponse.json(
          { error: `Unknown category: ${updateData.category}` },
          { status: 400 }
        );
      }
      data.category = updateData.category;
    }
    if (updateData.src !== undefined) {
      // SECURITY (stored XSS): validate the new source URL.
      const safe = safeMediaSource(updateData.src);
      if (safe === null) return badRequest("Invalid media source URL");
      data.src = safe;
    }
    if (updateData.thumbnail !== undefined) {
      // Empty string clears the field; anything else must be URL-safe.
      const safe = safeMediaSource(updateData.thumbnail);
      if (safe === null) return badRequest("Invalid thumbnail URL");
      data.thumbnail = safe === "" ? null : safe;
    }
    if (updateData.location !== undefined)
      data.location = updateData.location || null;
    if (updateData.locationEn !== undefined)
      data.locationEn = updateData.locationEn || null;
    if (updateData.date !== undefined) data.date = new Date(updateData.date);
    if (updateData.isPublished !== undefined)
      data.isPublished = updateData.isPublished;
    if (updateData.albumId !== undefined) {
      // Empty string → clear album (set to null).
      if (updateData.albumId === "") {
        data.albumId = null;
      } else {
        // Validate album existence.
        const album = await db.mediaAlbum.findUnique({
          where: { id: updateData.albumId },
        });
        if (!album || album.isDeleted) {
          return NextResponse.json(
            { error: "Unknown or deleted album" },
            { status: 400 }
          );
        }
        data.albumId = album.id;
      }
    }

    const item = await db.$transaction(async (tx) => {
      const updated = await tx.mediaItem.update({
        where: { id },
        data,
        include: { album: true },
      });
      await tx.activityLog.create({
        data: {
          action: "UPDATE",
          entity: "MediaItem",
          entityId: id,
          entityName: updated.title,
          summary: `تعديل وسيلة إعلامية: ${updated.title}`,
          adminId: admin.id,
          ipAddress: ip,
          userAgent: req.headers.get("user-agent") ?? null,
        },
      });
      return updated;
    });

    return NextResponse.json({ success: true, item });
  },
  { methods: ["PUT"], permission: "media.update", bodySchema: updateSchema }
);

export const DELETE = withAdminAuth<{ id: string }>(
  async (req, { admin, ip, params }) => {
    // Soft delete via PUT with action=delete is preferred.
    // This hard-deletes only if item is already soft-deleted.
    const { id } = await params;
    const existing = await db.mediaItem.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    if (!existing.isDeleted) {
      // Soft delete first
      await db.mediaItem.update({
        where: { id },
        data: { isDeleted: true, deletedAt: new Date() },
      });
      return NextResponse.json({
        success: true,
        message: "Moved to trash",
      });
    }
    // Already in trash — hard delete (atomic with the audit entry)
    await db.$transaction(async (tx) => {
      await tx.mediaItem.delete({ where: { id } });
      await tx.activityLog.create({
        data: {
          action: "DELETE",
          entity: "MediaItem",
          entityId: id,
          entityName: existing.title,
          summary: `حذف نهائي: ${existing.title}`,
          adminId: admin.id,
          ipAddress: ip,
          userAgent: req.headers.get("user-agent") ?? null,
        },
      });
    });
    return NextResponse.json({ success: true });
  },
  { methods: ["DELETE"], permission: "media.delete" }
);
