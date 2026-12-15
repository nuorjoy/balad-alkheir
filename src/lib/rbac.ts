import { db } from "@/lib/db";

// ============================================================
// RBAC — Role-Based Access Control
// ------------------------------------------------------------
// Permission names follow the pattern: `module.action`
//   e.g. "media.create", "donations.read", "settings.update"
//
// Effective permissions for an admin = union of permissions of
// all active roles assigned to that admin (each role's
// permissions are themselves filtered by `isActive`).
//
// A 60-second in-memory cache is used to avoid hammering the DB
// on every API request. Call `invalidatePermissionCache` after
// mutating role/permission assignments.
// ============================================================

interface PermCache {
  adminId: string;
  permissions: Set<string>;
  expiresAt: number;
}

const permCache = new Map<string, PermCache>();
const CACHE_TTL = 60_000; // 60 seconds

// MEMORY HYGIENE: entries for admins who stop requesting would otherwise
// persist for the process lifetime (TTL only guards freshness, not
// deletion). Opportunistically sweep expired entries on every write —
// the same pattern account-verif-lock uses. The cache is bounded by
// distinct active admins, so a full sweep is cheap and rare.
function prunePermCache(): void {
  if (permCache.size === 0) return;
  const now = Date.now();
  for (const [id, entry] of permCache) {
    if (entry.expiresAt <= now) permCache.delete(id);
  }
}

/**
 * Get the effective set of permission names for an admin.
 * Resolves: admin → roles → permissions.
 * Cached for 60s per admin.
 */
export async function getAdminPermissions(
  adminId: string
): Promise<Set<string>> {
  const cached = permCache.get(adminId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.permissions;
  }

  // Query: all roles assigned to admin → all permissions for those roles.
  const assignments = await db.adminRoleAssignment.findMany({
    where: { adminId },
    include: {
      role: {
        include: {
          permissions: {
            include: { permission: true },
          },
        },
      },
    },
  });

  const permissions = new Set<string>();
  for (const assignment of assignments) {
    if (!assignment.role.isActive) continue;
    for (const rp of assignment.role.permissions) {
      if (rp.permission.isActive) {
        permissions.add(rp.permission.name);
      }
    }
  }

  permCache.set(adminId, {
    adminId,
    permissions,
    expiresAt: Date.now() + CACHE_TTL,
  });
  prunePermCache();
  return permissions;
}

/** Check a single permission. */
export async function hasPermission(
  adminId: string,
  permission: string
): Promise<boolean> {
  const perms = await getAdminPermissions(adminId);
  return perms.has(permission);
}

/** Check that the admin has ANY of the given permissions. */
export async function hasAnyPermission(
  adminId: string,
  permissions: string[]
): Promise<boolean> {
  if (permissions.length === 0) return false;
  const perms = await getAdminPermissions(adminId);
  return permissions.some((p) => perms.has(p));
}

/** Check that the admin has ALL of the given permissions. */
export async function hasAllPermissions(
  adminId: string,
  permissions: string[]
): Promise<boolean> {
  if (permissions.length === 0) return true;
  const perms = await getAdminPermissions(adminId);
  return permissions.every((p) => perms.has(p));
}

/**
 * Check if admin has the `system_admin` role (special system-level
 * access — bypasses per-permission checks for trusted operations
 * like data export/import).
 */
export async function isSystemAdmin(adminId: string): Promise<boolean> {
  const count = await db.adminRoleAssignment.count({
    where: {
      adminId,
      role: { name: "system_admin", isActive: true },
    },
  });
  return count > 0;
}

/**
 * Check if any of the given roleIds refers to a system-admin role.
 * Used to prevent privilege escalation: only a current system_admin
 * can grant the system_admin role to another admin.
 */
export async function includesSystemAdminRole(roleIds: string[]): Promise<boolean> {
  if (roleIds.length === 0) return false;
  const count = await db.role.count({
    where: { id: { in: roleIds }, name: "system_admin" },
  });
  return count > 0;
}

/** Role-name constants — avoids magic strings scattered across the codebase. */
export const ROLE_NAMES = {
  SYSTEM_ADMIN: "system_admin",
  EXECUTIVE_DIRECTOR: "executive_director",
  ADMIN: "admin",
  MEDIA_DIRECTOR: "media_director",
  COMMUNICATIONS_OFFICICER: "communications_officer",
  ACCOUNTANT: "accountant",
} as const;

/**
 * Get the role names assigned to an admin (used for display in
 * the /me response, sidebar badges, audit logs, etc.).
 */
export async function getAdminRoleNames(adminId: string): Promise<string[]> {
  const assignments = await db.adminRoleAssignment.findMany({
    where: { adminId, role: { isActive: true } },
    select: { role: { select: { name: true } } },
  });
  return assignments.map((a) => a.role.name);
}

/**
 * Invalidate the permission cache.
 * Pass an adminId to invalidate just one admin's cache; omit to
 * invalidate everything (use after bulk role/permission changes).
 */
export function invalidatePermissionCache(adminId?: string): void {
  if (adminId) {
    permCache.delete(adminId);
  } else {
    permCache.clear();
  }
}
