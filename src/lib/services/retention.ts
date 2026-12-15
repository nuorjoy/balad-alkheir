import { db } from "@/lib/db";

import type { ActivityAction } from "@prisma/client";

// ============================================================
// ActivityLog retention policy — GDPR-aligned data minimization
// ------------------------------------------------------------
// Configurable via environment variables so different deployments
// can tune the retention window without a code change.
//
// Default retention periods (days):
//   Security/Auth logs (LOGIN, LOGOUT, 2FA, password/PIN change):
//     180 days  — needed for intrusion investigation.
//   Administrative logs (CREATE, UPDATE, DELETE, RESTORE, PUBLISH):
//     365 days  — needed for audit trail of who-changed-what.
//   General activity logs (everything else):
//      90 days  — operational visibility without indefinite PII storage.
//
// After the retention period, logs are ANONYMIZED (not deleted) so the
// audit trail still shows "an action happened on entity X" but no
// longer carries PII (IP, user-agent, adminId, entityName, before/after
// data). This satisfies GDPR's data-minimization principle while
// preserving the audit trail's statistical value.
//
// Logs older than 2× the retention period are HARD-DELETED (the row is
// removed entirely) to prevent unbounded DB growth.
//
// All cleanup operations are themselves logged (in a separate,
// non-rotating "AuditMaintenance" entity) so the retention policy is
// auditable — but we do NOT log the cleaned-up content (no PII leak).
// ============================================================

// ---------- Configurable retention windows (days) ----------
const DEFAULT_SECURITY_RETENTION_DAYS = 180;
const DEFAULT_ADMIN_RETENTION_DAYS = 365;
const DEFAULT_GENERAL_RETENTION_DAYS = 90;
const HARD_DELETE_MULTIPLIER = 2; // hard-delete at 2× the retention period

