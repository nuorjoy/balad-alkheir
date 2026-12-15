import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { withAdminAuth } from "@/lib/admin/api";

// ============================================================
// Contact messages API — list (read-only here; mutations on [id])
// ------------------------------------------------------------
// ARCHITECTURE (round 7): the handler is wrapped with
// `withAdminAuth` — method allowlist, CSRF, admin gate rate
// limits, session extraction, RBAC and opaque top-level error
// containment all live in the shared middleware
// (src/lib/admin/api.ts); the handler below is pure business
// logic. Verbs other than GET are rejected by the wrapper.
// ------------------------------------------------------------
// Supported query params:
//   page, limit — pagination
//   isRead (true|false) — filter by read status
//   isReplied (true|false) — filter by replied status
//   isArchived (true|false) — filter by archived status
//   search — free-text across name/phone/email/subject/message
//   fromDate (ISO) — inclusive lower bound on createdAt
//   toDate (ISO) — inclusive upper bound on createdAt
// ============================================================

function parseBool(v: string | null): boolean | undefined {
  if (v === "true") return true;
  if (v === "false") return false;
  return undefined;
}

// GET — list contact messages (with filters)
export const GET = withAdminAuth(
  async (req) => {
    const { searchParams } = new URL(req.url);
    const isReadParam = searchParams.get("isRead");
    const isRepliedParam = searchParams.get("isReplied");
    const isArchivedParam = searchParams.get("isArchived");
    const search = searchParams.get("search");
    const fromDate = searchParams.get("fromDate");
    const toDate = searchParams.get("toDate");
    const page = parseInt(searchParams.get("page") || "1", 10) || 1;
    const limit = Math.min(parseInt(searchParams.get("limit") || "50", 10) || 1, 100);

    const where: Record<string, unknown> = {};
    const isRead = parseBool(isReadParam);
    const isReplied = parseBool(isRepliedParam);
    const isArchived = parseBool(isArchivedParam);
    if (isRead !== undefined) where.isRead = isRead;
    if (isReplied !== undefined) where.isReplied = isReplied;
    if (isArchived !== undefined) where.isArchived = isArchived;
    if (search) {
      where.OR = [
        { name: { contains: search } },
        { phone: { contains: search } },
        { email: { contains: search } },
        { subject: { contains: search } },
        { message: { contains: search } },
      ];
    }
    // Date range filter (inclusive on both bounds)
    const createdAt: Record<string, Date> = {};
    if (fromDate) {
      const d = new Date(fromDate);
      if (!isNaN(d.getTime())) createdAt.gte = d;
    }
    if (toDate) {
      const d = new Date(toDate);
      if (!isNaN(d.getTime())) {
        // Inclusive end-of-day
        d.setHours(23, 59, 59, 999);
        createdAt.lte = d;
      }
    }
    if (Object.keys(createdAt).length > 0) {
      where.createdAt = createdAt;
    }

    const [items, total, unreadCount, archivedCount, readCount] =
      await Promise.all([
        db.contactMessage.findMany({
          where,
          orderBy: { createdAt: "desc" },
          skip: (page - 1) * limit,
          take: limit,
        }),
        db.contactMessage.count({ where }),
        // Global counts (tab-independent) — the tab badges must show
        // true inbox state even when `total` is tab-scoped.
        db.contactMessage.count({ where: { isRead: false, isArchived: false } }),
        db.contactMessage.count({ where: { isArchived: true } }),
        // READ-COUNT FIX: the "Read" tab badge used to be computed
        // client-side as total - unread, which went NEGATIVE/wrong
        // whenever the current tab wasn't "all" (total is tab-scoped,
        // unread is global).
        db.contactMessage.count({ where: { isRead: true, isArchived: false } }),
      ]);

    return NextResponse.json({
      items,
      total,
      unreadCount,
      archivedCount,
      readCount,
      page,
      totalPages: Math.ceil(total / limit),
    });
  },
  { methods: ["GET"], permission: "contact.read" }
);

// Mutations (create/update/delete) handled on /api/admin/contact/[id]
// and /api/contact (public submission).
