import { db } from "@/lib/db";
import {
  setSessionCookie,
  setRefreshCookie,
  clearSessionCookie,
  isHttpsRequest,
} from "@/lib/auth";
import type { NextRequest } from "next/server";
import { hashToken } from "@/lib/crypto-utils";
import { logSecurity } from "@/lib/security";
import { invalidatePermissionCache } from "@/lib/rbac";
import { logActivity } from "@/lib/services/audit";
import { NextResponse } from "next/server";

// ============================================================
// Authentication service
// ------------------------------------------------------------
// Encapsulates the shared auth flows (logout / refresh / session
// management) so API routes stay thin. The login flow itself lives
// in /api/admin/auth/login (it owns the 2FA pending-token dance)
// — the parallel `login()`/`finishLogin()` copies that used to sit
// here were dead code (no route imported them) and were removed.
// ============================================================

// ---------- Logout ----------
/**
 * Revoke the active session + refresh token for the requesting
 * client. Idempotent — missing cookies are silently ignored.
 */
export async function logout(params: {
  adminId?: string;
  sessionId?: string;
  token?: string;
  refreshToken?: string;
  ipAddress?: string;
  userAgent?: string;
  adminNameAr?: string;
  /** Original request — used to detect HTTPS when clearing cookies. */
  request?: NextRequest;
}): Promise<NextResponse> {
  const {
    adminId,
    sessionId,
    token,
    refreshToken,
    ipAddress,
    userAgent,
    adminNameAr,
    request,
  } = params;

  // Deactivate the session row (if we have a handle).
  if (sessionId) {
    await db.adminSession
      .update({
        where: { id: sessionId },
        data: { isActive: false },
      })
      .catch(() => {
        /* ignore — non-critical */
      });
  } else if (token) {
    // Tokens are stored hashed in the DB — hash before lookup.
    const tokenHash = hashToken(token);
    await db.adminSession
      .updateMany({
        where: { token: tokenHash },
        data: { isActive: false },
      })
      .catch(() => {
        /* ignore */
      });
  }

  // Revoke the refresh token.
  if (refreshToken) {
    const rtHash = hashToken(refreshToken);
    await db.refreshToken
      .updateMany({
        where: { token: rtHash },
        data: { isRevoked: true },
      })
      .catch(() => {
        /* ignore */
      });
  }

  if (adminId) {
    await logActivity({
      action: "LOGOUT",
      entity: "Admin",
      entityId: adminId,
      entityName: adminNameAr,
      summary: `${adminNameAr ?? "Admin"} تسجيل الخروج`,
      adminId,
      ipAddress,
      userAgent,
    });
  }

  const res = NextResponse.json({ success: true });
  clearSessionCookie(res, request ? isHttpsRequest(request) : undefined);
  return res;
}

// ---------- Refresh session ----------
/**
 * Exchange a refresh token for a fresh session. The refresh token
 * itself is rotated (old one revoked, new one issued) to limit
 * replay-window risk.
 */
export async function refreshSession(params: {
  refreshToken: string;
  ipAddress?: string;
  userAgent?: string;
  /** Original request — used to detect HTTPS and set cookie Secure flags. */
  request?: NextRequest;
}): Promise<
  | { success: true; response: NextResponse; adminId: string }
  | { success: false; status: number; error: string }
> {
  const { refreshToken, ipAddress, userAgent, request } = params;
  const secureConnection = request ? isHttpsRequest(request) : undefined;

  // Tokens are stored hashed in the DB — hash before lookup.
  const existing = await db.refreshToken.findUnique({
    where: { token: hashToken(refreshToken) },
    include: { admin: { select: { id: true, isActive: true, nameAr: true } } },
  });

  if (!existing || existing.isRevoked) {
    // THEFT DETECTION (OAuth refresh-token BCP): a refresh request with an
    // ALREADY-ROTATED (revoked) token means either a replayed stolen token
    // or a forged one. Revoke the ENTIRE token family (all sessions + all
    // refresh tokens of the owning admin) so an attacker who raced the
    // victim loses their session too — the legit admin just re-logs in.
    if (existing && existing.adminId) {
      logSecurity("REFRESH_TOKEN_REUSE_DETECTED", { adminId: existing.adminId });
      await revokeAllSessions(existing.adminId).catch(() => { /* non-critical */ });
      await db.refreshToken
        .updateMany({
          where: { adminId: existing.adminId, isRevoked: false },
          data: { isRevoked: true },
        })
        .catch(() => { /* non-critical */ });
    }
    return { success: false, status: 401, error: "Invalid refresh token" };
  }
  if (existing.expiresAt.getTime() < Date.now()) {
    return { success: false, status: 401, error: "Refresh token expired" };
  }
  if (!existing.admin || !existing.admin.isActive) {
    return { success: false, status: 401, error: "Account inactive" };
  }

  // Rotate: revoke the old refresh token. SECURITY (M1): the revoke is a
  // conditional updateMany + count check — atomic "compare-and-set". A
  // plain update() here let two concurrent refresh requests both succeed
  // (both read isRevoked=false, both mint a session + new token),
  // allowing a stolen token to be replayed in parallel with the victim.
  // Now only the first request flips the flag; the loser sees count 0.
  const revokeResult = await db.refreshToken.updateMany({
    where: { id: existing.id, isRevoked: false },
    data: { isRevoked: true },
  });
  if (revokeResult.count !== 1) {
    // Lost the compare-and-set race → the token was replayed in parallel
    // (stolen-token signature). Revoke the whole family, same as above.
    logSecurity("REFRESH_TOKEN_REUSE_DETECTED", { adminId: existing.adminId });
    await revokeAllSessions(existing.adminId).catch(() => { /* non-critical */ });
    await db.refreshToken
      .updateMany({
        where: { adminId: existing.adminId, isRevoked: false },
        data: { isRevoked: true },
      })
      .catch(() => { /* non-critical */ });
    return { success: false, status: 401, error: "Invalid refresh token" };
  }

  const res = NextResponse.json({ success: true });
  await setSessionCookie(res, existing.admin.id, {
    remember: true, // refresh implies long-lived session
    ipAddress,
    userAgent,
    secureConnection,
  });
  await setRefreshCookie(res, existing.admin.id, { ipAddress, userAgent, secureConnection });

  // Permission cache may have changed if roles were edited during
  // the previous session — invalidate to force a fresh fetch.
  invalidatePermissionCache(existing.admin.id);

  return {
    success: true,
    response: res,
    adminId: existing.admin.id,
  };
}

// ---------- Session management ----------
/** Deactivate every active session of an admin (family revocation). */
export async function revokeAllSessions(adminId: string): Promise<number> {
  const result = await db.adminSession.updateMany({
    where: { adminId, isActive: true },
    data: { isActive: false },
  });
  return result.count;
}

export async function revokeAllOtherSessions(
  adminId: string,
  currentSessionId?: string
): Promise<number> {
  const result = await db.adminSession.updateMany({
    where: {
      adminId,
      ...(currentSessionId ? { NOT: { id: currentSessionId } } : {}),
      isActive: true,
    },
    data: { isActive: false },
  });
  return result.count;
}
