import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import {
  setSessionCookie,
  setRefreshCookie,
  isHttpsRequest,
  isUsingDefaultPassword,
} from "@/lib/auth";
import {
  badRequest,
  serverError,
  methodNotAllowed,
  getClientIP,
  checkRateLimit,
  rateLimitResponse,
  csrfCheck,
} from "@/lib/security";
import { getAdminRoleNames } from "@/lib/rbac";
import { logActivity } from "@/lib/services/audit";
import { createNotification } from "@/lib/services/notification-service";
import {
  verifyTotpToken,
  verifyBackupCode,
  parseBackupCodes,
  serializeBackupCodes,
} from "@/lib/admin/totp";
import { decryptSecret } from "@/lib/crypto-utils";
import {
  consumeTwoFactorTempToken,
  revokeTwoFactorTempToken,
} from "@/lib/admin/two-factor-pending";
import {
  checkAccountVerifLock,
  recordAccountVerifFailure,
  clearAccountVerifLock,
} from "@/lib/admin/account-verif-lock";

// ============================================================
// 2FA Verify-Login — POST { email, token, tempToken? }
//
// Used during the login flow when the admin has 2FA enabled.
// The login route (after password success) returns a short-lived
// tempToken. The client then prompts for a 6-digit TOTP code
// (or 8-digit backup code) and posts it here.
//
// On success: sets the session cookie (completing the login) and
// returns { success: true }.
//
// SECURITY (v15 hardening):
//   • Per-IP rate limit (10/min) — defense against distributed brute-force
//   • Per-ACCOUNT lockout (5 fails → 15-min lock) — closes the
//     "intercepted temp token + offline-speed TOTP grind" path that
//     the per-IP limit alone couldn't bound (a single attacker with
//     one IP gets 10/min × 5 min TTL = 50 attempts per interception;
//     per-account lock cuts that to 5 then locks 15 min)
//   • Temp token is consumed on SUCCESS only — failed attempts let
//     the admin retry without re-logging-in (UX), but the per-account
//     lockout prevents the grind
//   • Security-event audit on lock so SIEM can alert
// ============================================================

const verifyLoginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Invalid email"),
  token: z
    .string()
    .trim()
    .min(6, "Token required")
    .max(20, "Token too long"),
  tempToken: z.string().min(1, "Missing temp token").max(200),
  rememberMe: z.boolean().optional(),
});

// In-memory temp-token store lives in two-factor-pending.ts (shared with
// the login route). Rate limit: 10 attempts per minute per IP.
const RATE_WINDOW_MS = 60_000;
const RATE_MAX = 10;

// SECURITY (A2 — shared lockout): the per-account lock now lives in
// lib/admin/account-verif-lock.ts and is SHARED with verify-pin and
// change-pin — 2FA-verification failures and PIN failures accumulate
// together, so a stolen temp token / cookie can no longer grind each
// route's 5-fail budget separately (15 guesses total). 5 consecutive
// failures anywhere → 15-minute lock everywhere; any success on any
// of the three routes resets the counter.

