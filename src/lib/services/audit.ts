import { db } from "@/lib/db";
import type { ActivityAction } from "@prisma/client";

// ============================================================
// Audit logging service
// ------------------------------------------------------------
// Centralizes ActivityLog creation so API routes don't have to
// repeat the boilerplate. Critically: logActivity NEVER throws —
// audit logging is non-critical, and a failed audit entry must
// not fail the user-facing operation that triggered it.
// ============================================================

export interface LogActivityParams {
  action: ActivityAction | string;
  entity: string;
  entityId?: string | null;
  entityName?: string | null;
  summary: string;
  adminId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  beforeData?: unknown;
  afterData?: unknown;
  metadata?: unknown;
}

function serialize(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  try {
    return JSON.stringify(value);
  } catch {
    return null;
  }
}

/**
 * Write an entry to the ActivityLog. Returns the created row on
 * success or `null` on failure (never throws).
 */
export async function logActivity(
  params: LogActivityParams
): Promise<void> {
  try {
    await db.activityLog.create({
      data: {
        action: params.action as ActivityAction,
        entity: params.entity,
        entityId: params.entityId ?? null,
        entityName: params.entityName ?? null,
        summary: params.summary,
        adminId: params.adminId ?? null,
        ipAddress: params.ipAddress ?? null,
        userAgent: params.userAgent ?? null,
        beforeData: serialize(params.beforeData),
        afterData: serialize(params.afterData),
        metadata: serialize(params.metadata),
      },
    });
  } catch {
    // Swallow — audit logging is non-critical.
  }
}
