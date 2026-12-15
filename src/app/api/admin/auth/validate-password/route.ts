import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAdminFromRequest } from "@/lib/auth";
import {
  badRequest,
  serverError,
  methodNotAllowed,
  getClientIP,
  checkRateLimit,
  rateLimitResponse,
  csrfCheck,
} from "@/lib/security";
import {
  validatePasswordPolicy,
  PASSWORD_MAX_LENGTH,
  type PasswordRuleCode,
} from "@/lib/password-policy";

// ============================================================
// Live Password Validation API (round 31)
// POST { password, currentPassword? } → runs the STRICT shared
// policy SERVER-SIDE with the account's real context (username +
// email containment) and returns the failed rule codes.
//
// PURPOSE: the /security rotation page calls this on a debounce
// (~550ms after typing pauses) so the checklist reflects the
// SERVER's verdict in real time — including the rules the client
// physically cannot evaluate (not_username needs the account's
// username/email, which only the server knows). The change itself
// still re-validates everything at submit (defense-in-depth);
// this endpoint is a read-only typing companion.
//
// SECURITY posture (mirrors change-password):
//   • same-origin CSRF check (mutation-shaped POST)
//   • authenticated session (getAdminFromRequest — the lower-
//     level auth, NOT the must-change gate, so a default-password
//     admin mid-rotation can use it exactly like change-password)
//   • rate limited 30/min/IP — generous enough for smooth typing,
//     bounded enough to stop scripted grinding
//   • NO body content is ever logged, and NO activity-log entry is
//     written (it is a validation probe, not a mutation — logging
//     it would flood the audit trail with keystroke pauses)
//   • body capped at PASSWORD_MAX_LENGTH; response only carries
//     rule codes, never echoes the password
// ============================================================

const validatePasswordSchema = z.object({
  password: z.string().max(PASSWORD_MAX_LENGTH),
  currentPassword: z.string().max(PASSWORD_MAX_LENGTH).optional(),
});

const RATE_WINDOW_MS = 60_000;
const RATE_MAX = 30;

export async function POST(req: NextRequest) {
  try {
    // 1) Rate limit (per IP) — before auth, fail fast.
    const ip = getClientIP(req);
    const rl = checkRateLimit(`validate-password:${ip}`, {
      windowMs: RATE_WINDOW_MS,
      max: RATE_MAX,
    });
    if (!rl.allowed) {
      return rateLimitResponse(60);
    }

    // 2) CSRF + auth (same contract as change-password).
    const csrf = csrfCheck(req);
    if (csrf) return csrf;

    const admin = await getAdminFromRequest(req);
    if (!admin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // 3) Parse body.
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return badRequest("Invalid JSON body");
    }

    const result = validatePasswordSchema.safeParse(body);
    if (!result.success) {
      return badRequest("Invalid input");
    }

    const { password, currentPassword } = result.data;

    // 4) Server-side policy with the account's real context —
    //    the exact same call change-password performs at submit.
    const failedRules = validatePasswordPolicy(password, {
      username: admin.username,
      email: admin.email,
      currentPassword: currentPassword || undefined,
    });

    return NextResponse.json({
      valid: failedRules.length === 0,
      rules: failedRules as PasswordRuleCode[],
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
