import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAnyPermission } from "@/lib/auth";
import {
  methodNotAllowed,
  badRequest,
  serverError,
  sanitizeMediaUrl,
} from "@/lib/security";
import { logActivity } from "@/lib/services/audit";
import { z } from "zod";

// ============================================================
// Program Activity Images API — list + create/replace
// ------------------------------------------------------------
// GET:  ?slug=humanitarian-response → returns images for one
//                                  program (or all if omitted)
//       Auth: sections.read OR media.read
// POST: { programSlug, activityIdx, imageUrl }
//       Upserts the image for a (programSlug, activityIdx) pair.
//       Auth: sections.update OR media.create
// ============================================================

const PROGRAM_SLUGS = [
  "humanitarian-response",
  "womens-empowerment",
  "capacity-building",
  "peaceful-coexistence",
  "entrepreneurship",
] as const;

const upsertSchema = z.object({
  programSlug: z.enum(PROGRAM_SLUGS),
  activityIdx: z.number().int().min(0).max(10),
  imageUrl: z.string().trim().min(1).max(1000),
});

export async function GET(req: NextRequest) {
  try {
    const { response } = await requireAnyPermission(req, [
      "sections.read",
      "media.read",
    ]);
    if (response) return response;

    const { searchParams } = new URL(req.url);
    const slug = searchParams.get("slug") || undefined;

    const where: Record<string, unknown> = {};
    if (slug) where.programSlug = slug;

    const items = await db.programActivityImage.findMany({
      where,
      orderBy: [
        { programSlug: "asc" },
        { activityIdx: "asc" },
      ],
    });

    return NextResponse.json({ items });
  } catch {
    return serverError();
  }
}

export async function POST(req: NextRequest) {
  try {
    const { admin, response } = await requireAnyPermission(req, [
      "sections.update",
      "media.create",
    ]);
    if (response) return response;

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return badRequest("Invalid JSON body");
    }

    const result = upsertSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: "Validation failed", details: result.error.issues },
        { status: 400 },
      );
    }

    const { programSlug, activityIdx } = result.data;
    // SECURITY FIX (stored XSS): activity images render as <img src>
    // on the public program pages — http(s)/site-relative paths only.
    const imageUrl = sanitizeMediaUrl(result.data.imageUrl) || "";

    const item = await db.programActivityImage.upsert({
      where: {
        programSlug_activityIdx: {
          programSlug,
          activityIdx,
        },
      },
      create: {
        programSlug,
        activityIdx,
        imageUrl,
      },
      update: {
        imageUrl,
      },
    });

    await logActivity({
      action: "UPDATE",
      entity: "ProgramActivityImage",
      entityId: item.id,
      entityName: `${programSlug}#${activityIdx}`,
      summary: `صورة نشاط برنامج: ${programSlug} / نشاط ${activityIdx + 1}`,
      adminId: admin?.id,
    });

    return NextResponse.json({ success: true, item });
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
