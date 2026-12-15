import { NextRequest, NextResponse } from "next/server";
import { refreshSession } from "@/lib/services/auth-service";
import { REFRESH_COOKIE } from "@/lib/auth";
import {
  methodNotAllowed,
  serverError,
  csrfCheck,
} from "@/lib/security";
import { logActivity } from "@/lib/services/audit";
import { getClientIP } from "@/lib/security";
import { checkRateLimit, rateLimitResponse } from "@/lib/security";

// ============================================================
// Refresh session — POST (no body)
// ------------------------------------------------------------
// Exchanges the `admin_refresh` httpOnly cookie (a long-lived refresh
// token) for a fresh `admin_session` cookie. The refresh token is
// ROTATED on every use (old one revoked, new one issued) to limit
// replay-window risk. A stolen refresh token is therefore usable at
// most ONCE before the legitimate client detects the rotation (next
// refresh fails with 401) and forces a re-login.
//
// Rate limited: 10 refreshes per minute per IP — defends against
// brute-forcing the refresh token (though it's 256-bit random, the
// rate limit also limits log noise from scanners).
//
// This route is in PUBLIC_ADMIN_PATHS in proxy.ts (no admin_session
// cookie required) — the refresh token IS the auth.
// ============================================================

export async function POST(req: NextRequest) {
  try {
    // SECURITY FIX (CSRF): refresh rotates the session — cross-site
    // posts must not trigger rotations on a victim's cookies.
    const csrf = csrfCheck(req);
    if (csrf) return csrf;

    const ip = getClientIP(req);
    const rl = checkRateLimit(`refresh:${ip}`, {
      windowMs: 60_000,
      max: 10,
    });
    if (!rl.allowed) return rateLimitResponse(60);

    const refreshToken = req.cookies.get(REFRESH_COOKIE)?.value;
    if (!refreshToken) {
      return NextResponse.json(
        { error: "No refresh token", code: "NO_REFRESH_TOKEN" },
        { status: 401 }
      );
    }

    const userAgent = req.headers.get("user-agent") ?? undefined;
    const result = await refreshSession({
      refreshToken,
      ipAddress: ip,
      userAgent,
      request: req,
    });

    if (!result.success) {
      // Log the failed refresh attempt for audit (replay-detection signal).
      await logActivity({
        action: "LOGIN",
        entity: "Admin",
        summary: `Failed token refresh from ${ip}`,
        ipAddress: ip,
        userAgent,
      }).catch(() => {});
      return NextResponse.json(
        { error: result.error, code: "REFRESH_FAILED" },
        { status: result.status }
      );
    }

    return result.response;
  } catch {
    return serverError();
  }
}

export async function GET() {
  return methodNotAllowed("POST");
}
