import { NextRequest, NextResponse } from "next/server";
import { TOTP } from "otpauth";
import { db } from "@/lib/db";
import { getAdminFromRequest,
  blockDefaultPasswordAdmin,
} from "@/lib/auth";
import { revokeAllOtherSessions } from "@/lib/services/auth-service";
import { methodNotAllowed, serverError, badRequest } from "@/lib/security";
import { csrfCheck, checkRateLimit, rateLimitResponse } from "@/lib/security";
import { decryptSecret } from "@/lib/crypto-utils";
import { z } from "zod";

const disableSchema = z.object({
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

    // SECURITY (audit V3): TOTP brute-force throttle. Disabling 2FA
    // revokes the victim's OTHER sessions while keeping the
    // attacker's — a successful brute-force here is high-impact, so
    // the same 5 attempts / 5 min / account ceiling as 2fa/verify
    // applies.
    const totpLimit = checkRateLimit(`2fa-disable:${admin.id}`, {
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

    const result = disableSchema.safeParse(body);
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
    if (!adminRow.twoFactorEnabled) {
      return NextResponse.json({ error: "2FA not enabled" }, { status: 400 });
    }

    // Verify token (decrypt the stored secret first).
    const secretPlain = decryptSecret(adminRow.twoFactorSecret!);
    if (!secretPlain) {
      return NextResponse.json(
        { error: "Stored 2FA secret is corrupted." },
        { status: 500 }
      );
    }
    const totp = new TOTP({
      issuer: "Balad Alkheir",
      label: adminRow.email,
      algorithm: "SHA1",
      digits: 6,
      period: 30,
      secret: secretPlain,
    });

    const delta = totp.validate({ token: result.data.token, window: 1 });
    if (delta === null) {
      return NextResponse.json({ success: false, error: "Invalid token" }, { status: 400 });
    }

    // Disable 2FA
    await db.admin.update({
      where: { id: admin.id },
      data: {
        twoFactorEnabled: false,
        twoFactorSecret: null,
        twoFactorBackupCodes: null,
      },
    });

    // SECURITY: disabling 2FA is a security-sensitive account change —
    // revoke all OTHER sessions so any stolen cookies elsewhere are
    // immediately invalidated.
    await revokeAllOtherSessions(admin.id, admin.sessionId).catch(() => {});

    await db.activityLog.create({
      data: {
        action: "UPDATE",
        entity: "Admin",
        entityId: admin.id,
        entityName: admin.nameAr,
        summary: `تعطيل المصادقة الثنائية لـ: ${adminRow.email}`,
        adminId: admin.id,
      },
    }).catch(() => {});

    return NextResponse.json({ success: true });
  } catch {
    return serverError();
  }
}

export async function GET() {
  return methodNotAllowed("POST");
}
