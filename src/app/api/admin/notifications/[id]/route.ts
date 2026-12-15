import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { withAdminAuth } from "@/lib/admin/api";
import { hasPermission } from "@/lib/rbac";
import { z } from "zod";

// ============================================================
// Notifications [id] API — mark read/unread + delete
// ------------------------------------------------------------
// ARCHITECTURE (round 7): all handlers are wrapped with
// `withAdminAuth` — auth, CSRF, rate gates, method allowlist,
// Zod body validation and opaque top-level error containment
// are provided by the shared middleware (src/lib/admin/api.ts);
// the handlers below contain ONLY business logic. These routes
// are plain admin-auth (own inbox semantics) — the per-item
// ownership RBAC (own/broadcast free, others need the
// notifications.* permission) stays inline per record. Verbs
// other than GET/PUT/DELETE are rejected by the wrapper.
// ============================================================

const updateSchema = z.object({
  action: z.enum(["read", "unread"]).optional(),
});

/**
 * Ownership check helper for individual notifications.
 * Returns true if the notification belongs to the requesting admin
 * (adminId === admin.id) OR is a broadcast (adminId === null).
 * For someone else's targeted notification, the caller must separately
 * hold the relevant `notifications.*` permission.
 */
function notifOwnedBy(
  notif: { adminId: string | null },
  adminId: string
): boolean {
  return notif.adminId === null || notif.adminId === adminId;
}

export const GET = withAdminAuth<{ id: string }>(
  async (req, { admin, params }) => {
    // Anyone authed can fetch their own / broadcast notifications.
    // Someone else's targeted notification requires `notifications.read`.
    const { id } = await params;
    const item = await db.notification.findUnique({ where: { id } });
    if (!item) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    if (!notifOwnedBy(item, admin.id)) {
      const allowed = await hasPermission(admin.id, "notifications.read");
      if (!allowed) {
        return NextResponse.json({ error: "Forbidden", code: "FORBIDDEN" }, { status: 403 });
      }
    }
    return NextResponse.json({ item });
  },
  { methods: ["GET"] }
);

export const PUT = withAdminAuth<{ id: string }>(
  async (req, { admin, params, body }) => {
    // Own / broadcast notifications can be toggled without any extra
    // perm (admins marking their own inbox as read). Mutating someone
    // else's notification requires `notifications.update`.
    const { id } = await params;

    const existing = await db.notification.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    // Ownership check — own / broadcast is fine; otherwise need perm.
    if (!notifOwnedBy(existing, admin.id)) {
      const allowed = await hasPermission(admin.id, "notifications.update");
      if (!allowed) {
        return NextResponse.json({ error: "Forbidden", code: "FORBIDDEN" }, { status: 403 });
      }
    }

    const { action } = body as z.infer<typeof updateSchema>;
    const isRead = action === "unread" ? false : true;

    const item = await db.notification.update({
      where: { id },
      data: { isRead },
    });

    return NextResponse.json({ success: true, item });
  },
  { methods: ["PUT"], bodySchema: updateSchema }
);

export const DELETE = withAdminAuth<{ id: string }>(
  async (req, { admin, params }) => {
    // Own / broadcast can be deleted by the owner. Someone else's
    // targeted notification requires `notifications.delete`.
    const { id } = await params;
    const existing = await db.notification.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    if (!notifOwnedBy(existing, admin.id)) {
      const allowed = await hasPermission(admin.id, "notifications.delete");
      if (!allowed) {
        return NextResponse.json({ error: "Forbidden", code: "FORBIDDEN" }, { status: 403 });
      }
    }

    await db.notification.delete({ where: { id } });

    await db.activityLog.create({
      data: {
        action: "DELETE",
        entity: "Notification",
        entityId: id,
        entityName: existing.title,
        summary: `حذف إشعار: ${existing.title}`,
        adminId: admin.id,
      },
    });

    return NextResponse.json({ success: true });
  },
  { methods: ["DELETE"] }
);
