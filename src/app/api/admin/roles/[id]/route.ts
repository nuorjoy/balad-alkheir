import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import {
  requirePermission,
  invalidatePermissionCache,
} from "@/lib/auth";
import { isSystemAdmin } from "@/lib/rbac";
import { methodNotAllowed, badRequest, serverError, getClientIP } from "@/lib/security";
import { logActivity } from "@/lib/services/audit";

// ============================================================
// Roles [id] API
// GET    — fetch a single role + its permissions + admin count  [roles.read]
// PUT    — update role metadata (system roles: only display fields)  [roles.update]
// DELETE — delete a role (system roles are protected)            [roles.delete]
// ============================================================

const roleUpdateSchema = z.object({
  nameAr: z.string().trim().min(2).max(100).optional(),
  nameEn: z.string().trim().min(2).max(100).optional(),
  description: z.string().trim().max(300).optional().or(z.literal("")),
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(9999).optional(),
  // `name` (the snake_case identifier) is intentionally NOT editable — too
  // many places key off it (e.g. isSystemAdmin checks `name === "system_admin"`).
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
      include: {
        permissions: {
          include: { permission: true },
          orderBy: { permission: { name: "asc" } },
        },
        _count: { select: { admins: true } },
      },
    });
    if (!role) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    return NextResponse.json({
      item: {
        id: role.id,
        name: role.name,
        nameAr: role.nameAr,
        nameEn: role.nameEn,
        description: role.description,
        isSystem: role.isSystem,
        isActive: role.isActive,
        sortOrder: role.sortOrder,
        createdAt: role.createdAt.toISOString(),
        updatedAt: role.updatedAt.toISOString(),
        adminsCount: role._count.admins,
        permissions: role.permissions.map((rp) => ({
          id: rp.permission.id,
          name: rp.permission.name,
          nameAr: rp.permission.nameAr,
          nameEn: rp.permission.nameEn,
          module: rp.permission.module,
          description: rp.permission.description,
          isActive: rp.permission.isActive,
        })),
      },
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
    const existing = await db.role.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    // SECURITY (audit V2): deactivating/altering a SYSTEM role
    // (e.g. system_admin) breaks the RBAC foundation — restricted
    // to system admins (DELETE already refuses system roles
    // outright; PUT at least keeps them in trusted hands).
    if (existing.isSystem) {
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

    const result = roleUpdateSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: "Validation failed", details: result.error.issues },
        { status: 400 }
      );
    }

    const data: Record<string, unknown> = {};
    const { nameAr, nameEn, description, isActive, sortOrder } = result.data;
    if (nameAr !== undefined) data.nameAr = nameAr;
    if (nameEn !== undefined) data.nameEn = nameEn;
    if (description !== undefined) data.description = description || null;
    if (isActive !== undefined) data.isActive = isActive;
    if (sortOrder !== undefined) data.sortOrder = sortOrder;

    const updated = await db.role.update({
      where: { id },
      data,
    });

    // Roles' permission set is unchanged here, but admins holding
    // this role may now have a deactivated role — invalidate the
    // permission cache for everyone to be safe.
    invalidatePermissionCache();

    await logActivity({
      action: "UPDATE",
      entity: "Role",
      entityId: id,
      entityName: updated.name,
      summary: `تعديل دور: ${updated.nameAr} (${updated.name})`,
      adminId: admin!.id,
      ipAddress: getClientIP(req),
      userAgent: req.headers.get("user-agent") ?? null,
      beforeData: {
        nameAr: existing.nameAr,
        nameEn: existing.nameEn,
        description: existing.description,
        isActive: existing.isActive,
        sortOrder: existing.sortOrder,
      },
      afterData: data,
    });

    return NextResponse.json({ success: true, item: updated });
  } catch {
    return serverError();
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { admin, response } = await requirePermission(req, "roles.delete");
    if (response) return response;

    const { id } = await params;
    const existing = await db.role.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    // System roles can never be deleted — they're the foundation of the
    // RBAC system (system_admin, admin, executive_director, etc.).
    if (existing.isSystem) {
      return NextResponse.json(
        { error: "System roles cannot be deleted" },
        { status: 403 }
      );
    }

    // Cascade deletes will remove RolePermission + AdminRoleAssignment rows.
    await db.role.delete({ where: { id } });

    invalidatePermissionCache();

    await logActivity({
      action: "DELETE",
      entity: "Role",
      entityId: id,
      entityName: existing.name,
      summary: `حذف دور: ${existing.nameAr} (${existing.name})`,
      adminId: admin!.id,
      ipAddress: getClientIP(req),
      userAgent: req.headers.get("user-agent") ?? null,
      beforeData: {
        name: existing.name,
        nameAr: existing.nameAr,
        nameEn: existing.nameEn,
      },
    });

    return NextResponse.json({ success: true });
  } catch {
    return serverError();
  }
}

export async function POST() {
  return methodNotAllowed("GET, PUT, DELETE");
}
