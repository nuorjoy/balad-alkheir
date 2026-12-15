import { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { methodNotAllowed, serverError } from "@/lib/security";

// ============================================================
// Newsletter Messages API — list all sent messages
// Auth required.
// Returns: { items, total, page, totalPages }
// Each item includes the `sentBy` Admin relation (nameAr, nameEn,
// photo, gender) so the UI can render a localized "sent by" label
// with the appropriate avatar fallback.
// ============================================================

export async function GET(req: NextRequest) {
  try {
    const { response } = await requirePermission(req, "newsletter.read");
    if (response) return response;

    const { searchParams } = new URL(req.url);
    const page = parseInt(searchParams.get("page") || "1", 10) || 1;
    const limit = Math.min(
      parseInt(searchParams.get("limit") || "20", 10) || 1,
      100
    );

    const [items, total] = await Promise.all([
      db.newsletterMessage.findMany({
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          sentBy: {
            select: {
              id: true,
              nameAr: true,
              nameEn: true,
              photo: true,
              gender: true,
              adminRoles: {
                select: {
                  role: {
                    select: {
                      id: true,
                      name: true,
                      nameAr: true,
                      nameEn: true,
                      isSystem: true,
                    },
                  },
                },
              },
            },
          },
        },
      }),
      db.newsletterMessage.count(),
    ]);

    return NextResponse.json({
      items: items.map((m) => ({
        ...m,
        sentBy: m.sentBy
          ? {
              ...m.sentBy,
              roles: m.sentBy.adminRoles.map((ar) => ar.role),
              adminRoles: undefined,
            }
          : null,
      })),
      total,
      page,
      totalPages: Math.ceil(total / limit),
    });
  } catch {
    return serverError();
  }
}

export async function POST() {
  return methodNotAllowed("GET");
}

export async function PUT() {
  return methodNotAllowed("GET");
}

export async function DELETE() {
  return methodNotAllowed("GET");
}
