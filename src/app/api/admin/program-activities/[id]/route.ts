import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import {
  methodNotAllowed,
  serverError,
} from "@/lib/security";
import { logActivity } from "@/lib/services/audit";

// ============================================================
// Program Activity Images [id] API — delete
// ------------------------------------------------------------
// DELETE: removes a single activity image by id.
//         Auth: sections.update
// ============================================================

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { admin, response } = await requirePermission(req, "sections.update");
    if (response) return response;

    const { id } = await params;
    const existing = await db.programActivityImage.findUnique({
      where: { id },
      select: { id: true, programSlug: true, activityIdx: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    await db.programActivityImage.delete({ where: { id } });

    await logActivity({
      action: "DELETE",
      entity: "ProgramActivityImage",
      entityId: existing.id,
      entityName: `${existing.programSlug}#${existing.activityIdx}`,
      summary: `حذف صورة نشاط برنامج: ${existing.programSlug} / نشاط ${existing.activityIdx + 1}`,
      adminId: admin?.id,
    });

    return NextResponse.json({ success: true });
  } catch {
    return serverError();
  }
}

export async function GET() {
  return methodNotAllowed("DELETE");
}

export async function POST() {
  return methodNotAllowed("DELETE");
}

export async function PUT() {
  return methodNotAllowed("DELETE");
}
