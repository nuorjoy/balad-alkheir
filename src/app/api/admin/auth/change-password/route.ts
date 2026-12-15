import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import {
  getAdminFromRequest,
  hashPassword,
  verifyPassword,
} from "@/lib/auth";
import { revokeAllOtherSessions } from "@/lib/services/auth-service";
import {
  badRequest,
  serverError,
  methodNotAllowed,
  getClientIP,
  checkRateLimit,
  rateLimitResponse,
} from "@/lib/security";
import { csrfCheck } from "@/lib/security";
import { logActivity } from "@/lib/services/audit";
import {
  validatePasswordPolicy,
  PASSWORD_MAX_LENGTH,
  type PasswordRuleCode,
} from "@/lib/password-policy";

// ============================================================
// Change Password API
// POST { currentPassword, newPassword } → verifies current,
// validates the new password against the STRICT shared policy
// (src/lib/password-policy.ts — the same rules the /security
// page's live checklist enforces client-side), hashes & updates,
// logs activity.
// Auth required. Rate limited: 5 attempts / minute / IP.
//
// Error contract: policy failures return 400 with
// { error, code: "PASSWORD_POLICY", rules: PasswordRuleCode[] }
// so the client can render the exact failed rules bilingually.
// ============================================================

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Current password required").max(200),
  newPassword: z.string().max(PASSWORD_MAX_LENGTH),
});

// 5 change-password attempts per minute per IP (strict — protects against
// brute-forcing the "current password" field).
const RATE_WINDOW_MS = 60_000;
const RATE_MAX = 5;

export async function POST(req: NextRequest) {
  try {
    // 1) Rate limit (per IP) — applies before auth so we can fail fast
    const ip = getClientIP(req);
    const rl = checkRateLimit(`change-password:${ip}`, {
      windowMs: RATE_WINDOW_MS,
      max: RATE_MAX,
    });
    if (!rl.allowed) {
      return rateLimitResponse(60);
    }

    // 2) Auth
    // CSRF defense-in-depth: same-origin enforcement for mutations
    // (mirrors requireAdmin — these routes authenticate via
    // getAdminFromRequest directly, so the check must be re-added).
    const csrf = csrfCheck(req);
    if (csrf) return csrf;

    const admin = await getAdminFromRequest(req);
    if (!admin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // 3) Parse + validate body
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return badRequest("Invalid JSON body");
    }

    const result = changePasswordSchema.safeParse(body);
    if (!result.success) {
      const firstIssue = result.error.issues[0];
      return badRequest(firstIssue?.message || "Invalid input");
    }

    const { currentPassword, newPassword } = result.data;

    // 4) STRICT shared policy — identical rules to the premium live
    // checklist on /security + settings. Enforced SERVER-SIDE so a
    // crafted request can never install a weak password.
    const policyContext = {
      username: admin.username,
      email: admin.email,
      currentPassword,
    };
    const failedRules = validatePasswordPolicy(newPassword, policyContext);
    if (failedRules.length > 0) {
      return NextResponse.json(
        {
          error: "New password does not meet the security policy",
          code: "PASSWORD_POLICY",
          rules: failedRules as PasswordRuleCode[],
        },
        { status: 400 }
      );
    }

    // New password must differ from current — the policy module also
    // flags this (not_current), but an explicit distinct error keeps
    // the contract stable for older clients.
    if (currentPassword === newPassword) {
      return badRequest(
        "New password must be different from the current password"
      );
    }

    // 5) Fetch the admin's password hash (not included in getAdminFromRequest select)
    const adminRow = await db.admin.findUnique({
      where: { id: admin.id },
      select: {
        passwordHash: true,
        email: true,
        nameAr: true,
        username: true,
      },
    });
    if (!adminRow) {
      return NextResponse.json(
        { error: "Account not found" },
        { status: 404 }
      );
    }

    // 6) Verify current password
    if (!verifyPassword(currentPassword, adminRow.passwordHash)) {
      // Log failed attempt (no details leaked to client)
      await db.activityLog
        .create({
          data: {
            action: "UPDATE",
            entity: "Admin",
            entityId: admin.id,
            entityName: admin.nameAr,
            summary: `فشل تغيير كلمة المرور — كلمة المرور الحالية غير صحيحة`,
            adminId: admin.id,
            ipAddress: ip,
          },
        })
        .catch(() => {
          /* non-critical */
        });

      return NextResponse.json(
        { error: "Current password is incorrect" },
        { status: 401 }
      );
    }

    // 7) Hash new password and update
    const newHash = hashPassword(newPassword);
    await db.admin.update({
      where: { id: admin.id },
      data: { passwordHash: newHash },
    });

    // SECURITY: password change revokes ALL other sessions + refresh
    // tokens issued before this moment. A stolen cookie elsewhere is
    // immediately invalidated. The current session stays so the admin
    // isn't logged out mid-flow.
    // Refresh tokens issued before now are revoked by revoking all other
    // sessions (the refresh token's session link). We also revoke ALL
    // refresh tokens for this admin (the current one will be re-issued
    // on the next /refresh call — but since the cookie is still valid,
    // the admin can continue working).
    await revokeAllOtherSessions(admin.id, admin.sessionId).catch(() => {});
    await db.refreshToken
      .updateMany({
        where: { adminId: admin.id, isRevoked: false },
        data: { isRevoked: true },
      })
      .catch(() => {
        /* non-critical */
      });

    // 8) Log activity
    await logActivity({
      action: "UPDATE",
      entity: "Admin",
      entityId: admin.id,
      entityName: admin.nameAr,
      summary: `تغيير كلمة المرور للحساب: ${admin.email}`,
      adminId: admin.id,
      ipAddress: ip,
      userAgent: req.headers.get("user-agent") ?? null,
      metadata: { changedAt: new Date().toISOString() },
    });

    // 9) Notify
    await db.notification
      .create({
        data: {
          type: "INFO",
          title: "تم تغيير كلمة المرور",
          message: `تم تغيير كلمة المرور الخاصة بحسابك (${admin.email})`,
          adminId: admin.id,
        },
      })
      .catch(() => {
        /* non-critical */
      });

    return NextResponse.json({
      success: true,
      message: "Password updated successfully",
    });
  } catch {
    return serverError();
  }
}

export async function GET() {
  return methodNotAllowed("POST");
}

export async function PUT() {
  return methodNotAllowed("POST");
}

export async function DELETE() {
  return methodNotAllowed("POST");
}
