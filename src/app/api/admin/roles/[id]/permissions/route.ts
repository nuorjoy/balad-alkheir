import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requirePermission, invalidatePermissionCache } from "@/lib/auth";
import { isSystemAdmin } from "@/lib/rbac";
import { methodNotAllowed, badRequest, serverError, getClientIP } from "@/lib/security";
import { logActivity } from "@/lib/services/audit";

// ============================================================
// Role → Permissions API
// GET  — list all permissions assigned to a role (+ which are active)  [roles.read]
// PUT  — bulk set the role's permission set (assigns new, removes old)  [roles.update]
//        Body: { permissionIds: string[] }  (the desired final set)
// ============================================================

const bulkAssignSchema = z.object({
  permissionIds: z.array(z.string().min(1).max(40)).max(500),
});

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { response } = await requirePermission(req, "roles.read");
    if (response) return response;

    const { id } = await params;
    const role = await db.role.findUnique({
      where: { id },
      select: { id: true, name: true, nameAr: true, isSystem: true },
    });
    if (!role) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    // Return ALL permissions, with a flag indicating which are assigned
    // to this role. Lets the UI render a single checklist.
    const allPermissions = await db.permission.findMany({
      orderBy: [{ module: "asc" }, { name: "asc" }],
    });
    const assigned = await db.rolePermission.findMany({
      where: { roleId: id },
      select: { permissionId: true },
    });
    const assignedIds = new Set(assigned.map((rp) => rp.permissionId));

    return NextResponse.json({
      role: {
        id: role.id,
        name: role.name,
        nameAr: role.nameAr,
        isSystem: role.isSystem,
      },
      items: allPermissions.map((p) => ({
        id: p.id,
        name: p.name,
        nameAr: p.nameAr,
        nameEn: p.nameEn,
        module: p.module,
        description: p.description,
        isActive: p.isActive,
        assigned: assignedIds.has(p.id),
      })),
      // ROUND 28 precision fix: the explicit ids of the role's
      // ACTUAL assignments. The modal previously fell back to
      // `items.map(p => p.id)` (ALL permission ids — since `items`
      // carries every permission with an `assigned` flag), which
      // pre-checked all 48 boxes for every role and a careless save
      // granted e.g. the Admin role the roles.*/permissions.*
      // management rights it must never hold.
      permissionIds: Array.from(assignedIds),
      assignedCount: assignedIds.size,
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
    const { admin, response } = await requirePermission(req, "roles.update");
    if (response) return response;

    const { id } = await params;
    const role = await db.role.findUnique({
      where: { id },
      select: { id: true, name: true, nameAr: true, isSystem: true },
    });
    if (!role) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    // SECURITY (audit V2): the permission set of a SYSTEM role is the
    // RBAC foundation. Rewriting it lets any roles.update holder
    // grant system_admin every permission (self-escalation) or strip
    // it (sabotage). System-role permission changes are restricted
    // to system admins.
    if (role.isSystem) {
      const superAdmin = await isSystemAdmin(admin!.id);
      if (!superAdmin) {
        return NextResponse.json(
          {
            error: "System roles can only be modified by a system admin",
          },
          { status: 403 }
        );
      }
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

    const desiredIds = new Set(result.data.permissionIds);

    // Verify all permissionIds exist (defensive — UI shouldn't send bogus ids).
    if (desiredIds.size > 0) {
      const found = await db.permission.count({
        where: { id: { in: Array.from(desiredIds) } },
      });
      if (found !== desiredIds.size) {
        return badRequest("One or more permissionIds are invalid");
      }
    }

    // Fetch current assignments for the diff.
    const current = await db.rolePermission.findMany({
      where: { roleId: id },
      select: { permissionId: true },
    });
    const currentIds = new Set(current.map((rp) => rp.permissionId));

    const toAdd = Array.from(desiredIds).filter((pid) => !currentIds.has(pid));
    const toRemove = Array.from(currentIds).filter((pid) => !desiredIds.has(pid));

    // SQLite doesn't support skipDuplicates on createMany, so we use a
    // sequential transaction with per-row upserts (the @@unique on
    // roleId+permissionId makes upsert safe + idempotent).
    await db.$transaction(async (tx) => {
      for (const permissionId of toAdd) {
        await tx.rolePermission.upsert({
          where: { roleId_permissionId: { roleId: id, permissionId } },
          create: { roleId: id, permissionId, assignedBy: admin!.id },
          update: {},
        });
      }
      if (toRemove.length > 0) {
        await tx.rolePermission.deleteMany({
          where: {
            roleId: id,
            permissionId: { in: toRemove },
          },
        });
      }
    });

    invalidatePermissionCache();

    await logActivity({
      action: "UPDATE",
      entity: "Role",
      entityId: id,
      entityName: role.name,
      summary: `تحديث صلاحيات دور: ${role.nameAr} (+${toAdd.length} / -${toRemove.length})`,
      adminId: admin!.id,
      ipAddress: getClientIP(req),
      userAgent: req.headers.get("user-agent") ?? null,
      beforeData: { permissionIds: Array.from(currentIds).sort() },
      afterData: { permissionIds: Array.from(desiredIds).sort() },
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
