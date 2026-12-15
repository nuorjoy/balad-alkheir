import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import {
  authenticateAdmin,
  setSessionCookie,
  setRefreshCookie,
  isUsingDefaultPassword,
  isHttpsRequest,
} from "@/lib/auth";
import {
  getClientIP,
  badRequest,
  serverError,
  methodNotAllowed,
  csrfCheck,
} from "@/lib/security";
import { issueTwoFactorTempToken } from "@/lib/admin/two-factor-pending";
import { getAdminRoleNames } from "@/lib/rbac";
import { logActivity } from "@/lib/services/audit";
import { createNotification } from "@/lib/services/notification-service";

// ============================================================
// Login route
// POST { login, password, rememberMe? }
//   `login` can be either an email OR a username.
//   → If credentials valid: set session cookie (1d or 30d),
//     set refresh-token cookie (30d), issue audit log + notification,
//     return { success, admin: { ..., roles: [...] } }
//   → If 2FA enabled: return { requiresTwoFactor, tempToken, email }
//     and let the client complete via /api/admin/2fa/verify-login.
// Rate-limited: 10 attempts per minute per IP.
// Account lockout (H2): 5 consecutive failures per account → 15-minute lock.
// ============================================================

const loginSchema = z.object({
  login: z.string().trim().min(2, "Login required").max(200),
  password: z.string().min(1, "Password required").max(200),
  rememberMe: z.boolean().optional(),
});

const loginAttempts = new Map<string, { count: number; resetTime: number }>();
function checkLoginRateLimit(ip: string): boolean {
  const now = Date.now();
  // SECURITY (M2): periodic cleanup — prune expired entries whenever the
  // map grows past 500 keys, so attackers rotating source IPs can't grow
  // the in-memory map without bound (memory leak). Runs on every call.
  if (loginAttempts.size > 500) {
    for (const [key, entry] of loginAttempts) {
      if (now > entry.resetTime) loginAttempts.delete(key);
    }
  }
  const entry = loginAttempts.get(ip);
  if (!entry || now > entry.resetTime) {
    loginAttempts.set(ip, { count: 1, resetTime: now + 60_000 });
    return true;
  }
  entry.count++;
  return entry.count <= 10;
}

// SECURITY (H2): per-account lockout — 5 consecutive failed logins lock
// the account for 15 minutes (defense against credential stuffing that
// distributes attempts across many IPs, which the per-IP limiter above
// can't stop). In-memory like loginAttempts; cleared on success.
const ACCOUNT_LOCK_MAX_FAILS = 5;
const ACCOUNT_LOCK_MS = 15 * 60_000;
const accountLocks = new Map<string, { failCount: number; lockedUntil: number }>();

export async function POST(req: NextRequest) {
  try {
    // SECURITY FIX (login-CSRF): cross-site <form> posts could
    // otherwise log a victim into the ATTACKER's account (session
    // fixation variant). The login page's own fetch is same-origin
    // and passes transparently.
    const csrf = csrfCheck(req);
    if (csrf) return csrf;

    const ip = getClientIP(req);
    if (!checkLoginRateLimit(ip)) {
      return NextResponse.json(
        { error: "Too many login attempts. Try again later." },
        { status: 429, headers: { "Retry-After": "60" } }
      );
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return badRequest("Invalid JSON body");
    }

    const result = loginSchema.safeParse(body);
    if (!result.success) {
      return badRequest("Invalid credentials");
    }

    const { login, password, rememberMe } = result.data;

    // SECURITY (H2): resolve the login to an admin id first (same
    // normalization as authenticateAdmin) so the account lock is enforced
    // BEFORE the credential check, and failures count per account.
    const normalizedLogin = login.trim().toLowerCase();
    const account = await db.admin.findFirst({
      where: {
        OR: [{ email: normalizedLogin }, { username: normalizedLogin }],
      },
      select: { id: true },
    });
    if (account) {
      const lock = accountLocks.get(account.id);
      if (lock && lock.lockedUntil > Date.now()) {
        const retryAfterSec = Math.max(
          1,
          Math.ceil((lock.lockedUntil - Date.now()) / 1000)
        );
        return NextResponse.json(
          { error: "Account temporarily locked. Try again later." },
          { status: 429, headers: { "Retry-After": String(retryAfterSec) } }
        );
      }
      // Lock that has already EXPIRED — the sentence is served. Drop the
      // entry so the failure counter starts fresh (and the map stays
      // bounded). NB: lockedUntil === 0 means "counting, not locked yet"
      // — those entries must be kept or the counter would reset on every
      // attempt.
      if (lock && lock.lockedUntil > 0 && lock.lockedUntil <= Date.now()) {
        accountLocks.delete(account.id);
      }
    }

    const admin = await authenticateAdmin(login, password);
    if (!admin) {
      // SECURITY (H2): count the failure against the account — only when
      // the login maps to a real admin (unknown logins never lock
      // anything and get no extra signal). 5 strikes → 15-minute lock.
      if (account) {
        const lock =
          accountLocks.get(account.id) ?? { failCount: 0, lockedUntil: 0 };
        lock.failCount += 1;
        if (lock.failCount >= ACCOUNT_LOCK_MAX_FAILS) {
          lock.lockedUntil = Date.now() + ACCOUNT_LOCK_MS;
          lock.failCount = 0;
        }
        accountLocks.set(account.id, lock);
      }
      await logActivity({
        action: "LOGIN",
        entity: "Admin",
        summary: `Failed login attempt for ${login}`,
        ipAddress: ip,
        userAgent: req.headers.get("user-agent") ?? null,
      });
      return NextResponse.json(
        { error: "Invalid credentials" },
        { status: 401 }
      );
    }

    // Successful authentication — clear this account's failure counter /
    // leftover lock entry so later typos don't count toward a new lockout
    // (applies to both the plain and the 2FA-gated paths).
    accountLocks.delete(admin.id);

    // ---------- 2FA gate ----------
    if (admin.twoFactorEnabled) {
      // SECURITY (v15): bind the temp token to the issuing IP + UA so
      // an intercepted token can't be replayed from a different
      // network position. The verify-login route re-checks the
      // binding on consumption.
      const issuingUa = req.headers.get("user-agent") ?? "";
      const tempToken = issueTwoFactorTempToken(
        admin.id,
        admin.email,
        ip,
        issuingUa
      );
      return NextResponse.json({
        requiresTwoFactor: true,
        tempToken,
        email: admin.email,
      });
    }

    const userAgent = req.headers.get("user-agent") ?? undefined;
    const roles = await getAdminRoleNames(admin.id);

    await Promise.all([
      logActivity({
        action: "LOGIN",
        entity: "Admin",
        entityId: admin.id,
        entityName: admin.nameAr,
        summary: `${admin.nameAr} تسجيل الدخول`,
        adminId: admin.id,
        ipAddress: ip,
        userAgent,
      }),
      createNotification({
        type: "INFO",
        title: "تسجيل دخول جديد",
        message: `قام ${admin.nameAr} بتسجيل الدخول`,
        adminId: admin.id,
      }),
    ]);

    const res = NextResponse.json({
      success: true,
      // SECURITY (C1): flag a still-default password so the frontend can
      // force a change. Seed accounts ship with "admin123" — until it is
      // rotated, every response carries usingDefaultPassword: true.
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
