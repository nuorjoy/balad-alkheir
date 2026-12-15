import { NextRequest } from "next/server";
import { getAdminFromRequest, isHttpsRequest } from "@/lib/auth";
import { logout as logoutService } from "@/lib/services/auth-service";
import { methodNotAllowed, getClientIP, csrfCheck } from "@/lib/security";
import { SESSION_COOKIE, REFRESH_COOKIE } from "@/lib/auth";

// ============================================================
// Logout route
// POST — revoke the current session + refresh token, clear cookies.
// Auth required (but idempotent — a missing/expired session still
// returns 200 so the client can clean up).
// ============================================================

export async function POST(req: NextRequest) {
  // SECURITY FIX (CSRF): logout is a state-changing operation — a
  // cross-site post could log a victim out (annoyance-class CSRF).
  // Idempotent same-origin logouts pass transparently.
  const csrf = csrfCheck(req);
  if (csrf) return csrf;

  const admin = await getAdminFromRequest(req);
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const refreshToken = req.cookies.get(REFRESH_COOKIE)?.value;
  const userAgent = req.headers.get("user-agent") ?? undefined;
  const ipAddress = getClientIP(req) || undefined;

  const res = await logoutService({
    adminId: admin?.id,
    sessionId: admin?.sessionId,
    token,
    refreshToken,
    ipAddress,
    userAgent,
    adminNameAr: admin?.nameAr,
    request: isHttpsRequest(req) ? req : undefined,
  });
  return res;
}

export async function GET() {
  return methodNotAllowed("POST");
}
