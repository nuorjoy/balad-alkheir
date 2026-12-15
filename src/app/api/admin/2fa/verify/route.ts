import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAdminFromRequest,
  blockDefaultPasswordAdmin,
} from "@/lib/auth";
import { revokeAllOtherSessions } from "@/lib/services/auth-service";
import { methodNotAllowed, serverError, badRequest } from "@/lib/security";
import { csrfCheck, checkRateLimit, rateLimitResponse } from "@/lib/security";
import { z } from "zod";
import {
  buildTotp,
  generateBackupCodes,
  serializeBackupCodes,
} from "@/lib/admin/totp";
import { decryptSecret } from "@/lib/crypto-utils";
import { logActivity } from "@/lib/services/audit";

// Verify the 6-digit token and enable 2FA
const verifySchema = z.object({
  token: z.string().length(6).regex(/^\d+$/, "Must be 6 digits"),
});

export async function POST(req: NextRequest) {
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

    // SECURITY (audit V3): TOTP brute-force throttle. These routes
    // authenticate via getAdminFromRequest (bypassing requireAdmin's
    // generic gates) and verify a 6-digit code — without a dedicated
    // limit a stolen cookie could brute-force the code offline-speed.
    // 5 attempts / 5 min / account makes exhaustive search
    // computationally irrelevant (10^6 codes, ~2 years at this rate).
    const totpLimit = checkRateLimit(`2fa-verify:${admin.id}`, {
      windowMs: 5 * 60_000,
      max: 5,
    });
    if (!totpLimit.allowed) {
      return rateLimitResponse(300);
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return badRequest("Invalid body");
    }

    const result = verifySchema.safeParse(body);
    if (!result.success) {
      return badRequest("Invalid token");
    }

    const adminRow = await db.admin.findUnique({
      where: { id: admin.id },
      select: { twoFactorSecret: true, twoFactorEnabled: true, email: true },
    });
    if (!adminRow) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    if (adminRow.twoFactorEnabled) {
      return NextResponse.json({ error: "Already enabled" }, { status: 400 });
    }
    if (!adminRow.twoFactorSecret) {
      return NextResponse.json(
        { error: "No secret found. Call setup first." },
        { status: 400 }
      );
    }

    // SECURITY: decrypt the stored secret before verifying the TOTP code.
    const secretPlain = decryptSecret(adminRow.twoFactorSecret);
    if (!secretPlain) {
      return NextResponse.json(
        { error: "Stored 2FA secret is corrupted. Please re-setup." },
        { status: 500 }
      );
    }

    // Verify token
    const totp = buildTotp(secretPlain);
    const delta = totp.validate({ token: result.data.token, window: 1 });
    if (delta === null) {
      return NextResponse.json({ success: false, error: "Invalid token" }, { status: 400 });
    }

    // SECURITY: generate backup codes with crypto.randomBytes and store
    // them as BCRYPT HASHES (not plaintext). The plaintext codes are
    // returned to the client exactly once so the admin can save them.
    const { plain, hashed } = generateBackupCodes();

    // Enable 2FA + save HASHED backup codes
    await db.admin.update({
      where: { id: admin.id },
      data: {
        twoFactorEnabled: true,
        twoFactorBackupCodes: serializeBackupCodes(hashed),
      },
    });

    // SECURITY: enabling 2FA is a security-sensitive account change.
    // Revoke all OTHER sessions so any stolen cookies elsewhere become
    // invalid; the current session stays so the admin isn't logged out
    // mid-flow. Refresh tokens issued before this point are also revoked.
    await revokeAllOtherSessions(admin.id, admin.sessionId).catch(() => {});

    // Log
    await logActivity({
      action: "UPDATE",
      entity: "Admin",
      entityId: admin.id,
      entityName: admin.nameAr,
      summary: `تفعيل المصادقة الثنائية لـ: ${adminRow.email}`,
      adminId: admin.id,
    });

    return NextResponse.json({ success: true, backupCodes: plain });
  } catch {
    return serverError();
  }
}

export async function GET() {
  return methodNotAllowed("POST");
}
