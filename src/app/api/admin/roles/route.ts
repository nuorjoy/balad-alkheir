import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requirePermission, invalidatePermissionCache } from "@/lib/auth";
import { methodNotAllowed, badRequest, serverError } from "@/lib/security";
import { logActivity } from "@/lib/services/audit";
import { getClientIP } from "@/lib/security";

// ============================================================
// Roles API
// GET    — list roles (with permission + admin counts)   [roles.read]
// POST   — create a new custom role                       [roles.create]
// ============================================================

const roleCreateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2)
    .max(60)
    .regex(/^[a-z0-9_]+$/, "Name must be lowercase snake_case"),
  nameAr: z.string().trim().min(2).max(100),
  nameEn: z.string().trim().min(2).max(100),
  description: z.string().trim().max(300).optional().or(z.literal("")),
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(9999).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const { admin, response } = await requirePermission(req, "roles.read");
    if (response) return response;

    const roles = await db.role.findMany({
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      include: {
        _count: {
          select: {
            permissions: true,
            admins: true,
          },
        },
      },
    });

    return NextResponse.json({
      items: roles.map((r) => ({
        id: r.id,
        name: r.name,
        nameAr: r.nameAr,
        nameEn: r.nameEn,
        description: r.description,
        isSystem: r.isSystem,
        isActive: r.isActive,
        sortOrder: r.sortOrder,
        permissionsCount: r._count.permissions,
        adminsCount: r._count.admins,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      })),
      count: roles.length,
    });
  } catch {
    return serverError();
  }
}

export async function POST(req: NextRequest) {
  try {
    const { admin, response } = await requirePermission(req, "roles.create");
    if (response) return response;

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return badRequest("Invalid JSON body");
    }

    const result = roleCreateSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: "Validation failed", details: result.error.issues },
        { status: 400 }
      );
    }

    const { name, nameAr, nameEn, description, isActive, sortOrder } = result.data;

    const existing = await db.role.findUnique({
      where: { name },
      select: { id: true },
    });
    if (existing) {
      return badRequest("Role name already in use");
    }

    const role = await db.role.create({
      data: {
        name,
        nameAr,
        nameEn,
        description: description || null,
        isSystem: false, // API-created roles are never system roles
        isActive: isActive ?? true,
        sortOrder: sortOrder ?? 0,
      },
    });

    await logActivity({
      action: "CREATE",
      entity: "Role",
      entityId: role.id,
      entityName: role.name,
      summary: `إنشاء دور جديد: ${role.nameAr} (${role.name})`,
      adminId: admin!.id,
      ipAddress: getClientIP(req),
      userAgent: req.headers.get("user-agent") ?? null,
      afterData: { name, nameAr, nameEn, description, isActive, sortOrder },
    });

    return NextResponse.json({ success: true, item: role }, { status: 201 });
  } catch {
    return serverError();
  }
}

export async function PUT() {
  return methodNotAllowed("GET, POST");
}

export async function DELETE() {
  return methodNotAllowed("GET, POST");
}

// Suppress unused-import warning for invalidatePermissionCache
// (it's re-exported from auth for convenience but not used here).
void invalidatePermissionCache;
