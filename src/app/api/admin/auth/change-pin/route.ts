import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getAdminFromRequest, verifyPin, hashPin,
  blockDefaultPasswordAdmin,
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
  checkAccountVerifLock,
  recordAccountVerifFailure,
  clearAccountVerifLock,
} from "@/lib/admin/account-verif-lock";

// ============================================================
// Change PIN — update the admin's 6-digit PIN
// POST { currentPin, newPin }
// SECURITY (v15 hardening):
//   • bcrypt verify (constant-time) for the current PIN
//   • New PIN MUST be exactly 6 digits (raises the entropy floor
//     from 10⁴ = 10k to 10⁶ = 1M — 100× harder to brute-force under
//     the per-account lockout)
//   • Rejects WEAK PINs: sequential digits (123456, 987654),
//     repeated digits (111111, 000000), palindromes of 2-digit
//     patterns (121212, 252525), and the default seed (123456)
//   • Per-IP rate limit (5/min) AND per-account lockout (5 fails
//     → 15-min lock) — mirrors verify-pin so a stolen cookie
//     can't grind the current PIN offline-speed
//   • Sets `pinChangedAt` so the UI stops nagging + destructive
//     ops stop being blocked by the PIN_MUST_CHANGE guard
//   • Revokes all OTHER sessions on success (stolen cookies become
//     invalid; the current session stays so the admin isn't logged
//     out mid-flow)
// ============================================================

const changePinSchema = z.object({
  currentPin: z.string().min(4, "Current PIN required").max(6, "PIN too long").regex(/^\d+$/, "PIN must be digits"),
  // SECURITY (v15): new PIN must be EXACTLY 6 digits. 4-digit PINs
  // are too weak for a credential that guards destructive ops
  // (10k space is grindable under the 5/min/IP limit in ~33 minutes
  // per IP; a 6-digit PIN needs 100× longer). Backward-compat: the
  // current PIN can still be 4-6 digits (legacy admins), but the
  // NEW PIN must be 6.
  newPin: z
    .string()
    .length(6, "New PIN must be exactly 6 digits")
    .regex(/^\d{6}$/, "PIN must be 6 digits only"),
});

const RATE_WINDOW_MS = 60_000;
const RATE_MAX = 5;

// SECURITY (A2 — shared lockout): the per-account lock now lives in
// lib/admin/account-verif-lock.ts and is SHARED with verify-pin and
// 2fa-verify-login — failures accumulate ACROSS routes, so a stolen
// cookie can no longer grind each route's 5-fail budget separately
// (15 guesses total). 5 consecutive failures anywhere → 15-minute
// lock everywhere; any success resets the counter.

/**
 * Weak-PIN rejection — refuses PINs that are trivially guessable
 * even with the 6-digit floor. Catches:
 *   • Sequential ascending/descending (123456, 987654)
 *   • Repeated digits (111111, 000000, 222222)
 *   • 2-digit alternating patterns (121212, 252525, 363636)
 *   • 3-digit alternating patterns (123123, 456456)
 *   • The default seed value (123456) — forces a real rotation
 * Returns a human-readable reason when weak, null when acceptable.
 */
