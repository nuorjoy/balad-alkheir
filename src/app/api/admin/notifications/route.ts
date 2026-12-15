import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { withAdminAuth } from "@/lib/admin/api";
import { badRequest } from "@/lib/security";
import { z } from "zod";

// ============================================================
// Notifications API — list (with filters) + create + mark-all-read
// ------------------------------------------------------------
// ARCHITECTURE (round 7): handlers are wrapped with
// `withAdminAuth` — method allowlist, CSRF, admin gate rate
// limits, session extraction, RBAC, Zod body validation and
// opaque top-level error containment all live in the shared
// middleware (src/lib/admin/api.ts); the handlers below contain
// ONLY business logic. GET is a plain admin-auth route (own
// inbox — no RBAC permission), POST requires
// `notifications.create`, PATCH (mark-all-read) is a plain
// admin-auth route (own inbox). Verbs other than GET/POST/PATCH
// are rejected by the wrapper.
// ============================================================

const notificationSchema = z.object({
  type: z.enum([
    "INFO",
    "SUCCESS",
    "WARNING",
    "ERROR",
    "NEW_MESSAGE",
    "NEW_SUBSCRIBER",
    "NEW_DONATION",
    "SYSTEM",
  ]),
  title: z.string().trim().min(2).max(200),
  message: z.string().trim().min(1).max(1000),
  link: z.string().trim().max(500).optional().or(z.literal("")),
  adminId: z.string().trim().max(100).optional().or(z.literal("")),
});

// PATCH body schema — mark all unread notifications (scoped to
// the current admin's inbox) as read in a SINGLE atomic DB update.
// The previous client-side loop (one PUT per notification) was
// O(n) requests + O(n) round-trips — slow, rate-limit-prone, and
// gave the "no change, takes time, no result" symptom the user
// reported. This endpoint does the whole thing in one DB roundtrip.
const markAllReadSchema = z.object({
  action: z.literal("markAllRead"),
});

// GET — list notifications (filter by isRead, type)
export const GET = withAdminAuth(
  async (req, { admin }) => {
    // Notifications shown here are already scoped to the current admin
    // (own + broadcasts); any authed admin can see their own inbox.
    const { searchParams } = new URL(req.url);
    const isReadParam = searchParams.get("isRead");
    const type = searchParams.get("type");
    const page = parseInt(searchParams.get("page") || "1", 10) || 1;
    const limit = Math.min(parseInt(searchParams.get("limit") || "50", 10) || 1, 100);

    const where: Record<string, unknown> = {};
    // Show notifications targeted to this admin or broadcast (null adminId)
    where.OR = [{ adminId: admin.id }, { adminId: null }];
    if (isReadParam === "true") where.isRead = true;
    if (isReadParam === "false") where.isRead = false;
    if (type && type !== "all") where.type = type;

    const [items, total] = await Promise.all([
      db.notification.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      db.notification.count({ where }),
    ]);

    // Include unread count for the current admin
    const unreadCount = await db.notification.count({
      where: {
        OR: [{ adminId: admin.id }, { adminId: null }],
        isRead: false,
      },
    });

    return NextResponse.json({
      items,
      total,
      page,
      totalPages: Math.ceil(total / limit),
      unreadCount,
    });
  },
  { methods: ["GET"] }
);

// POST — create notification
export const POST = withAdminAuth(
  async (req, { admin, body }) => {
    const data = body as z.infer<typeof notificationSchema>;

    // If adminId provided, verify it exists
    if (data.adminId) {
      const target = await db.admin.findUnique({
        where: { id: data.adminId },
        select: { id: true },
      });
      if (!target) {
        return badRequest("Target admin not found");
      }
    }

    const item = await db.notification.create({
      data: {
        type: data.type,
        title: data.title,
        message: data.message,
        link: data.link || null,
        adminId: data.adminId || null,
      },
    });

    await db.activityLog.create({
      data: {
        action: "CREATE",
        entity: "Notification",
        entityId: item.id,
        entityName: item.title,
        summary: `إنشاء إشعار: ${item.title}`,
        adminId: admin.id,
      },
    });

    return NextResponse.json({ success: true, item }, { status: 201 });
  },
  { methods: ["POST"], permission: "notifications.create", bodySchema: notificationSchema }
);

// PATCH — mark ALL unread notifications in the current admin's
// inbox as read, in a SINGLE atomic DB update. The previous
// client-side loop (one PUT per notification) was O(n) requests
// + O(n) round-trips — slow, rate-limit-prone, and gave the
// "no change, takes time, no result" symptom. This endpoint does
// the whole thing in one DB roundtrip + returns the exact count
// updated (so the toast shows a precise number).
//
// RBAC: plain admin-auth (own inbox — no permission needed). The
// where clause scopes the update to the current admin's inbox
// (own notifications + broadcasts), so a low-privilege admin
// can't mark another admin's inbox as read.
export const PATCH = withAdminAuth(
  async (req, { admin, body }) => {
    const data = body as z.infer<typeof markAllReadSchema>;
    // The withAdminAuth wrapper already validated `action === "markAllRead"`
    // via the bodySchema, but the literal check is belt-and-suspenders.
    if (data.action !== "markAllRead") {
      return badRequest("Invalid action");
    }

    // Single atomic update — scoped to the current admin's inbox
    // (own notifications + broadcasts). Returns the count of rows
    // updated (Prisma's updateMany returns { count }).
    const result = await db.notification.updateMany({
      where: {
        OR: [{ adminId: admin.id }, { adminId: null }],
        isRead: false,
      },
      data: { isRead: true },
    });

    return NextResponse.json({
      success: true,
      updatedCount: result.count,
    });
  },
  { methods: ["PATCH"], bodySchema: markAllReadSchema }
);