export async function POST(req: NextRequest) {
  try {
    // SECURITY FIX (CSRF): the 2FA completion step mints a session —
    // cross-site posts must not drive it.
    const csrf = csrfCheck(req);
    if (csrf) return csrf;

    const ip = getClientIP(req);
    const rl = checkRateLimit(`2fa-verify-login:${ip}`, {
      windowMs: RATE_WINDOW_MS,
      max: RATE_MAX,
    });
    if (!rl.allowed) {
      return rateLimitResponse(60);
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return badRequest("Invalid JSON body");
    }

    const result = verifyLoginSchema.safeParse(body);
    if (!result.success) {
      return badRequest(result.error.issues[0]?.message || "Invalid input");
    }

    const { email, token, tempToken, rememberMe } = result.data;

    // SECURITY (v15): the temp token is bound to the issuing IP + UA.
    // Pass the current request's IP + UA so the binding check runs.
    const reqUa = req.headers.get("user-agent") ?? "";

    // Validate the temp token (with binding check)
    const pending = consumeTwoFactorTempToken(tempToken, ip, reqUa);
    if (!pending) {
      return NextResponse.json(
        { error: "Session expired — please log in again" },
        { status: 401 }
      );
    }
    if (pending.email !== email) {
      return NextResponse.json(
        { error: "Email mismatch" },
        { status: 400 }
      );
    }

    // Fetch the admin + 2FA fields.
    const admin = await db.admin.findUnique({
      where: { id: pending.adminId },
      select: {
        id: true,
        nameAr: true,
        nameEn: true,
        email: true,
        photo: true,
        gender: true,
        title: true,
        titleEn: true,
        isActive: true,
        passwordHash: true,
        twoFactorSecret: true,
        twoFactorEnabled: true,
        twoFactorBackupCodes: true,
      },
    });
    if (!admin || !admin.isActive) {
      revokeTwoFactorTempToken(tempToken);
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!admin.twoFactorEnabled || !admin.twoFactorSecret) {
      revokeTwoFactorTempToken(tempToken);
      return NextResponse.json(
        { error: "2FA not enabled for this account" },
        { status: 400 }
      );
    }

    // SECURITY: enforce the shared per-account lock AFTER we've
    // identified the admin (so we have the adminId) but BEFORE
    // attempting verification.
    const lockStatus = checkAccountVerifLock(admin.id);
    if (lockStatus.locked) {
      // SECURITY: log the lockout-rejection so SIEM can alert.
      await logActivity({
        action: "SECURITY_EVENT",
        entity: "Admin",
        entityId: admin.id,
        entityName: admin.nameAr,
        summary: `قفل التحقق الثنائي بعد 5 محاولات فاشلة: ${email}`,
        adminId: admin.id,
        ipAddress: ip,
        userAgent: req.headers.get("user-agent") ?? null,
        metadata: { kind: "2fa-locked" },
      }).catch(() => {});
      return NextResponse.json(
        {
          error: "Too many failed attempts. Try again later.",
          code: "2FA_LOCKED",
        },
        {
          status: 429,
          headers: { "Retry-After": String(lockStatus.retryAfterSec) },
        }
      );
    }

    // Try TOTP first if it's a 6-digit code.
    const isTotp = /^\d{6}$/.test(token);
    let valid = false;

    if (isTotp) {
      // SECURITY: decrypt the stored 2FA secret before verifying.
      const secretPlain = decryptSecret(admin.twoFactorSecret);
      if (secretPlain) {
        valid = verifyTotpToken(token, secretPlain);
      }
    }

    // Try backup codes if TOTP didn't match.
    if (!valid) {
      const hashed = parseBackupCodes(admin.twoFactorBackupCodes);
      if (hashed.length > 0) {
        const idx = verifyBackupCode(token, hashed);
        if (idx >= 0) {
          // Consume this backup code (one-time use). SECURITY: conditional
          // updateMany + count check — the write only lands if the stored
          // list is still EXACTLY what we read. Two concurrent requests
          // spending backup codes both read the same original list; the
          // first write wins, the loser gets count 0 and fails closed
          // (no double-spend / lost-update race).
          const remaining = hashed.slice(0, idx).concat(hashed.slice(idx + 1));
          const consumeResult = await db.admin.updateMany({
            where: {
              id: admin.id,
              twoFactorBackupCodes: admin.twoFactorBackupCodes,
            },
            data: {
              twoFactorBackupCodes: serializeBackupCodes(remaining),
            },
          });
          // Only count as verified if this request actually consumed the
          // code — otherwise fall through to the "Invalid code" branch.
          valid = consumeResult.count === 1;
        }
      }
    }

    if (!valid) {
      // SECURITY: count the failure against the account → shared
      // cross-route lock (2fa-verify-login + verify-pin + change-pin).
      const failStatus = recordAccountVerifFailure(admin.id);
      if (failStatus.locked) {
        // SECURITY: log the lockout so SIEM dashboards can alert.
        await logActivity({
          action: "SECURITY_EVENT",
          entity: "Admin",
          entityId: admin.id,
          entityName: admin.nameAr,
          summary: `قفل التحقق الثنائي بعد 5 محاولات فاشلة: ${email}`,
          adminId: admin.id,
          ipAddress: ip,
          userAgent: req.headers.get("user-agent") ?? null,
          metadata: { kind: "2fa-locked" },
        }).catch(() => {});
      }

      // Log failed attempt
      await logActivity({
        action: "LOGIN",
        entity: "Admin",
        entityId: admin.id,
        entityName: admin.nameAr,
        summary: `فشل التحقق الثنائي لـ ${email}`,
        adminId: admin.id,
        ipAddress: ip,
        userAgent: req.headers.get("user-agent") ?? null,
      });
      return NextResponse.json(
        { error: "Invalid code" },
        { status: 400 }
      );
    }

    // Success — clear this account's shared failure counter + consume
    // the temp token so it can't be reused.
    clearAccountVerifLock(admin.id);
    revokeTwoFactorTempToken(tempToken);

    await db.admin
      .update({
        where: { id: admin.id },
        data: { lastLoginAt: new Date() },
      })
      .catch(() => {
        /* non-critical */
      });

    const userAgent = req.headers.get("user-agent") ?? undefined;
    const roles = await getAdminRoleNames(admin.id);

    await Promise.all([
      logActivity({
        action: "LOGIN",
        entity: "Admin",
        entityId: admin.id,
        entityName: admin.nameAr,
        summary: `${admin.nameAr} تسجيل الدخول مع 2FA`,
        adminId: admin.id,
        ipAddress: ip,
        userAgent,
      }),
      createNotification({
        type: "INFO",
        title: "تسجيل دخول جديد",
        message: `قام ${admin.nameAr} بتسجيل الدخول باستخدام المصادقة الثنائية`,
        adminId: admin.id,
      }),
    ]);

    const res = NextResponse.json({
      success: true,
      // SECURITY (C1): same default-password flag as the non-2FA login
      // route — lets the frontend force a password change. Never exposes
      // the hash itself, only the boolean comparison result.
      usingDefaultPassword: isUsingDefaultPassword(admin.passwordHash),
      admin: {
        id: admin.id,
        nameAr: admin.nameAr,
        nameEn: admin.nameEn,
        roles,
        email: admin.email,
        photo: admin.photo,
        gender: admin.gender,
        title: admin.title,
        titleEn: admin.titleEn,
      },
    });
    await setSessionCookie(res, admin.id, {
      remember: !!rememberMe,
      ipAddress: ip,
      userAgent,
      secureConnection: isHttpsRequest(req),
    });
    await setRefreshCookie(res, admin.id, {
      ipAddress: ip,
      userAgent,
      secureConnection: isHttpsRequest(req),
    });
    return res;
  } catch {
    return serverError();
  }
}

export async function GET() {
  return methodNotAllowed("POST");
}
