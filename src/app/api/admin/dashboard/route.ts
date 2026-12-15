import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import type { Notification } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { methodNotAllowed, serverError } from "@/lib/security";
import { NextResponse } from "next/server";

// ============================================================
// Dashboard stats — real-time data from database
// ------------------------------------------------------------
// The dashboard runs ~20 aggregate queries per request which is
// expensive on SQLite. The PII-FREE aggregates (counts + charts)
// are cached for 60 seconds at the module level (per-process;
// fine for single-instance deployments). Auth is still checked
// every request — only the data is cached.
//
// RBAC (security fix, audit V1): the "recent" feeds carry person
// data (donor names, contact senders, admin activity, admin
// notifications) — they are computed PER REQUEST and each feed is
// gated by its module read permission (donations.read /
// contact.read / activity.read / notifications.read). A
// low-privilege admin keeps a working dashboard (aggregate counts
// + charts) but never sees donor/contact PII they can't access
// elsewhere. The response SHAPE is unchanged — unauthorized feeds
// are simply empty arrays.
// ============================================================

const DASHBOARD_CACHE_TTL_MS = 60_000; // 60s

interface DashboardCacheEntry {
  // PII-free aggregates (stats + charts + generatedAt).
  data: Record<string, unknown>;
  expiresAt: number;
}
let dashboardCache: DashboardCacheEntry | null = null;

// Feed row types (match the exact Prisma query shapes in
// buildRecentFeeds — used to type the empty-array branches).
type ActivityFeedItem = Prisma.ActivityLogGetPayload<{
  include: {
    admin: {
      select: { nameAr: true; nameEn: true; photo: true; gender: true };
    };
  };
}>;
type NotificationFeedItem = Notification; // full row (no select)
type MessageFeedItem = Prisma.ContactMessageGetPayload<{
  select: { id: true; name: true; subject: true; isRead: true; createdAt: true };
}>;
type ProofFeedItem = Prisma.DonationProofGetPayload<{
  select: {
    id: true;
    donorName: true;
    method: true;
    amount: true;
    currency: true;
    status: true;
    createdAt: true;
  };
}>;

// Build the YYYY-MM-DD day key for a Date in LOCAL time (the same
// convention the frontend uses to render the trend axis). Using UTC
// via toISOString() would shift late-evening activity to the next day
// for non-UTC deployments.
function dayKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export async function GET(req: NextRequest) {
  try {
    // Dashboard is available to any authed admin; the PII feeds
    // below are additionally gated by module read permissions.
    const { admin, response } = await requireAdmin(req);
    if (response) return response;

    // ---- 60s in-memory cache of the PII-FREE aggregates ----
    // (auth + RBAC are enforced per request above / below).
    // The Premium refresh button sends ?fresh=1 to BYPASS the cache
    // read: the user explicitly asked for the newest data, so the
    // full aggregate query set re-runs and the cache is re-stamped
    // (user round 9 — "fetch new data with high accuracy").
    const now = Date.now();
    const wantsFresh = req.nextUrl.searchParams.get("fresh") === "1";
    if (
      !wantsFresh &&
      dashboardCache &&
      dashboardCache.expiresAt > now
    ) {
      // Cache hit: the PII-free aggregates come from the cache; the
      // permission-gated recent feeds are still built per request.
      const recent = await buildRecentFeeds(admin);
      return NextResponse.json({ ...dashboardCache.data, recent });
    }

    // Run all counts in parallel for speed
    const [
      mediaCount,
      publishedMediaCount,
      donationCount,
      activeDonationCount,
      adminCount,
      activeAdminCount,
      subscriberCount,
      activeSubscriberCount,
      blogCount,
      publishedBlogCount,
      sectionCount,
      messageCount,
      unreadMessageCount,
      notificationCount,
      unreadNotificationCount,
      activityCount,
      proofCount,
      pendingProofCount,
    ] = await Promise.all([
      db.mediaItem.count({ where: { isDeleted: false } }),
      db.mediaItem.count({ where: { isDeleted: false, isPublished: true } }),
      db.donationAccount.count({ where: { isDeleted: false } }),
      db.donationAccount.count({ where: { isDeleted: false, isActive: true } }),
      db.admin.count(),
      db.admin.count({ where: { isActive: true } }),
      db.newsletterSubscriber.count(),
      db.newsletterSubscriber.count({ where: { isActive: true } }),
      db.blogPost.count({ where: { isDeleted: false } }),
      db.blogPost.count({ where: { isDeleted: false, isPublished: true } }),
      db.section.count({ where: { isDeleted: false } }),
      db.contactMessage.count(),
      db.contactMessage.count({ where: { isRead: false } }),
      db.notification.count(),
      db.notification.count({ where: { isRead: false } }),
      db.activityLog.count(),
      db.donationProof.count({ where: { isDeleted: false } }),
      db.donationProof.count({
        where: { isDeleted: false, status: "PENDING" },
      }),
    ]);

    // Recent activity trend (last 7 days) — timestamps only (no
    // PII), so it stays in the cached aggregate section.
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

    // Activity trend (last 7 days) — group by DAY, not by timestamp.
    // SQLite + Prisma doesn't support date_trunc, so we fetch the raw
    // createdAt values and bucket them in JS. The previous groupBy on
    // `createdAt` returned one row per distinct timestamp (i.e. one per
    // log entry), which made the loop below correct but extremely
    // wasteful — it iterated N rows to produce 7 buckets.
    const recentActivityCreatedAt = await db.activityLog.findMany({
      where: { createdAt: { gte: sevenDaysAgo } },
      select: { createdAt: true },
    });

    // Aggregate by day (local time — see dayKey()).
    const dayMap = new Map<string, number>();
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - i);
      dayMap.set(dayKey(d), 0);
    }
    for (const entry of recentActivityCreatedAt) {
      const key = dayKey(entry.createdAt);
      if (dayMap.has(key)) {
        dayMap.set(key, dayMap.get(key)! + 1);
      }
    }

    // Media by category breakdown
    const mediaByCategory = await db.mediaItem.groupBy({
      by: ["category"],
      _count: true,
      where: { isDeleted: false },
    });

    // Fetch all active media categories so the dashboard can show
    // custom colors + localized labels (not just the 4 default ones).
    const mediaCategories = await db.mediaCategoryModel.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: {
        name: true,
        nameAr: true,
        nameEn: true,
        color: true,
        icon: true,
      },
    });

    // PII-free aggregate payload (counts + charts) — this is what
    // the 60s cache stores. The permission-gated recent feeds are
    // appended per request below.
    const payload = {
      stats: {
        media: { total: mediaCount, published: publishedMediaCount },
        donations: { total: donationCount, active: activeDonationCount },
        admins: { total: adminCount, active: activeAdminCount },
        subscribers: { total: subscriberCount, active: activeSubscriberCount },
        blog: { total: blogCount, published: publishedBlogCount },
        sections: { total: sectionCount },
        messages: { total: messageCount, unread: unreadMessageCount },
        notifications: { total: notificationCount, unread: unreadNotificationCount },
        activity: { total: activityCount },
        proofs: { total: proofCount, pending: pendingProofCount },
      },
      charts: {
        activityTrend: Array.from(dayMap.entries()).map(([date, count]) => ({
          date,
          count,
        })),
        mediaByCategory: mediaByCategory.map((c) => ({
          category: c.category,
          count: c._count,
        })),
        // Active categories (with custom colors + labels) — used by the
        // dashboard to render the breakdown chart for custom categories.
        mediaCategories,
      },
      generatedAt: new Date().toISOString(),
    };

    // Refresh the in-memory cache. We stamp generatedAt AFTER the
    // queries so the cached payload's "as of" reflects when the data
    // was actually fetched (not when the cache returns it).
    dashboardCache = {
      data: payload,
      expiresAt: Date.now() + DASHBOARD_CACHE_TTL_MS,
    };

    // The recent feeds are permission-gated per admin (never cached
    // across users — see buildRecentFeeds).
    const recent = await buildRecentFeeds(admin);
    return NextResponse.json({ ...payload, recent });
  } catch {
    return serverError();
  }
}

