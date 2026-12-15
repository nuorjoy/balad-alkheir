import { NextRequest, NextResponse } from "next/server";
import { Secret } from "otpauth";
import { db } from "@/lib/db";
import { getAdminFromRequest,
  blockDefaultPasswordAdmin,
} from "@/lib/auth";
import { methodNotAllowed, serverError } from "@/lib/security";
import { csrfCheck } from "@/lib/security";
import { encryptSecret } from "@/lib/crypto-utils";

// Generate a new TOTP secret for 2FA setup (does NOT enable 2FA yet)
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

    // Don't allow re-setup if already enabled
    const adminRow = await db.admin.findUnique({
      where: { id: admin.id },
      select: { twoFactorEnabled: true },
    });
    if (adminRow?.twoFactorEnabled) {
      return NextResponse.json(
        { error: "2FA is already enabled. Disable it first." },
        { status: 400 }
      );
    }

    // Generate a new secret
    const secret = new Secret({ size: 20 });
    const secretBase32 = secret.base32;

    // SECURITY: store the secret ENCRYPTED at rest (AES-256-GCM) so a DB
    // read alone cannot be used to generate valid TOTP codes. The plaintext
    // is returned to the client exactly once here for QR setup.
    await db.admin.update({
      where: { id: admin.id },
      data: { twoFactorSecret: encryptSecret(secretBase32) },
    });

    // Build otpauth URI
    const issuer = "Balad Alkheir";
    const label = encodeURIComponent(`${issuer}:${admin.email}`);
    const uri = `otpauth://totp/${label}?secret=${secretBase32}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;

    return NextResponse.json({
      secret: secretBase32,
      qrCodeUrl: uri,
      manualEntry: secretBase32,
    });
  } catch {
    return serverError();
  }
}

export async function GET() {
  return methodNotAllowed("POST");
}