function isWeakPin(pin: string): string | null {
  if (pin.length !== 6 || !/^\d{6}$/.test(pin)) {
    return "PIN must be exactly 6 digits";
  }
  // The default seed — explicitly refused so the admin can't
  // "change" the PIN to the same value the system shipped with.
  if (pin === "123456") return "PIN 123456 is the default — choose a different one";

  const digits = pin.split("").map(Number);

  // Repeated digit (111111, 000000, 222222)
  if (new Set(digits).size === 1) return "PIN cannot be a single repeated digit";

  // Sequential ascending (012345, 123456, 234567, 345678, 456789)
  let asc = true;
  let desc = true;
  for (let i = 1; i < 6; i++) {
    const cur = digits[i];
    const prev = digits[i - 1];
    // Ascending: each digit is prev+1 (mod 10 for 9→0 wrap)
    const expectedAsc = (prev + 1) % 10;
    // Descending: each digit is prev-1 (mod 10 for 0→9 wrap)
    const expectedDesc = (prev - 1 + 10) % 10;
    if (cur !== expectedAsc) asc = false;
    if (cur !== expectedDesc) desc = false;
  }
  if (asc) return "PIN cannot be sequential ascending digits";
  if (desc) return "PIN cannot be sequential descending digits";

  // 2-digit alternating pattern (ABABAB) — 121212, 252525, 363636
  if (
    digits[0] === digits[2] &&
    digits[2] === digits[4] &&
    digits[1] === digits[3] &&
    digits[3] === digits[5] &&
    digits[0] !== digits[1]
  ) {
    return "PIN cannot be a 2-digit alternating pattern (e.g. 121212)";
  }

  // 3-digit repeating pattern (ABCABC) — 123123, 456456, 789789
  if (
    digits[0] === digits[3] &&
    digits[1] === digits[4] &&
    digits[2] === digits[5] &&
    `${digits[0]}${digits[1]}${digits[2]}` !== `${digits[3]}${digits[4]}${digits[5]}`.split("").reverse().join("")
  ) {
    // Exclude palindromes (ABCCBA) — they're a different pattern
    // and actually harder to guess. Only flag true ABCABC.
    if (digits[0] !== digits[5] || digits[1] !== digits[4]) {
      return "PIN cannot be a 3-digit repeating pattern (e.g. 123123)";
    }
  }

  return null;
}

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIP(req);
    const rl = checkRateLimit(`change-pin:${ip}`, {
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
    // SECURITY (password-rotation gate): refuse while the seeded default
    // password is still in effect — mirrors the requireAdmin gate for
    // routes that authenticate via getAdminFromRequest directly.
    const defaultPwBlock = blockDefaultPasswordAdmin(admin);
    if (defaultPwBlock) return defaultPwBlock;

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

    const result = changePinSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: "Validation failed", details: result.error.issues },
        { status: 400 }
      );
    }

    const { currentPin, newPin } = result.data;

    // SECURITY (v15): reject weak new PINs BEFORE verifying the
    // current PIN. This way the weak-PIN check is a 400-validation
    // that doesn't consume an attempt against the per-account
    // lockout (a real attacker doesn't know the current PIN anyway,
    // so they can't trigger this path).
    const weakness = isWeakPin(newPin);
    if (weakness) {
      return NextResponse.json(
        { error: weakness, code: "WEAK_PIN" },
        { status: 400 }
      );
    }

    // Fetch current PIN hash
    const adminRow = await db.admin.findUnique({
      where: { id: admin.id },
      select: { pin: true, nameAr: true, email: true },
    });
    if (!adminRow) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    // Verify current PIN with constant-time bcrypt compare
    const currentOk = verifyPin(currentPin, adminRow.pin);
    if (!currentOk) {
      // SECURITY: count the failure against the account → shared
      // cross-route lock (verify-pin + change-pin + 2fa-verify-login).
      const failStatus = recordAccountVerifFailure(admin.id);
      if (failStatus.locked) {
        // SECURITY: log the lockout so SIEM dashboards can alert on
        // sustained PIN-grinding patterns.
        await logActivity({
          action: "SECURITY_EVENT",
          entity: "Admin",
          entityId: admin.id,
          entityName: admin.nameAr,
          summary: `قفل تغيير PIN بعد 5 محاولات فاشلة: ${admin.email}`,
          adminId: admin.id,
          ipAddress: ip,
          metadata: { kind: "pin-change-locked" },
        }).catch(() => {});
      }
      return NextResponse.json(
        { error: "Current PIN is incorrect" },
        { status: 400 }
      );
    }

    // Success — clear this account's shared failure counter.
    clearAccountVerifLock(admin.id);

    // Don't allow same PIN (the weak-PIN check already rejects 123456;
    // this catches the case where the admin's current PIN is, say,
    // 654321 and they try to "change" to the same value).
    if (currentPin === newPin) {
      return NextResponse.json(
        { error: "New PIN must be different from current" },
        { status: 400 }
      );
    }

    // Update PIN (stored as bcrypt hash) + record change timestamp
    await db.admin.update({
      where: { id: admin.id },
      data: { pin: hashPin(newPin), pinChangedAt: new Date() },
    });

    // SECURITY: PIN change is a security-sensitive account change — revoke
    // all OTHER sessions so any stolen cookies elsewhere are invalidated.
    // The current session stays so the admin isn't logged out mid-flow.
    await revokeAllOtherSessions(admin.id, admin.sessionId).catch(() => {});

    // Audit log
    await logActivity({
      action: "UPDATE",
      entity: "Admin",
      entityId: admin.id,
      entityName: admin.nameAr,
      summary: `تغيير PIN لحساب: ${admin.email}`,
      adminId: admin.id,
      ipAddress: ip,
      metadata: { kind: "pin-change" },
    });

    return NextResponse.json({ success: true });
  } catch {
    return serverError();
  }
}

export async function GET() {
  return methodNotAllowed("POST");
}
