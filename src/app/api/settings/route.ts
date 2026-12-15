import { NextRequest, NextResponse } from "next/server";
import {
  getPublicSettingsServer,
  invalidatePublicSettingsCache,
} from "@/lib/public-settings";
import {
  methodNotAllowed,
  serverError,
  getClientIP,
  checkRateLimit,
  rateLimitResponse,
} from "@/lib/security";

// ============================================================
// Public Settings API — returns whitelisted public settings.
// Rate limited + cached. No sensitive settings exposed.
//
// The cache now LIVES in @/lib/public-settings (shared with the
// root layout's server render) so a single invalidation — fired
// by the admin settings save route — refreshes BOTH consumers at
// once. Previously each module kept its own 60s cache, so a new
// logo took up to a minute (or longer through the client fetch)
// to appear on the site.
//
// SECURITY FIX (round 26, audit B2): replaced the local rateMap
// (unbounded Map with no sweep — memory leak under XFF rotation)
// with the shared checkRateLimit engine (50K entry ceiling + 60s
// sweep, used everywhere else in the codebase).
// ============================================================

const RATE_LIMIT = { windowMs: 60_000, max: 100 };

// Re-export so tooling/tests that import from the route keep working.
export { invalidatePublicSettingsCache };

export async function GET(req: NextRequest) {
  try {
    const ip = getClientIP(req);
    const { allowed } = checkRateLimit(`public-settings:${ip}`, RATE_LIMIT);
    if (!allowed) {
      return rateLimitResponse(60);
    }

    // Shared cache (DB → 60s TTL, invalidated on admin save).
    const settings = await getPublicSettingsServer();

    return NextResponse.json(
      { settings },
      {
        headers: {
          "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120",
        },
      }
    );
  } catch {
    return serverError();
  }
}

export async function POST() {
  return methodNotAllowed("GET");
}
