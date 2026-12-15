import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { withAdminAuth } from "@/lib/admin/api";
import { getClientIP } from "@/lib/security";
import { z } from "zod";

// ============================================================
// Contact messages [id] API — single + update status + delete
// ------------------------------------------------------------
// ARCHITECTURE (round 7): all handlers are wrapped with
// `withAdminAuth` — auth, CSRF, rate gates, method allowlist,
// Zod body validation and opaque top-level error containment
// are provided by the shared middleware (src/lib/admin/api.ts);
// the handlers below contain ONLY business logic. Verbs other
// than GET/PUT/DELETE are rejected by the wrapper.
// ------------------------------------------------------------
// ATOMICITY: every multi-step mutation below (status change /
// deletion + its audit-log entry) runs inside a single database
// transaction — either both rows are written or neither is. A crash
// mid-way can never leave a mutated row without its audit trail
// (or vice versa). Audit entries include actor id, IP, user agent
// and timestamp (createdAt).

const updateSchema = z.object({
  action: z.enum([
    "read",
    "unread",
    "replied",
    "unreplied",
    "archive",
    "unarchive",
  ]),
});

export const GET = withAdminAuth<{ id: string }>(
  async (req, { admin, params }) => {
    const { id } = await params;
    const item = await db.contactMessage.findUnique({ where: { id } });
    if (!item) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    // Mark as read on first view (if not already) — atomic with the
    // audit entry so a read message ALWAYS carries its audit row.
    if (!item.isRead) {
      await db.$transaction(async (tx) => {
        await tx.contactMessage.update({
          where: { id },
          data: { isRead: true },
        });
        await tx.activityLog.create({
          data: {
            action: "UPDATE",
            entity: "ContactMessage",
            entityId: id,
            entityName: item.name,
            summary: `قراءة رسالة من: ${item.name}`,
            adminId: admin.id,
            ipAddress: getClientIP(req),
            userAgent: req.headers.get("user-agent") ?? null,
          },
        });
      });
      return NextResponse.json({ item: { ...item, isRead: true } });
    }

    return NextResponse.json({ item });
  },
  { methods: ["GET"], permission: "contact.read" }
);

export const PUT = withAdminAuth<{ id: string }>(
  async (req, { admin, params, body }) => {
    const { id } = await params;

    const existing = await db.contactMessage.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const { action } = body as z.infer<typeof updateSchema>;
    const data: {
      isRead?: boolean;
      isReplied?: boolean;
      isArchived?: boolean;
    } = {};
    if (action === "read") data.isRead = true;
    if (action === "unread") data.isRead = false;
    if (action === "replied") {
      data.isReplied = true;
      data.isRead = true; // replying marks as read
    }
    if (action === "unreplied") data.isReplied = false;
    if (action === "archive") data.isArchived = true;
    if (action === "unarchive") data.isArchived = false;

    const item = await db.$transaction(async (tx) => {
      const updated = await tx.contactMessage.update({ where: { id }, data });
      await tx.activityLog.create({
        data: {
          action: "UPDATE",
          entity: "ContactMessage",
          entityId: id,
          entityName: updated.name,
          summary: `تحديث حالة رسالة (${action}): ${updated.name}`,
          adminId: admin.id,
          ipAddress: getClientIP(req),
          userAgent: req.headers.get("user-agent") ?? null,
        },
      });
      return updated;
    });

    return NextResponse.json({ success: true, item });
  },
  { methods: ["PUT"], permission: "contact.update", bodySchema: updateSchema }
);

export const DELETE = withAdminAuth<{ id: string }>(
  async (req, { admin, params }) => {
    const { id } = await params;
    const existing = await db.contactMessage.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    await db.$transaction(async (tx) => {
      await tx.contactMessage.delete({ where: { id } });
      await tx.activityLog.create({
        data: {
          action: "DELETE",
          entity: "ContactMessage",
          entityId: id,
          entityName: existing.name,
          summary: `حذف رسالة من: ${existing.name}`,
          adminId: admin.id,
          ipAddress: getClientIP(req),
          userAgent: req.headers.get("user-agent") ?? null,
        },
      });
    });

    return NextResponse.json({ success: true });
  },
  { methods: ["DELETE"], permission: "contact.delete" }
);
