import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { methodNotAllowed, badRequest, serverError } from "@/lib/security";
import { logActivity } from "@/lib/services/audit";
import { getClientIP } from "@/lib/security";

// ============================================================
// Permissions API
// GET    — list all permissions, grouped by module      [permissions.read]
// POST   — create a custom permission                   [permissions.create]
// ============================================================

const permissionCreateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(3)
    .max(60)
    .regex(
      /^[a-z0-9_]+\.[a-z0-9_]+$/,
      "Permission name must be in `module.action` snake_case"
    ),
  nameAr: z.string().trim().min(2).max(100),
  nameEn: z.string().trim().min(2).max(100),
  module: z
    .string()
    .trim()
    .min(2)
    .max(40)
    .regex(/^[a-z0-9_]+$/, "Module must be lowercase snake_case"),
  description: z.string().trim().max(300).optional().or(z.literal("")),
  isActive: z.boolean().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const { response } = await requirePermission(req, "permissions.read");
    if (response) return response;

    const permissions = await db.permission.findMany({
      orderBy: [{ module: "asc" }, { name: "asc" }],
      include: { _count: { select: { roles: true } } },
    });

    // Group by module for the UI.
    const byModule = new Map<
      string,
      Array<{
        id: string;
        name: string;
        nameAr: string;
        nameEn: string;
        description: string | null;
        isActive: boolean;
        rolesCount: number;
      }>
    >();

    for (const p of permissions) {
      const arr = byModule.get(p.module) ?? [];
      arr.push({
        id: p.id,
        name: p.name,
        nameAr: p.nameAr,
        nameEn: p.nameEn,
        description: p.description,
        isActive: p.isActive,
        rolesCount: p._count.roles,
      });
      byModule.set(p.module, arr);
    }

    return NextResponse.json({
      items: permissions.map((p) => ({
        id: p.id,
        name: p.name,
        nameAr: p.nameAr,
        nameEn: p.nameEn,
        module: p.module,
        description: p.description,
        isActive: p.isActive,
        rolesCount: p._count.roles,
      })),
      grouped: Array.from(byModule.entries()).map(([module, perms]) => ({
        module,
        permissions: perms,
      })),
      count: permissions.length,
    });
  } catch {
    return serverError();
  }
}

export async function POST(req: NextRequest) {
  try {
    const { admin, response } = await requirePermission(req, "permissions.create");
    if (response) return response;

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return badRequest("Invalid JSON body");
    }

    const result = permissionCreateSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: "Validation failed", details: result.error.issues },
        { status: 400 }
      );
    }

    const { name, nameAr, nameEn, module, description, isActive } = result.data;

    const existing = await db.permission.findUnique({
      where: { name },
      select: { id: true },
    });
    if (existing) {
      return badRequest("Permission name already in use");
    }

    const permission = await db.permission.create({
      data: {
        name,
        nameAr,
        nameEn,
        module,
        description: description || null,
        isActive: isActive ?? true,
      },
    });

    await logActivity({
      action: "CREATE",
      entity: "Permission",
      entityId: permission.id,
      entityName: permission.name,
      summary: `إنشاء صلاحية جديدة: ${permission.nameAr} (${permission.name})`,
      adminId: admin!.id,
      ipAddress: getClientIP(req),
      userAgent: req.headers.get("user-agent") ?? null,
      afterData: { name, nameAr, nameEn, module, description, isActive },
    });

    return NextResponse.json({ success: true, item: permission }, { status: 201 });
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