/**
 * Permission-gated "recent" feeds (PII). Computed PER REQUEST —
 * never cached across admins. Each feed is returned only when the
 * caller holds the module's read permission; otherwise it is an
 * empty array (the dashboard UI renders an empty state).
 */
async function buildRecentFeeds(admin: { id: string }) {
  const [canActivity, canNotifications, canContact, canDonations] =
    await Promise.all([
      hasPermission(admin.id, "activity.read"),
      hasPermission(admin.id, "notifications.read"),
      hasPermission(admin.id, "contact.read"),
      hasPermission(admin.id, "donations.read"),
    ]);

  const [recentActivity, recentNotifications, recentMessages, recentProofs] =
    (await Promise.all([
      canActivity
        ? db.activityLog.findMany({
            take: 10,
            orderBy: { createdAt: "desc" },
            include: {
              admin: {
                select: { nameAr: true, nameEn: true, photo: true, gender: true },
              },
            },
          })
        : Promise.resolve([]),
      canNotifications
        ? db.notification.findMany({
            take: 5,
            orderBy: { createdAt: "desc" },
          })
        : Promise.resolve([]),
      canContact
        ? db.contactMessage.findMany({
            take: 5,
            orderBy: { createdAt: "desc" },
            select: {
              id: true,
              name: true,
              subject: true,
              isRead: true,
              createdAt: true,
            },
          })
        : Promise.resolve([]),
      canDonations
        ? db.donationProof.findMany({
            where: { isDeleted: false },
            take: 5,
            orderBy: { createdAt: "desc" },
            select: {
              id: true,
              donorName: true,
              method: true,
              amount: true,
              currency: true,
              status: true,
              createdAt: true,
            },
          })
        : Promise.resolve([]),
    ])) as [
      ActivityFeedItem[],
      NotificationFeedItem[],
      MessageFeedItem[],
      ProofFeedItem[],
    ];

  return {
    activity: recentActivity.map((a) => ({
      id: a.id,
      action: a.action,
      entity: a.entity,
      summary: a.summary,
      createdAt: a.createdAt,
      admin: a.admin
        ? {
            nameAr: a.admin.nameAr,
            nameEn: a.admin.nameEn,
            photo: a.admin.photo,
            gender: a.admin.gender,
          }
        : null,
    })),
    notifications: recentNotifications,
    messages: recentMessages,
    proofs: recentProofs,
  };
}

export async function POST() {
  return methodNotAllowed("GET");
}
