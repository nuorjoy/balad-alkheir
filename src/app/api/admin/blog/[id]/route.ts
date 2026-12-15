import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { withAdminAuth } from "@/lib/admin/api";
import { badRequest, sanitizeMediaUrl } from "@/lib/security";
import { z } from "zod";
import { parseTagNames, syncBlogPostTags } from "@/lib/tag-utils";

// ============================================================
// Blog [id] API — single + update (incl. publish/unpublish) + delete
// ------------------------------------------------------------
// Round 7 architecture: handlers are wrapped in withAdminAuth
// (src/lib/admin/api.ts) — method allowlist, CSRF, rate gates,
// session, RBAC, Zod body validation and opaque 500 containment
// all live in the shared middleware. The PUT action=delete branch
// keeps its bespoke second requirePermission("blog.delete") RBAC
// escalation check (business logic, unchanged).
// ============================================================

const updateSchema = z.object({
  titleAr: z.string().trim().min(2).max(300).optional(),
  titleEn: z.string().trim().min(2).max(300).optional(),
  // STRICT: excerpts REQUIRED in both languages when saving (the editor
  // always sends the full payload; empty strings now fail validation).
  excerptAr: z.string().trim().min(2).max(1000).optional(),
  excerptEn: z.string().trim().min(2).max(1000).optional(),
  contentAr: z.string().min(1).max(50000).optional(),
  contentEn: z.string().min(1).max(50000).optional(),
  coverImage: z.string().trim().max(500).optional().or(z.literal("")),
  tags: z.string().trim().max(500).optional().or(z.literal("")),
  slug: z.string().trim().max(300).optional().or(z.literal("")),
  isPublished: z.boolean().optional(),
  publishedAt: z.string().optional().or(z.literal("")),
  // authorId intentionally ABSENT from the schema: zod strips unknown
  // keys, so any client-sent authorId is silently discarded. The author
  // of a post NEVER changes on update (auto-author policy — set once at
  // creation from the authenticated admin).
  action: z
    .enum(["update", "delete", "restore", "publish", "unpublish"])
    .optional(),
});

