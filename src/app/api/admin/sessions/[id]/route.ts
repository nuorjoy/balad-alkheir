import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAdminFromRequest,
  blockDefaultPasswordAdmin,
} from "@/lib/auth";
import {
  methodNotAllowed,
  serverError,
  badRequest,
  getClientIP,
} from "@/lib/security";
import { csrfCheck } from "@/lib/security";
import { isSystemAdmin } from "@/lib/rbac";
import { logActivity } from "@/lib/services/audit";

// ============================================================
// Admin Sessions — single session revoke
// DELETE — revoke (deactivate) a specific session.
//   - Any admin can revoke their OWN sessions.
//   - Only SUPER_ADMIN can revoke other admins' sessions.
// Auth required.
// ============================================================

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // CSRF defense-in-depth: same-origin enforcement for mutations
    // (mirrors requireAdmin — these routes authenticate via
    // getAdminFromRequest directly, so the check must be re-added).
    const csrf = csrfCheck(req);
    if (csrf) return csrf;

    const admin = await getAdminFromRequest(req);
    if (!admin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    // SECURITY (password-rotation gate): refuse while the seeded default
    // password is still in effect — mirrors the requireAdmin gate for
    // routes that authenticate via getAdminFromRequest directly.
    const defaultPwBlock = blockDefaultPasswordAdmin(admin);
    if (defaultPwBlock) return defaultPwBlock;

    const { id } = await params;
    if (!id) {
      return badRequest("Missing session id");
    }

    // Find the session first to verify ownership.
    const session = await db.adminSession.findUnique({
      where: { id },
      select: { id: true, adminId: true, isActive: true },
    });

    if (!session) {
      return NextResponse.json(
        { error: "Session not found" },
        { status: 404 }
      );
    }

    // Authorization: own session OR system admin.
    const isOwner = session.adminId === admin.id;
    const isSuperAdmin = await isSystemAdmin(admin.id);
    if (!isOwner && !isSuperAdmin) {
      return NextResponse.json(
        { error: "Forbidden — you can only revoke your own sessions" },
        { status: 403 }
      );
    }

    if (!session.isActive) {
      // Already revoked — idempotent success.
      return NextResponse.json({
        success: true,
        alreadyRevoked: true,
      });
    }

    await db.adminSession.update({
      where: { id },
      data: { isActive: false },
    });

    // Audit log
    await logActivity({
      action: "UPDATE",
      entity: "AdminSession",
      entityId: session.id,
      summary: `إلغاء جلسة (${session.id})`,
      adminId: admin.id,
      ipAddress: getClientIP(req),
      userAgent: req.headers.get("user-agent") ?? null,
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