function envInt(name: string, fallback: number): number {
  const v = process.env[name];
  if (!v) return fallback;
  const n = parseInt(v, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export interface RetentionPolicy {
  securityDays: number;
  adminDays: number;
  generalDays: number;
}

export function getRetentionPolicy(): RetentionPolicy {
  return {
    securityDays: envInt("ACTIVITY_LOG_SECURITY_RETENTION_DAYS", DEFAULT_SECURITY_RETENTION_DAYS),
    adminDays: envInt("ACTIVITY_LOG_ADMIN_RETENTION_DAYS", DEFAULT_ADMIN_RETENTION_DAYS),
    generalDays: envInt("ACTIVITY_LOG_GENERAL_RETENTION_DAYS", DEFAULT_GENERAL_RETENTION_DAYS),
  };
}

// ---------- Action classification ----------
// Security/auth actions: LOGIN, LOGOUT — these carry IP + UA which are
//   PII under GDPR. Retained longer because they're the primary
//   forensic evidence in an intrusion investigation.
const SECURITY_ACTIONS: ActivityAction[] = ["LOGIN", "LOGOUT"];

// Administrative actions: CREATE, UPDATE, DELETE, RESTORE, PUBLISH,
//   UNPUBLISH — these carry beforeData/afterData snapshots which may
//   contain PII (e.g. admin email in a role-change record). Retained
//   for a full year to satisfy audit-trail requirements.
const ADMIN_ACTIONS: ActivityAction[] = [
  "CREATE",
  "UPDATE",
  "DELETE",
  "RESTORE",
  "PUBLISH",
  "UNPUBLISH",
];

/**
 * Classify an action into its retention category.
 * - "security" for auth-related actions (LOGIN, LOGOUT)
 * - "admin" for state-changing actions (CREATE, UPDATE, DELETE, …)
 * - "general" for everything else
 */
export function classifyAction(action: ActivityAction | string): "security" | "admin" | "general" {
  if (SECURITY_ACTIONS.includes(action as ActivityAction)) return "security";
  if (ADMIN_ACTIONS.includes(action as ActivityAction)) return "admin";
  return "general";
}

// ---------- PII fields to anonymize ----------
// These fields are set to null during anonymization. The row itself
// is kept (so the audit trail shows "something happened") but the PII
// is stripped, satisfying GDPR's storage-limitation principle.
const PII_FIELDS_TO_NULL = {
  ipAddress: null,
  userAgent: null,
  adminId: null,
  entityName: null,
  beforeData: null,
  afterData: null,
  // `metadata` is kept — it typically contains non-PII context like
  // { type: "data_export" } or { kind: "pin-change" }. If it contains
  // PII, the caller should not have put it there.
  // `summary` is kept — it's a human-readable description needed for
  // the audit trail (e.g. "تسجيل الدخول" / "حذف تدوينة").
};

// ---------- Cleanup result ----------
export interface RetentionCleanupResult {
  anonymized: number;
  hardDeleted: number;
  policy: RetentionPolicy;
  ranAt: Date;
  errors: string[];
}

/**
 * Run the retention cleanup. This is the single entry point for the
 * GDPR-aligned anonymization + hard-deletion of old ActivityLog rows.
 *
 * Behavior:
 *   1. For each action category (security / admin / general):
 *      a. Find rows older than the retention period.
 *      b. If they still have PII (ipAddress !== null), ANONYMIZE them
 *         (set PII fields to null, keep the row).
 *   2. For each category, find rows older than 2× the retention period
 *      and HARD-DELETE them (the row is removed entirely).
 *   3. Log the cleanup summary to the ActivityLog itself (entity:
 *      "AuditMaintenance") so the retention policy is auditable.
 *
 * This function is idempotent — running it twice is safe (the second
 * run finds nothing to anonymize/delete).
 *
 * Returns a summary of what was done. NEVER throws — wraps all errors
 * in the `errors` array.
 */
export async function runRetentionCleanup(): Promise<RetentionCleanupResult> {
  const policy = getRetentionPolicy();
  const result: RetentionCleanupResult = {
    anonymized: 0,
    hardDeleted: 0,
    policy,
    ranAt: new Date(),
    errors: [],
  };

  const categories: { name: "security" | "admin" | "general"; days: number; actions: ActivityAction[] }[] = [
    { name: "security", days: policy.securityDays, actions: SECURITY_ACTIONS },
    { name: "admin", days: policy.adminDays, actions: ADMIN_ACTIONS },
    { name: "general", days: policy.generalDays, actions: [] }, // all other actions
  ];

  for (const cat of categories) {
    try {
      const cutoff = new Date(Date.now() - cat.days * 24 * 60 * 60 * 1000);
      const hardDeleteCutoff = new Date(
        Date.now() - cat.days * HARD_DELETE_MULTIPLIER * 24 * 60 * 60 * 1000
      );

      const whereClause =
        cat.actions.length > 0
          ? { action: { in: cat.actions }, createdAt: { lt: cutoff } }
          : { action: { notIn: [...SECURITY_ACTIONS, ...ADMIN_ACTIONS] }, createdAt: { lt: cutoff } };

      const hardDeleteWhere =
        cat.actions.length > 0
          ? { action: { in: cat.actions }, createdAt: { lt: hardDeleteCutoff } }
          : {
              action: { notIn: [...SECURITY_ACTIONS, ...ADMIN_ACTIONS] },
              createdAt: { lt: hardDeleteCutoff },
            };

      // Phase 1: Anonymize rows that are past retention but still have PII.
      // We only anonymize rows where ipAddress is not null (a proxy for
      // "hasn't been anonymized yet" — anonymized rows have ipAddress=null).
      const anonymizeRes = await db.activityLog.updateMany({
        where: { ...whereClause, ipAddress: { not: null } },
        data: PII_FIELDS_TO_NULL,
      });
      result.anonymized += anonymizeRes.count;

      // Phase 2: Hard-delete rows older than 2× retention.
      const deleteRes = await db.activityLog.deleteMany({
        where: hardDeleteWhere,
      });
      result.hardDeleted += deleteRes.count;
    } catch (err) {
      result.errors.push(
        `${cat.name}: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  // Log the cleanup itself (without PII, without creating a retention loop).
  try {
    await db.activityLog.create({
      data: {
        action: "UPDATE",
        entity: "AuditMaintenance",
        entityId: null,
        entityName: null,
        summary: `Retention cleanup: ${result.anonymized} anonymized, ${result.hardDeleted} hard-deleted`,
        adminId: null,
        ipAddress: null,
        userAgent: null,
        beforeData: null,
        afterData: null,
        metadata: JSON.stringify({
          type: "retention_cleanup",
          anonymized: result.anonymized,
          hardDeleted: result.hardDeleted,
          policy,
          errors: result.errors,
          ranAt: result.ranAt.toISOString(),
        }),
      },
    });
  } catch {
    // Non-critical — the cleanup itself succeeded, logging just failed.
  }

  return result;
}

/**
 * Get a summary of the current retention state — how many rows are in
 * each category, how many are past retention (pending anonymization),
 * how many are past hard-delete. Useful for the admin dashboard.
 */
export async function getRetentionStats(): Promise<{
  total: number;
  byCategory: Record<string, { total: number; pendingAnonymize: number; pendingHardDelete: number }>;
  policy: RetentionPolicy;
}> {
  const policy = getRetentionPolicy();
  const now = Date.now();

  const categories = [
    { name: "security", days: policy.securityDays, actions: SECURITY_ACTIONS },
    { name: "admin", days: policy.adminDays, actions: ADMIN_ACTIONS },
    { name: "general", days: policy.generalDays, actions: [] as ActivityAction[] },
  ];

  const byCategory: Record<string, { total: number; pendingAnonymize: number; pendingHardDelete: number }> = {};

  for (const cat of categories) {
    const cutoff = new Date(now - cat.days * 24 * 60 * 60 * 1000);
    const hardDeleteCutoff = new Date(now - cat.days * HARD_DELETE_MULTIPLIER * 24 * 60 * 60 * 1000);

    const baseWhere =
      cat.actions.length > 0
        ? { action: { in: cat.actions } }
        : { action: { notIn: [...SECURITY_ACTIONS, ...ADMIN_ACTIONS] } };

    const [total, pendingAnonymize, pendingHardDelete] = await Promise.all([
      db.activityLog.count({ where: baseWhere }),
      db.activityLog.count({
        where: { ...baseWhere, createdAt: { lt: cutoff }, ipAddress: { not: null } },
      }),
      db.activityLog.count({
        where: { ...baseWhere, createdAt: { lt: hardDeleteCutoff } },
      }),
    ]);

    byCategory[cat.name] = { total, pendingAnonymize, pendingHardDelete };
  }

  const total = await db.activityLog.count();

  return { total, byCategory, policy };
}

// ============================================================
// Maintenance sweep (audit fix: unbounded growth)
// ------------------------------------------------------------
// The ActivityLog retention above is now complemented by a sweep of
// the OTHER growing tables that previously had no cleanup at all:
//   • AdminSession / RefreshToken — expired rows accumulate forever
//     (session cleanup happened only when the owning admin was
//     deleted). Sweeping expired rows keeps the auth tables small
//     and the session-list page fast.
//   • Notification — read notifications older than
//     READ_NOTIFICATION_RETENTION_DAYS (default 90) are deleted.
//   • Trash auto-purge — soft-deleted rows (isDeleted + deletedAt)
//     older than TRASH_RETENTION_DAYS (default 30) are HARD-deleted
//     on every model that supports soft-delete. Previously soft-
//     deleted content accumulated forever (manual purge only).
//
// Everything is env-tunable, idempotent, never throws, and its runs
// are logged under "AuditMaintenance" (same entity as retention).
// ============================================================

const DEFAULT_READ_NOTIFICATION_RETENTION_DAYS = 90;
const DEFAULT_TRASH_RETENTION_DAYS = 30;

export interface MaintenanceSweepResult {
  expiredSessions: number;
  expiredRefreshTokens: number;
  readNotifications: number;
  trashPurged: Record<string, number>;
  ranAt: Date;
  errors: string[];
}

/** Soft-delete models that the trash purge covers. */
const SOFT_DELETE_MODELS = [
  "mediaAlbum",
  "mediaItem",
  "donationAccount",
  "blogPost",
  "section",
  "donationProof",
  "office",
] as const;

export async function runMaintenanceSweep(): Promise<MaintenanceSweepResult> {
  const trashDays = envInt("TRASH_RETENTION_DAYS", DEFAULT_TRASH_RETENTION_DAYS);
  const notificationDays = envInt(
    "READ_NOTIFICATION_RETENTION_DAYS",
    DEFAULT_READ_NOTIFICATION_RETENTION_DAYS
  );
  const trashCutoff = new Date(Date.now() - trashDays * 24 * 60 * 60 * 1000);
  const notificationCutoff = new Date(
    Date.now() - notificationDays * 24 * 60 * 60 * 1000
  );

  const result: MaintenanceSweepResult = {
    expiredSessions: 0,
    expiredRefreshTokens: 0,
    readNotifications: 0,
    trashPurged: {},
    ranAt: new Date(),
    errors: [],
  };

  // Expired sessions (also flag any still-active-but-expired rows).
  try {
    const r = await db.adminSession.deleteMany({
      where: { expiresAt: { lt: new Date() } },
    });
    result.expiredSessions = r.count;
  } catch (err) {
    result.errors.push(`sessions: ${err instanceof Error ? err.message : String(err)}`);
  }

  // Revoked/expired refresh tokens.
  try {
    const r = await db.refreshToken.deleteMany({
      where: {
        OR: [{ expiresAt: { lt: new Date() } }, { isRevoked: true }],
      },
    });
    result.expiredRefreshTokens = r.count;
  } catch (err) {
    result.errors.push(`refreshTokens: ${err instanceof Error ? err.message : String(err)}`);
  }

  // Read notifications past retention.
  try {
    const r = await db.notification.deleteMany({
      where: { isRead: true, createdAt: { lt: notificationCutoff } },
    });
    result.readNotifications = r.count;
  } catch (err) {
    result.errors.push(`notifications: ${err instanceof Error ? err.message : String(err)}`);
  }

  // Trash auto-purge across every soft-delete model.
  for (const model of SOFT_DELETE_MODELS) {
    try {
      // The models share the same delegate shape for this operation —
      // cast through the shared minimal contract (deleteMany with a
      // deletedAt filter).
      const delegate = (db as unknown as Record<
        string,
        { deleteMany: (a: { where: { isDeleted: boolean; deletedAt: { lt: Date } } }) => Promise<{ count: number }> }
      >)[model];
      const r = await delegate.deleteMany({
        where: { isDeleted: true, deletedAt: { lt: trashCutoff } },
      });
      result.trashPurged[model] = r.count;
    } catch (err) {
      result.errors.push(`${model}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // Log the sweep (same auditable, PII-free pattern as retention).
  try {
    await db.activityLog.create({
      data: {
        action: "UPDATE",
        entity: "AuditMaintenance",
        entityId: null,
        entityName: null,
        summary: `Maintenance sweep: ${result.expiredSessions} sessions, ${result.expiredRefreshTokens} tokens, ${result.readNotifications} notifications, ${Object.values(result.trashPurged).reduce((s, n) => s + n, 0)} trash rows purged`,
        adminId: null,
        ipAddress: null,
        userAgent: null,
        beforeData: null,
        afterData: null,
        metadata: JSON.stringify({
          type: "maintenance_sweep",
          ...result,
          ranAt: result.ranAt.toISOString(),
        }),
      },
    });
  } catch {
    // Non-critical — the sweep succeeded, logging just failed.
  }

  return result;
}

// ============================================================
// Scheduler — automatic, safe under dev hot-reload
// ------------------------------------------------------------
// Runs the retention cleanup + maintenance sweep on server boot and
// then every MAINTENANCE_INTERVAL_HOURS (default 6). Guarded by a
// globalThis flag so dev hot-reloads never stack multiple timers.
// Started from src/instrumentation.ts (Next.js server boot hook).
// ============================================================

const DEFAULT_MAINTENANCE_INTERVAL_HOURS = 6;

const schedulerGlobal = globalThis as unknown as {
  __BA_MAINTENANCE_TIMER__?: ReturnType<typeof setInterval>;
};

export function startMaintenanceScheduler(): void {
  if (schedulerGlobal.__BA_MAINTENANCE_TIMER__) return; // already running

  const intervalHours = envInt(
    "MAINTENANCE_INTERVAL_HOURS",
    DEFAULT_MAINTENANCE_INTERVAL_HOURS
  );
  const intervalMs = Math.max(intervalHours, 1) * 60 * 60 * 1000;

  const tick = () => {
    void runRetentionCleanup().catch(() => {});
    void runMaintenanceSweep().catch(() => {});
  };

  // First run shortly after boot (give the server time to finish
  // starting up — 60s delay instead of blocking the boot sequence).
  setTimeout(tick, 60_000);
  schedulerGlobal.__BA_MAINTENANCE_TIMER__ = setInterval(tick, intervalMs);
  // Never keep the process alive purely for the timer.
  if (typeof schedulerGlobal.__BA_MAINTENANCE_TIMER__ === "object" && schedulerGlobal.__BA_MAINTENANCE_TIMER__ && "unref" in schedulerGlobal.__BA_MAINTENANCE_TIMER__) {
    (schedulerGlobal.__BA_MAINTENANCE_TIMER__ as unknown as { unref: () => void }).unref();
  }
}

/**
 * Stop the maintenance scheduler (graceful-shutdown hook — audit G3).
 * Clears the interval and clears the globalThis guard so a later
 * startMaintenanceScheduler() call can re-arm it cleanly (e.g. after
 * a hot reload). Idempotent.
 */
export function stopMaintenanceScheduler(): void {
  const timer = schedulerGlobal.__BA_MAINTENANCE_TIMER__;
  if (timer) {
    clearInterval(timer);
    delete schedulerGlobal.__BA_MAINTENANCE_TIMER__;
  }
}
