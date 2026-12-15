import { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { methodNotAllowed, serverError } from "@/lib/security";

// ============================================================
// Activity log API — read-only audit trail (no mutations)
// ============================================================

// GET — list activity logs with filters + pagination
export async function GET(req: NextRequest) {
  try {
    const { response } = await requirePermission(req, "activity.read");
    if (response) return response;

    const { searchParams } = new URL(req.url);
    const entity = searchParams.get("entity");
    const action = searchParams.get("action");
    const adminId = searchParams.get("adminId");
    const search = searchParams.get("search");
    const dateFrom = searchParams.get("dateFrom");
    const dateTo = searchParams.get("dateTo");
    const page = parseInt(searchParams.get("page") || "1", 10) || 1;
    const limit = Math.min(parseInt(searchParams.get("limit") || "50", 10) || 1, 100);

    const where: Record<string, unknown> = {};
    if (entity && entity !== "all") where.entity = entity;
    if (action && action !== "all") where.action = action;
    if (adminId && adminId !== "all") where.adminId = adminId;
    if (search) {
      where.OR = [
        { summary: { contains: search } },
        { entityName: { contains: search } },
        { entity: { contains: search } },
      ];
    }
    if (dateFrom || dateTo) {
      const createdAt: Record<string, Date> = {};
      if (dateFrom) createdAt.gte = new Date(dateFrom);
      if (dateTo) {
        const end = new Date(dateTo);
        // Include entire end day
        end.setHours(23, 59, 59, 999);
        createdAt.lte = end;
      }
      where.createdAt = createdAt;
    }

    const [items, total] = await Promise.all([
      db.activityLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          admin: {
            select: {
              id: true,
              nameAr: true,
              nameEn: true,
              photo: true,
              gender: true,
            },
          },
        },
      }),
      db.activityLog.count({ where }),
    ]);

    // Provide list of distinct entities for filter UI
    const entities = await db.activityLog.findMany({
      distinct: ["entity"],
      select: { entity: true },
      orderBy: { entity: "asc" },
    });

    return NextResponse.json({
      items,
      total,
      page,
      totalPages: Math.ceil(total / limit),
      filters: {
        entities: entities.map((e) => e.entity),
        actions: [
          "CREATE",
          "UPDATE",
          "DELETE",
          "RESTORE",
          "LOGIN",
          "LOGOUT",
          "PUBLISH",
          "UNPUBLISH",
        ],
      },
    });
  } catch {
    return serverError();
  }
}

// Read-only audit log — mutations not allowed
export async function POST() {
  return methodNotAllowed("GET");
}

export async function PUT() {
  return methodNotAllowed("GET");
}

export async function DELETE() {
  return methodNotAllowed("GET");
}
