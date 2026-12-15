import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  requireAdmin,
  requirePermission,
  requireAnyPermission,
  requireSuperAdmin,
  type getAdminFromRequest,
} from "@/lib/auth";
import {
  methodNotAllowed,
  serverError,
  logError,
  getClientIP,
} from "@/lib/security";

// ============================================================
// withAdminAuth — reusable admin API middleware wrapper
// ------------------------------------------------------------
// Eliminates the repetitive boilerplate that used to open EVERY
// /api/admin/* handler:
//   const { admin, response } = await requirePermission(req, "x");
//   if (response) return response;
//   ... try { ... } catch { return serverError(); }
//
// The wrapper composes, in order:
//   1. Method allowlist (405 for anything not in `methods`)
//   2. CSRF origin check (mutations only — via requirePermission)
//   3. Generic admin gate rate limits (per-IP + per-admin)
//   4. Session extraction (httpOnly cookie → DB session)
//   5. RBAC: single permission / any-of / system-admin gate
//   6. Optional Zod body schema validation (400 with field details)
//   7. Top-level error containment: every throw is logged
//      server-side (logError — full message + stack) and answered
//      with an OPAQUE 500 (no error.message / stack leakage).
//
// Handlers receive (req, ctx) where ctx = { admin, ip, body } —
// `body` is the already-parsed, already-validated JSON (when a
// schema was supplied), so handlers never call req.json() again.
//
// Response-shape compatibility: existing clients (useFetch/apiCall)
// determine success from res.ok and read json.error / json fields
// directly — apiSuccess() spreads the payload untouched and only
// ADDS the `success: true` field, so every existing route response
// shape keeps working byte-for-byte.
// ============================================================

/** Shape returned by getAdminFromRequest (id + profile + roles/permissions). */
export type AdminActor = Awaited<ReturnType<typeof getAdminFromRequest>>;

export interface AdminCtx {
  admin: NonNullable<AdminActor>;
  /** Client IP resolved by getClientIP (proxy-aware, spoof-safe). */
  ip: string;
  /** Validated request body (present when `bodySchema` was supplied). */
  body: unknown;
  /** Dynamic route params (Next 16: a Promise — await it in the handler). */
  params: unknown;
}

type AdminHandler<P> = (
  req: NextRequest,
  ctx: AdminCtx & { params: P }
) => Promise<NextResponse> | NextResponse;

export interface WithAdminAuthOptions {
  /** HTTP verbs the route accepts (default: GET + POST). */
  methods?: ("GET" | "POST" | "PUT" | "PATCH" | "DELETE")[];
  /** Require ONE specific RBAC permission. */
  permission?: string;
  /** Require ANY of the listed RBAC permissions. */
  anyPermission?: string[];
  /** Require the system_admin role. */
  superAdmin?: boolean;
  /** Zod schema for the JSON body (validated before the handler runs). */
  bodySchema?: z.ZodType<unknown>;
}

/** Resolve auth + RBAC per the options (single chokepoint). */
async function authorize(
  req: NextRequest,
  opts: WithAdminAuthOptions
): Promise<
  { ok: true; admin: NonNullable<AdminActor> } | { ok: false; response: NextResponse }
> {
  if (opts.superAdmin) {
    const { admin, response } = await requireSuperAdmin(req);
    if (response) return { ok: false, response };
    return { ok: true, admin: admin! };
  }
  if (opts.permission) {
    const { admin, response } = await requirePermission(req, opts.permission);
    if (response) return { ok: false, response };
    return { ok: true, admin: admin! };
  }
  if (opts.anyPermission && opts.anyPermission.length > 0) {
    const { admin, response } = await requireAnyPermission(req, opts.anyPermission);
    if (response) return { ok: false, response };
    return { ok: true, admin: admin! };
  }
  const { admin, response } = await requireAdmin(req);
  if (response) return { ok: false, response };
  return { ok: true, admin: admin! };
}

export function withAdminAuth<P = unknown>(
  handler: AdminHandler<P>,
  opts: WithAdminAuthOptions = {}
) {
  const methods = opts.methods ?? ["GET", "POST"];
  return async function adminRoute(
    req: NextRequest,
    route?: { params: Promise<P> }
  ): Promise<NextResponse> {
    try {
      // (1) Method allowlist — reject anything not declared.
      if (!methods.includes(req.method as (typeof methods)[number])) {
        return methodNotAllowed(methods.join(", "));
      }

      // (2-5) CSRF + rate gates + session + RBAC.
      const auth = await authorize(req, opts);
      if (!auth.ok) return auth.response;

      // (6) Optional Zod body validation — opaque 400 on malformed
      //     JSON, field-level details on schema violations (safe:
      //     only path + message, never raw error dumps).
      let body: unknown = undefined;
      if (opts.bodySchema) {
        let raw: unknown;
        try {
          raw = await req.json();
        } catch {
          return apiError("Invalid JSON body", 400);
        }
        const parsed = opts.bodySchema.safeParse(raw);
        if (!parsed.success) {
          return NextResponse.json(
            {
              success: false,
              error: "Validation failed",
              details: parsed.error.issues.map((i) => ({
                path: i.path.join(".") || "root",
                message: i.message,
              })),
            },
            { status: 400 }
          );
        }
        body = parsed.data;
      }

      // (7) Run the handler — any throw is contained here.
      return await handler(req, {
        admin: auth.admin,
        ip: getClientIP(req),
        body,
        params: route?.params as unknown as P,
      });
    } catch (err) {
      // OPAQUE error contract: the client gets a generic message;
      // the full details live in the server-side structured log only.
      logError("admin-api", err, {
        path: req.nextUrl?.pathname,
        method: req.method,
      });
      return serverError();
    }
  };
}

// ============================================================
// Standardized response helpers
// ------------------------------------------------------------
// apiSuccess(data, status) → 200-family JSON with `success: true`
// merged into the payload (additive — existing fields untouched).
// apiError(message, status) → uniform `{ success: false, error }`
// body with the right status code. Both keep the exact shapes the
// admin client layer (useFetch / apiCall) already consumes.
// ============================================================

export function apiSuccess(
  data: Record<string, unknown> | undefined = undefined,
  status = 200
): NextResponse {
  const payload =
    data === undefined
      ? { success: true }
      : Array.isArray(data)
        ? { success: true, data }
        : { success: true, ...data };
  return NextResponse.json(payload, { status });
}

export function apiError(
  message = "Bad Request",
  status = 400,
  code?: string
): NextResponse {
  return NextResponse.json(
    code ? { success: false, error: message, code } : { success: false, error: message },
    { status }
  );
}

/** 404 with the uniform envelope. */
export function apiNotFound(message = "Not found"): NextResponse {
  return apiError(message, 404);
}

/** 403 with the uniform envelope. */
export function apiForbidden(message = "Forbidden"): NextResponse {
  return apiError(message, 403);
}
