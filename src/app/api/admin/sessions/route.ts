import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAdminFromRequest,
  blockDefaultPasswordAdmin,
} from "@/lib/auth";
import {
  methodNotAllowed,
  serverError,
} from "@/lib/security";
import { csrfCheck } from "@/lib/security";
import { isSystemAdmin } from "@/lib/rbac";

// ============================================================
// Admin Sessions API
// GET — list sessions for the current admin.
//       SUPER_ADMIN sees ALL sessions; other admins see only their own.
// Auth required.
//
// Each session returned includes:
//   - id, ipAddress, userAgent (raw), createdAt, expiresAt, isActive
//   - parsed browser + OS (derived from userAgent server-side)
//   - admin info (nameAr, nameEn, photo, gender, email, role)
//   - isCurrent flag — EXACT, not a heuristic: the caller's session
//     cookie carries a token whose HMAC matches exactly ONE
//     AdminSession row; getAdminFromRequest returns that row's id,
//     and this route simply marks it. (The old IP+UA "most recent
//     match" heuristic could mis-flag a sibling session from the
//     same device/IP — i.e. a guess, exactly what the audit asked
//     to remove.)
// ============================================================

// ---------- User-agent parser (lightweight, no deps) ----------

interface ParsedUA {
  browser: string;
  browserVersion: string;
  os: string;
  device: "mobile" | "tablet" | "desktop";
}

function parseUserAgent(ua: string | null): ParsedUA {
  if (!ua) {
    return { browser: "Unknown", browserVersion: "", os: "Unknown", device: "desktop" };
  }
  const s = ua.toLowerCase();

  // ---------- OS ----------
  let os = "Unknown";
  if (/windows nt 10/.test(s)) os = "Windows 10/11";
  else if (/windows nt 6\.3/.test(s)) os = "Windows 8.1";
  else if (/windows nt 6\.2/.test(s)) os = "Windows 8";
  else if (/windows nt 6\.1/.test(s)) os = "Windows 7";
  else if (/windows/.test(s)) os = "Windows";
  else if (/iphone|ipad|ipod/.test(s)) {
    const m = s.match(/(iphone|ipad|ipod)[^;]*os\s*([\d_]+)/);
    os = m ? `${m[1].charAt(0).toUpperCase() + m[1].slice(1)} iOS ${m[2].replace(/_/g, ".")}` : "iOS";
  }
  else if (/mac os x/.test(s)) {
    const m = s.match(/mac os x\s*([\d_]+)/);
    os = m ? `macOS ${m[1].replace(/_/g, ".")}` : "macOS";
  }
  else if (/android/.test(s)) {
    const m = s.match(/android\s*([\d.]+)/);
    os = m ? `Android ${m[1]}` : "Android";
  }
  else if (/linux/.test(s)) os = "Linux";
  else if (/cros/.test(s)) os = "ChromeOS";

  // ---------- Browser ----------
  let browser = "Unknown";
  let browserVersion = "";

  // Order matters — check Edge / Opera / Brave / Vivaldi before Chrome
  if (/edg\//.test(s)) {
    browser = "Microsoft Edge";
    const m = s.match(/edg\/([\d.]+)/);
    browserVersion = m ? m[1] : "";
  } else if (/opr\/|opera/.test(s)) {
    browser = "Opera";
    const m = s.match(/(?:opr\/|opera\/)([\d.]+)/);
    browserVersion = m ? m[1] : "";
  } else if (/vivaldi\//.test(s)) {
    browser = "Vivaldi";
    const m = s.match(/vivaldi\/([\d.]+)/);
    browserVersion = m ? m[1] : "";
  } else if (/brave/.test(s)) {
    browser = "Brave";
  } else if (/firefox\//.test(s)) {
    browser = "Firefox";
    const m = s.match(/firefox\/([\d.]+)/);
    browserVersion = m ? m[1] : "";
  } else if (/chrome\//.test(s) && !/chromium/.test(s)) {
    browser = "Chrome";
    const m = s.match(/chrome\/([\d.]+)/);
    browserVersion = m ? m[1] : "";
  } else if (/safari\//.test(s)) {
    browser = "Safari";
    const m = s.match(/version\/([\d.]+)/);
    browserVersion = m ? m[1] : "";
  }

  // ---------- Device ----------
  let device: ParsedUA["device"] = "desktop";
  if (/ipad|tablet/.test(s)) device = "tablet";
  else if (/mobile|android|iphone|ipod/.test(s)) device = "mobile";

  return { browser, browserVersion, os, device };
}

export async function GET(req: NextRequest) {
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

    // system_admin can see every session; everyone else only sees their own.
    const isSysAdmin = await isSystemAdmin(admin.id);
    const where = isSysAdmin ? {} : { adminId: admin.id };

    const sessions = await db.adminSession.findMany({
      where,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        adminId: true,
        ipAddress: true,
        userAgent: true,
        deviceName: true,
        createdAt: true,
        expiresAt: true,
        isActive: true,
        lastUsedAt: true,
        admin: {
          select: {
            nameAr: true,
            nameEn: true,
            email: true,
            photo: true,
            gender: true,
            adminRoles: {
              select: {
                role: {
                  select: { id: true, name: true, nameAr: true, nameEn: true, isSystem: true },
                },
              },
            },
          },
        },
      },
      take: 200, // safety cap
    });

    // EXACT current-session identification: the authenticated caller's
    // session token maps to exactly one AdminSession row — its id came
    // back from getAdminFromRequest as admin.sessionId. No IP/UA
    // guessing, no "most recent match" ambiguity.
    const currentSessionId = admin.sessionId;

    // Build the response with parsed UA + exact isCurrent flag.
    const enriched = sessions.map((s) => {
      const parsed = parseUserAgent(s.userAgent);
      const isCurrent = s.id === currentSessionId;

      return {
        id: s.id,
        adminId: s.adminId,
        ipAddress: s.ipAddress,
        userAgent: s.userAgent,
        deviceName: s.deviceName,
        createdAt: s.createdAt.toISOString(),
        expiresAt: s.expiresAt.toISOString(),
        isActive: s.isActive,
        lastUsedAt: s.lastUsedAt?.toISOString() ?? null,
        isCurrent,
        browser: parsed.browser,
        browserVersion: parsed.browserVersion,
        os: parsed.os,
        device: parsed.device,
        admin: s.admin
          ? {
              nameAr: s.admin.nameAr,
              nameEn: s.admin.nameEn,
              email: s.admin.email,
              roles: s.admin.adminRoles.map((ar) => ar.role),
              photo: s.admin.photo,
              gender: s.admin.gender,
            }
          : null,
      };
    });

    return NextResponse.json({
      sessions: enriched,
      count: enriched.length,
    });
  } catch {
    return serverError();
  }
}

export async function POST() {
  return methodNotAllowed("GET");
}

export async function PUT() {
  return methodNotAllowed("GET");
}

export async function DELETE() {
  return methodNotAllowed("GET");
}
