import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requirePermission, invalidatePermissionCache } from "@/lib/auth";
import { revokeAllOtherSessions } from "@/lib/services/auth-service";
import { methodNotAllowed, badRequest, serverError, forbidden, getClientIP, checkRateLimit, rateLimitResponse } from "@/lib/security";
import { isSystemAdmin, includesSystemAdminRole } from "@/lib/rbac";
import { logActivity } from "@/lib/services/audit";

// ============================================================
// Admin → Roles API
// GET  — list all roles + which are assigned to this admin    [admins.read]
// PUT  — bulk set the admin's role set (assigns new, removes old)  [admins.update]
//        Body: { roleIds: string[] }  (the desired final set)
// ============================================================

const bulkAssignSchema = z.object({
  roleIds: z.array(z.string().min(1).max(40)).max(100),
});

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { response } = await requirePermission(req, "admins.read");
    if (response) return response;

    const { id } = await params;
    const adminRow = await db.admin.findUnique({
      where: { id },
      select: { id: true, nameAr: true, nameEn: true, email: true },
    });
    if (!adminRow) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const allRoles = await db.role.findMany({
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    });
    const assigned = await db.adminRoleAssignment.findMany({
      where: { adminId: id },
      select: { roleId: true },
    });
    const assignedIds = new Set(assigned.map((a) => a.roleId));

    // Effective permissions — the union of permissions across the
    // admin's ASSIGNED roles (only active roles grant permissions).
    // Returned with bilingual names + module so the profile modal can
    // render translated labels grouped by module instead of raw codes.
    const grantedRoleIds = allRoles
      .filter((r) => assignedIds.has(r.id) && r.isActive)
      .map((r) => r.id);
    const effectivePerms = grantedRoleIds.length
      ? await db.rolePermission.findMany({
          where: { roleId: { in: grantedRoleIds } },
          select: {
            permission: {
              select: {
                name: true,
                nameAr: true,
                nameEn: true,
                module: true,
              },
            },
          },
        })
      : [];
    // De-duplicate by permission name (a permission may be granted by
    // several roles) and sort by module → name for a stable, readable
    // grouping in the UI.
    const permByName = new Map<
      string,
      { name: string; nameAr: string; nameEn: string; module: string }
    >();
    for (const rp of effectivePerms) {
      const p = rp.permission;
      if (!permByName.has(p.name)) {
        permByName.set(p.name, {
          name: p.name,
          nameAr: p.nameAr,
          nameEn: p.nameEn,
          module: p.module,
        });
      }
    }
    const permissions = Array.from(permByName.values()).sort((a, b) =>
      a.module === b.module
        ? a.name.localeCompare(b.name)
        : a.module.localeCompare(b.module)
    );

    return NextResponse.json({
      admin: {
        id: adminRow.id,
        nameAr: adminRow.nameAr,
        nameEn: adminRow.nameEn,
        email: adminRow.email,
      },
      // The roles actually assigned to this admin (used by the profile
      // modal). Kept in the same role order as `items` for consistency.
      roles: allRoles
        .filter((r) => assignedIds.has(r.id))
        .map((r) => ({
          id: r.id,
          name: r.name,
          nameAr: r.nameAr,
          nameEn: r.nameEn,
          description: r.description,
          isSystem: r.isSystem,
          isActive: r.isActive,
          sortOrder: r.sortOrder,
        })),
      // Effective (union) permissions with bilingual labels.
      permissions,
      items: allRoles.map((r) => ({
        id: r.id,
        name: r.name,
        nameAr: r.nameAr,
        nameEn: r.nameEn,
        description: r.description,
        isSystem: r.isSystem,
        isActive: r.isActive,
        sortOrder: r.sortOrder,
        assigned: assignedIds.has(r.id),
      })),
      assignedCount: assignedIds.size,
      permissionsCount: permissions.length,
    });
  } catch {
    return serverError();
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // Rate limit: 10 role-set operations per minute per actor — protects
    // against rapid privilege-flipping (also a bcrypt CPU-DoS vector via
    // the isSystemAdmin check).
    const actorIp = getClientIP(req);
    const rl = checkRateLimit(`admins-roles:${actorIp}`, {
      windowMs: 60_000,
      max: 10,
    });
    if (!rl.allowed) return rateLimitResponse(60);

    const { admin: actor, response } = await requirePermission(req, "admins.update");
    if (response) return response;

    const { id } = await params;
    const target = await db.admin.findUnique({
      where: { id },
      select: { id: true, nameAr: true, email: true },
    });
    if (!target) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return badRequest("Invalid JSON body");
    }

    const result = bulkAssignSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: "Validation failed", details: result.error.issues },
        { status: 400 }
      );
    }

    const desiredIds = new Set(result.data.roleIds);

    if (desiredIds.size > 0) {
      const found = await db.role.count({
        where: { id: { in: Array.from(desiredIds) } },
      });
      if (found !== desiredIds.size) {
        return badRequest("One or more roleIds are invalid");
      }
    }

    // SECURITY — privilege escalation guard:
    // If the desired set includes the system_admin role, the ACTOR must
    // already be a system_admin. Otherwise any admin with `admins.update`
    // could grant themselves system_admin and seize full control.
    if (desiredIds.size > 0) {
      const grantsSystemAdmin = await includesSystemAdminRole(
        Array.from(desiredIds)
      );
      if (grantsSystemAdmin) {
        const actorIsSystemAdmin = await isSystemAdmin(actor!.id);
        if (!actorIsSystemAdmin) {
          return forbidden(
            "Only a System Admin can assign the system_admin role"
          );
        }
      }
    }

    // Also prevent a non-system-admin from editing a target who IS a
    // system_admin (would let them strip the role and lock out the owner).
    const targetIsSystemAdmin = await isSystemAdmin(id);
    if (targetIsSystemAdmin && !(await isSystemAdmin(actor!.id))) {
      return forbidden(
        "Only a System Admin can modify another System Admin's roles"
      );
    }

    const current = await db.adminRoleAssignment.findMany({
      where: { adminId: id },
      select: { roleId: true },
    });
    const currentIds = new Set(current.map((a) => a.roleId));

    const toAdd = Array.from(desiredIds).filter((rid) => !currentIds.has(rid));
    const toRemove = Array.from(currentIds).filter((rid) => !desiredIds.has(rid));

    // SQLite doesn't support skipDuplicates on createMany, so we use a
    // sequential transaction with per-row upserts (the @@unique on
    // adminId+roleId makes upsert safe + idempotent).
    await db.$transaction(async (tx) => {
      for (const roleId of toAdd) {
        await tx.adminRoleAssignment.upsert({
          where: { adminId_roleId: { adminId: id, roleId } },
          create: { adminId: id, roleId, assignedBy: actor!.id },
          update: {},
        });
      }
      if (toRemove.length > 0) {
        await tx.adminRoleAssignment.deleteMany({
          where: {
            adminId: id,
            roleId: { in: toRemove },
          },
        });
      }
    });

    // Invalidate the target admin's permission cache (and the actor's
    // if they edited themselves).
    invalidatePermissionCache(id);
    if (actor && actor.id === id) invalidatePermissionCache(actor.id);

    // SECURITY: role change is a security-sensitive account change —
    // revoke ALL of the target admin's other sessions so any session
    // that had the old privilege set is immediately invalidated. They
    // will need to re-authenticate to pick up the new roles.
    // (We revoke ALL because the actor is a different admin — there is
    // no "current session" to preserve for the target.)
    await revokeAllOtherSessions(id).catch(() => {});

    await logActivity({
      action: "UPDATE",
      entity: "Admin",
      entityId: id,
      entityName: target.nameAr,
      summary: `تحديث أدوار المشرف: ${target.nameAr} (+${toAdd.length} / -${toRemove.length})`,
      adminId: actor!.id,
      ipAddress: getClientIP(req),
      userAgent: req.headers.get("user-agent") ?? null,
      beforeData: { roleIds: Array.from(currentIds).sort() },
      afterData: { roleIds: Array.from(desiredIds).sort() },
    });

    return NextResponse.json({
      success: true,
      added: toAdd.length,
      removed: toRemove.length,
      total: desiredIds.size,
    });
  } catch {
    return serverError();
  }
}

export async function POST() {
  return methodNotAllowed("GET, PUT");
}

export async function DELETE() {
  return methodNotAllowed("GET, PUT");
}