export const GET = withAdminAuth<{ id: string }>(
  async (req, { params }) => {
    const { id } = await params;
    const item = await db.blogPost.findUnique({
      where: { id },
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
    if (!item) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    // Serialize M2M tags into comma-separated string for API compat.
    const tagNames = item.blogPostTags.map((bt) => bt.tag.name);
    const { blogPostTags, ...rest } = item;
    return NextResponse.json({
      item: {
        ...rest,
        tags: tagNames.length > 0 ? tagNames.join(", ") : null,
        tagList: item.blogPostTags.map((bt) => bt.tag),
      },
    });
  },
  { methods: ["GET"], permission: "blog.read" }
);

export const PUT = withAdminAuth<{ id: string }>(
  async (req, { admin, params, body }) => {
    const { id } = await params;
    const { action, ...updateData } = body as z.infer<typeof updateSchema>;

    const existing = await db.blogPost.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    if (action === "delete") {
      // SOFT-DELETE-VIA-PUT BYPASS FIX: even though we already hold
      // blog.update, soft-deleting is a destructive action that must
      // also require blog.delete (the same perm enforced on DELETE).
      // Without this, an editor with only blog.update could soft-delete
      // by hitting PUT {action:"delete"}, bypassing the .delete check.
      const del = await requirePermission(req, "blog.delete");
      if (del.response) return del.response;
      const item = await db.blogPost.update({
        where: { id },
        data: { isDeleted: true, deletedAt: new Date(), isPublished: false },
      });
      await db.activityLog.create({
        data: {
          action: "DELETE",
          entity: "BlogPost",
          entityId: id,
          entityName: item.titleAr,
          summary: `حذف تدوينة: ${item.titleAr}`,
          adminId: admin.id,
        },
      });
      return NextResponse.json({ success: true });
    }

    if (action === "restore") {
      // RESTORE requires the update permission (already checked by the
      // wrapper) — restoring is a state mutation, not a deletion.
      const item = await db.blogPost.update({
        where: { id },
        data: { isDeleted: false, deletedAt: null },
      });
      await db.activityLog.create({
        data: {
          action: "RESTORE",
          entity: "BlogPost",
          entityId: id,
          entityName: item.titleAr,
          summary: `استرجاع تدوينة: ${item.titleAr}`,
          adminId: admin.id,
        },
      });
      return NextResponse.json({ success: true });
    }

    if (action === "publish") {
      const item = await db.blogPost.update({
        where: { id },
        data: {
          isPublished: true,
          publishedAt: existing.publishedAt || new Date(),
        },
      });
      await db.activityLog.create({
        data: {
          action: "PUBLISH",
          entity: "BlogPost",
          entityId: id,
          entityName: item.titleAr,
          summary: `نشر تدوينة: ${item.titleAr}`,
          adminId: admin.id,
        },
      });
      return NextResponse.json({ success: true, item });
    }

    if (action === "unpublish") {
      const item = await db.blogPost.update({
        where: { id },
        data: { isPublished: false },
      });
      await db.activityLog.create({
        data: {
          action: "UNPUBLISH",
          entity: "BlogPost",
          entityId: id,
          entityName: item.titleAr,
          summary: `إخفاء تدوينة: ${item.titleAr}`,
          adminId: admin.id,
        },
      });
      return NextResponse.json({ success: true, item });
    }

    // Regular update
    const data: Record<string, unknown> = {};
    if (updateData.titleAr !== undefined) data.titleAr = updateData.titleAr;
    if (updateData.titleEn !== undefined) data.titleEn = updateData.titleEn;
    if (updateData.excerptAr !== undefined)
      data.excerptAr = updateData.excerptAr || null;
    if (updateData.excerptEn !== undefined)
      data.excerptEn = updateData.excerptEn || null;
    if (updateData.contentAr !== undefined) data.contentAr = updateData.contentAr;
    if (updateData.contentEn !== undefined) data.contentEn = updateData.contentEn;
    if (updateData.coverImage !== undefined)
      // SECURITY FIX (stored XSS): image src — http(s)/site-relative only.
      data.coverImage = sanitizeMediaUrl(updateData.coverImage || "") || null;
    // Sync M2M tags if the `tags` field was provided. The canonical
    // data lives in the BlogPostTag junction; the legacy column stays
    // in sync for transition safety. The sync itself runs INSIDE the
    // update transaction below (audit fix: post update + tag rewrite
    // are atomic — no more half-tagged posts on failure).
    let pendingTagNames: string[] | null = null;
    if (updateData.tags !== undefined) {
      pendingTagNames = parseTagNames(updateData.tags);
      // Keep the legacy column in sync.
      data.tags = updateData.tags || null;
    }
    if (updateData.slug !== undefined && updateData.slug) {
      if (updateData.slug !== existing.slug) {
        const dup = await db.blogPost.findUnique({
          where: { slug: updateData.slug },
          select: { id: true },
        });
        if (dup && dup.id !== id) {
          return badRequest("Slug already in use");
        }
      }
      data.slug = updateData.slug;
    }
    if (updateData.isPublished !== undefined) {
      data.isPublished = updateData.isPublished;
      if (updateData.isPublished && !existing.publishedAt) {
        data.publishedAt = new Date();
      }
    }
    if (updateData.publishedAt !== undefined) {
      data.publishedAt = updateData.publishedAt
        ? new Date(updateData.publishedAt)
        : null;
    }
    // NOTE: authorId is deliberately NOT copied into `data` — the
    // original author is preserved on every update (auto-author policy).

    // ATOMICITY (audit fix): the post update + the M2M tag rewrite run
    // in ONE transaction — a failure mid-sync can no longer leave the
    // post half-tagged.
    const item = await db.$transaction(async (tx) => {
      if (pendingTagNames !== null) {
        await syncBlogPostTags(id, pendingTagNames, tx);
      }
      return tx.blogPost.update({
        where: { id },
        data,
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
    });
    // Serialize M2M tags into comma-separated string for API compat.
    const returnTagNames = item.blogPostTags.map((bt) => bt.tag.name);
    const { blogPostTags: _bpt, ...returnItem } = item;
    const itemWithTags = {
      ...returnItem,
      tags: returnTagNames.length > 0 ? returnTagNames.join(", ") : null,
      tagList: item.blogPostTags.map((bt) => bt.tag),
    };
    await db.activityLog.create({
      data: {
        action: "UPDATE",
        entity: "BlogPost",
        entityId: id,
        entityName: item.titleAr,
        summary: `تعديل تدوينة: ${item.titleAr}`,
        adminId: admin.id,
      },
    });

    return NextResponse.json({ success: true, item });
  },
  { methods: ["PUT"], permission: "blog.update", bodySchema: updateSchema }
);

export const DELETE = withAdminAuth<{ id: string }>(
  async (req, { admin, params }) => {
    // Soft delete first; hard delete if already in trash.
    const { id } = await params;
    const existing = await db.blogPost.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    if (!existing.isDeleted) {
      await db.blogPost.update({
        where: { id },
        data: { isDeleted: true, deletedAt: new Date(), isPublished: false },
      });
      return NextResponse.json({
        success: true,
        message: "Moved to trash",
      });
    }
    await db.blogPost.delete({ where: { id } });
    await db.activityLog.create({
      data: {
        action: "DELETE",
        entity: "BlogPost",
        entityId: id,
        entityName: existing.titleAr,
        summary: `حذف نهائي: ${existing.titleAr}`,
        adminId: admin.id,
      },
    });
    return NextResponse.json({ success: true });
  },
  { methods: ["DELETE"], permission: "blog.delete" }
);
