import { db } from "@/lib/db";
import type { NotificationType } from "@prisma/client";

// ============================================================
// Notification service
// ------------------------------------------------------------
// Thin wrapper around `db.notification` with two convenience
// helpers: `createNotification` (single, optional targeted admin)
// and `notifyAdmins` (broadcast to every active admin).
// ============================================================

export interface CreateNotificationParams {
  type: NotificationType | string;
  title: string;
  message: string;
  link?: string | null;
  adminId?: string | null;
}

/**
 * Create a single notification. Targeted at one admin if `adminId`
 * is provided, otherwise a system broadcast (adminId = null).
 */
export async function createNotification(
  params: CreateNotificationParams
): Promise<void> {
  try {
    await db.notification.create({
      data: {
        type: params.type as NotificationType,
        title: params.title,
        message: params.message,
        link: params.link ?? null,
        adminId: params.adminId ?? null,
      },
    });
  } catch {
    // Non-critical — swallow.
  }
}

/**
 * Broadcast a notification to every active admin (one row per
 * admin). Useful for system-wide events like data exports or
 * new contact messages.
 */
export async function notifyAdmins(params: {
  type: NotificationType | string;
  title: string;
  message: string;
  link?: string | null;
}): Promise<number> {
  try {
    const admins = await db.admin.findMany({
      where: { isActive: true },
      select: { id: true },
    });
    if (admins.length === 0) return 0;

    await db.notification.createMany({
      data: admins.map((a) => ({
        type: params.type as NotificationType,
        title: params.title,
        message: params.message,
        link: params.link ?? null,
        adminId: a.id,
      })),
    });
    return admins.length;
  } catch {
    return 0;
  }
}

/**
 * Get the unread notification count for an admin (for the
 * topbar badge).
 */
export async function getUnreadCount(adminId: string): Promise<number> {
  try {
    return await db.notification.count({
      where: {
        OR: [{ adminId }, { adminId: null }],
        isRead: false,
      },
    });
  } catch {
    return 0;
  }
}
