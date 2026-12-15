import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { withAdminAuth } from "@/lib/admin/api";
import { z } from "zod";

// ============================================================
// Newsletter [id] API — activate/deactivate + delete
// ------------------------------------------------------------
// Round 7 architecture: handlers are wrapped in withAdminAuth
// (src/lib/admin/api.ts) — method allowlist, CSRF, rate gates,
// session, RBAC, Zod body validation and opaque 500 containment
// all live in the shared middleware.
// ============================================================

const updateSchema = z.object({
  action: z.enum(["activate", "deactivate"]),
});

export const GET = withAdminAuth<{ id: string }>(
  async (req, { params }) => {
    const { id } = await params;
    const item = await db.newsletterSubscriber.findUnique({ where: { id } });
    if (!item) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    return NextResponse.json({ item });
  },
  { methods: ["GET"], permission: "newsletter.read" }
);

export const PUT = withAdminAuth<{ id: string }>(
  async (req, { admin, params, body }) => {
    const { id } = await params;
    const { action } = body as z.infer<typeof updateSchema>;

    const existing = await db.newsletterSubscriber.findUnique({
      where: { id },
    });
    if (!existing) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const isActive = action === "activate";

    const item = await db.newsletterSubscriber.update({
      where: { id },
      data: { isActive },
    });

    await db.activityLog.create({
      data: {
        action: "UPDATE",
        entity: "NewsletterSubscriber",
        entityId: id,
        entityName: item.email,
        summary: isActive
          ? `تفعيل مشترك: ${item.email}`
          : `تعطيل مشترك: ${item.email}`,
        adminId: admin.id,
      },
    });

    return NextResponse.json({ success: true, item });
  },
  { methods: ["PUT"], permission: "newsletter.update", bodySchema: updateSchema }
);

export const DELETE = withAdminAuth<{ id: string }>(
  async (req, { admin, params }) => {
    const { id } = await params;
    const existing = await db.newsletterSubscriber.findUnique({
      where: { id },
    });
    if (!existing) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    await db.newsletterSubscriber.delete({ where: { id } });

    await db.activityLog.create({
      data: {
        action: "DELETE",
        entity: "NewsletterSubscriber",
        entityId: id,
        entityName: existing.email,
        summary: `حذف مشترك: ${existing.email}`,
        adminId: admin.id,
      },
    });

    return NextResponse.json({ success: true });
  },
  { methods: ["DELETE"], permission: "newsletter.delete" }
);
