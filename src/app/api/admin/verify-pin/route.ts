import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getAdminFromRequest, verifyPin, issuePinToken } from "@/lib/auth";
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
  checkAccountVerifLock,
  recordAccountVerifFailure,
  clearAccountVerifLock,
} from "@/lib/admin/account-verif-lock";

// ============================================================
// Verify PIN — confirm sensitive operations
// POST { pin: string } → { success: boolean, pinToken?: string }
// Uses the admin's dedicated 6-digit PIN (stored as a bcrypt hash).
// On success, issues a short-lived signed `pinToken` that the client
// must send in the `X-PIN-Token` header on the subsequent destructive
// request. This closes the client-side-only PIN guard bypass.
// Rate limited: 10 attempts per minute per IP.
// ============================================================

const verifyPinSchema = z.object({
  pin: z.string().min(4, "PIN too short").max(6, "PIN too long").regex(/^\d+$/, "PIN must be digits"),
});

const RATE_WINDOW_MS = 60_000;
const RATE_MAX = 10;

// SECURITY FIX (A2 — shared lockout): the per-account lock now lives
// in lib/admin/account-verif-lock.ts and is SHARED with change-pin
// and 2fa-verify-login. Previously each route kept its own Map, so
// a stolen cookie could grind 5 failures per route (15 guesses
// total before full lockout). Failures now accumulate across all
// three routes; any success resets the counter. 5 consecutive
// failures lock every protected route for 15 minutes.

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIP(req);
    const rl = checkRateLimit(`verify-pin:${ip}`, {
      windowMs: RATE_WINDOW_MS,
      max: RATE_MAX,
    });
    if (!rl.allowed) {
      return rateLimitResponse(60);
    }

    // CSRF defense-in-depth: same-origin enforcement for mutations
    // (mirrors requireAdmin — these routes authenticate via
    // getAdminFromRequest directly, so the check must be re-added).
    const csrf = csrfCheck(req);
    if (csrf) return csrf;

    const admin = await getAdminFromRequest(req);
    if (!admin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // SECURITY: enforce the shared per-account lock AFTER auth.
    const lockStatus = checkAccountVerifLock(admin.id);
    if (lockStatus.locked) {
      return NextResponse.json(
        {
          error: "Too many failed attempts. Try again later.",
          code: "PIN_LOCKED",
        },
        {
          status: 429,
          headers: { "Retry-After": String(lockStatus.retryAfterSec) },
        }
      );
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return badRequest("Invalid JSON body");
    }

    const result = verifyPinSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json({ success: false }, { status: 400 });
    }

    const { pin } = result.data;

    // Fetch the admin's PIN hash (not included in the standard auth select)
    const adminRow = await db.admin.findUnique({
      where: { id: admin.id },
      select: { pin: true, nameAr: true, email: true },
    });
    if (!adminRow) {
      return NextResponse.json({ success: false }, { status: 404 });
    }

    // Constant-time bcrypt compare (verifyPin handles legacy plaintext
    // gracefully by returning false on invalid hash formats).
    const ok = verifyPin(pin, adminRow.pin);

    // Audit log — use UPDATE for both (a failed PIN verify is not a DELETE).
    await logActivity({
      action: "UPDATE",
      entity: "Admin",
      entityId: admin.id,
      entityName: admin.nameAr,
      summary: ok
        ? `تأكيد PIN ناجح لحساب: ${admin.email}`
        : `فشل تأكيد PIN لحساب: ${admin.email}`,
      adminId: admin.id,
      ipAddress: ip,
      metadata: { kind: "pin-verify", success: ok },
    });

    if (!ok) {
      // SECURITY: count the failure against the account → shared
      // cross-route lock (verify-pin + change-pin + 2fa-verify-login).
      const failStatus = recordAccountVerifFailure(admin.id);
      if (failStatus.locked) {
        // Log the lockout so SIEM dashboards can alert on sustained
        // PIN-grinding patterns (mirrors change-pin / 2fa routes).
        await logActivity({
          action: "SECURITY_EVENT",
          entity: "Admin",
          entityId: admin.id,
          entityName: admin.nameAr,
          summary: `قفل تأكيد PIN بعد 5 محاولات فاشلة: ${admin.email}`,
          adminId: admin.id,
          ipAddress: ip,
          metadata: { kind: "pin-verify-locked" },
        }).catch(() => {});
      }
      return NextResponse.json({ success: false }, { status: 400 });
    }

    // Success — clear this account's shared failure counter.
    clearAccountVerifLock(admin.id);

    // Issue a short-lived signed token the client MUST send on the next
    // destructive request (X-PIN-Token header).
    const pinToken = issuePinToken(admin.id);
    return NextResponse.json({ success: true, pinToken });
  } catch {
    return serverError();
  }
}

export async function GET() {
  return methodNotAllowed("POST");
}
