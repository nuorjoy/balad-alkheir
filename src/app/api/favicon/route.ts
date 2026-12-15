import { NextRequest, NextResponse } from "next/server";
import { getPublicSettingsServer } from "@/lib/public-settings";
import { checkRateLimit, getClientIP } from "@/lib/security";
import {
  faviconVersion,
  renderAppleTouchIcon,
  renderCircularFavicon,
  readStaticIcon,
} from "@/lib/favicon";

// ============================================================
// Dynamic favicon API — GET /api/favicon
// ------------------------------------------------------------
// Serves the site's PREMIUM CIRCULAR favicon generated live from
// the admin-configured logo (Identity & Logo settings). When the
// admin replaces the logo, the settings cache is invalidated and
// the <link rel="icon"> URL's `v=` hash changes — so browsers
// pick up the new circular icon on the very next page load.
//
// Query params:
//   s    — size (32 | 64 | 180 | 192 | 256 | 512, default 64)
//   mode — "circle" (default, transparent tab icon) or "apple"
//          (opaque square for iOS home screen)
//   v    — version hash (informational; real cache-busting comes
//          from the changing URL in <head>)
//
// Caching: strong ETag `<logoHash>-<size>-<mode>` + 1h
// Cache-Control. The service worker NEVER intercepts /api/*, so
// the icon always reflects the current logo.
// ============================================================

const ALLOWED_SIZES = [32, 64, 180, 192, 256, 512];
const DEFAULT_SIZE = 64;

function clampSize(raw: string | null): number {
  const parsed = parseInt(raw ?? "", 10);
  if (!Number.isFinite(parsed)) return DEFAULT_SIZE;
  // Snap to the nearest allowed size (defensive — browsers only
  // request the sizes declared in the metadata anyway).
  return ALLOWED_SIZES.reduce(
    (best, s) => (Math.abs(s - parsed) < Math.abs(best - parsed) ? s : best),
    DEFAULT_SIZE
  );
}

export async function GET(req: NextRequest) {
  try {
    // SECURITY FIX (CPU DoS): every miss re-renders a PNG through
    // sharp; this endpoint was unlimited. 30 req/min/IP + the strong
    // ETag/1h cache keep legitimate traffic unaffected.
    const rl = checkRateLimit(`public:favicon:${getClientIP(req)}`, {
      windowMs: 60_000,
      max: 30,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Too many requests" },
        { status: 429, headers: { "Retry-After": "60" } }
      );
    }

    const { searchParams } = new URL(req.url);
    const size = clampSize(searchParams.get("s"));
    const mode = searchParams.get("mode") === "apple" ? "apple" : "circle";

    // Current logo (60s shared cache — invalidated the moment the
    // admin saves a new logo, exactly like the site's navbar logo).
    const settings = await getPublicSettingsServer();
    const logoPath = settings.logo_path || "/logo.jpeg";

    // Strong ETag: changes with the logo → conditional requests
    // revalidate cheaply even when the browser ignored the URL bump.
    const etag = `"${faviconVersion(logoPath)}-${size}-${mode}"`;
    if (req.headers.get("if-none-match") === etag) {
      return new NextResponse(null, {
        status: 304,
        headers: {
          ETag: etag,
          "Cache-Control": "public, max-age=3600",
        },
      });
    }

    let png: Buffer | null;
    if (mode === "apple") {
      png = await renderAppleTouchIcon(logoPath, size);
    } else {
      png = await renderCircularFavicon(logoPath, size);
    }

    // Dynamic render failed (missing/corrupt file) → serve the
    // static default-brand circular icon so the tab never breaks.
    if (!png) {
      png = await readStaticIcon(size);
    }
    if (!png) {
      return new NextResponse("Not found", { status: 404 });
    }

    return new NextResponse(png as unknown as BodyInit, {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "Content-Length": String(png.length),
        ETag: etag,
        "Cache-Control": "public, max-age=3600",
        // CDN-friendly: varies with the query string only.
        Vary: "Accept-Encoding",
      },
    });
  } catch {
    return new NextResponse("Server error", { status: 500 });
  }
}
