import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requirePermission, invalidatePermissionCache } from "@/lib/auth";
import { methodNotAllowed, badRequest, serverError, getClientIP } from "@/lib/security";
import { logActivity } from "@/lib/services/audit";

// ============================================================
// Permissions [id] API
// PUT    — update permission metadata (name is NOT editable)   [permissions.update]
// DELETE — delete a permission (cascades through RolePermission) [permissions.delete]
// ============================================================

const permissionUpdateSchema = z.object({
  nameAr: z.string().trim().min(2).max(100).optional(),
  nameEn: z.string().trim().min(2).max(100).optional(),
  description: z.string().trim().max(300).optional().or(z.literal("")),
  isActive: z.boolean().optional(),
});

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { response } = await requirePermission(req, "permissions.read");
    if (response) return response;

    const { id } = await params;
    const permission = await db.permission.findUnique({
      where: { id },
      include: {
        roles: {
          include: { role: { select: { id: true, name: true, nameAr: true, nameEn: true } } },
        },
      },
    });
    if (!permission) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    return NextResponse.json({
      item: {
        id: permission.id,
        name: permission.name,
        nameAr: permission.nameAr,
        nameEn: permission.nameEn,
        module: permission.module,
        description: permission.description,
        isActive: permission.isActive,
        createdAt: permission.createdAt.toISOString(),
        updatedAt: permission.updatedAt.toISOString(),
        roles: permission.roles.map((rp) => rp.role),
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
    const { admin, response } = await requirePermission(req, "permissions.update");
    if (response) return response;

    const { id } = await params;
    const existing = await db.permission.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return badRequest("Invalid JSON body");
    }

    const result = permissionUpdateSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: "Validation failed", details: result.error.issues },
        { status: 400 }
      );
    }

    const data: Record<string, unknown> = {};
    const { nameAr, nameEn, description, isActive } = result.data;
    if (nameAr !== undefined) data.nameAr = nameAr;
    if (nameEn !== undefined) data.nameEn = nameEn;
    if (description !== undefined) data.description = description || null;
    if (isActive !== undefined) data.isActive = isActive;

    const updated = await db.permission.update({
      where: { id },
      data,
    });

    invalidatePermissionCache();

    await logActivity({
      action: "UPDATE",
      entity: "Permission",
      entityId: id,
      entityName: updated.name,
      summary: `تعديل صلاحية: ${updated.nameAr} (${updated.name})`,
      adminId: admin!.id,
      ipAddress: getClientIP(req),
      userAgent: req.headers.get("user-agent") ?? null,
      beforeData: {
        nameAr: existing.nameAr,
        nameEn: existing.nameEn,
        description: existing.description,
        isActive: existing.isActive,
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
    const { admin, response } = await requirePermission(req, "permissions.delete");
    if (response) return response;

    const { id } = await params;
    const existing = await db.permission.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    await db.permission.delete({ where: { id } });

    invalidatePermissionCache();

    await logActivity({
      action: "DELETE",
      entity: "Permission",
      entityId: id,
      entityName: existing.name,
      summary: `حذف صلاحية: ${existing.nameAr} (${existing.name})`,
      adminId: admin!.id,
      ipAddress: getClientIP(req),
      userAgent: req.headers.get("user-agent") ?? null,
      beforeData: { name: existing.name, nameAr: existing.nameAr, module: existing.module },
    });

    return NextResponse.json({ success: true });
  } catch {
    return serverError();
  }
}

export async function POST() {
  return methodNotAllowed("GET, PUT, DELETE");
}
