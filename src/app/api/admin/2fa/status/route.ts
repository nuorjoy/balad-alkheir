import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAdminFromRequest,
  blockDefaultPasswordAdmin,
} from "@/lib/auth";
import { serverError, methodNotAllowed } from "@/lib/security";

// ============================================================
// 2FA Status — GET returns whether the calling admin has 2FA
// enabled (and whether backup codes exist). Auth required.
// Used by the SecurityTab UI to render the right state.
// ============================================================

export async function GET(req: NextRequest) {
  try {
    const admin = await getAdminFromRequest(req);
    if (!admin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    // SECURITY (password-rotation gate): refuse while the seeded default
    // password is still in effect — mirrors the requireAdmin gate for
    // routes that authenticate via getAdminFromRequest directly.
    const defaultPwBlock = blockDefaultPasswordAdmin(admin);
    if (defaultPwBlock) return defaultPwBlock;

    const row = await db.admin.findUnique({
      where: { id: admin.id },
      select: {
        twoFactorEnabled: true,
        twoFactorBackupCodes: true,
      },
    });
    if (!row) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    return NextResponse.json({
      enabled: row.twoFactorEnabled,
      hasBackupCodes: !!row.twoFactorBackupCodes && row.twoFactorBackupCodes.length > 0,
    });
  } catch {
    return serverError();
  }
}

export async function POST() {
  return methodNotAllowed("GET");
}
