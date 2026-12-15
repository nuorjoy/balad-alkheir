import type { Metadata } from "next";
import { NextRequest } from "next/server";
import { notFound } from "next/navigation";
import {
  AdminLanguageProvider,
} from "@/lib/admin/admin-language-provider";
import { PinGuardProvider } from "@/components/admin/pin-dialog";
import { ThemeApplier } from "@/components/admin/theme-provider";
import { AdminBasePathGlobal } from "@/components/admin/admin-base-path-global";
import { AdminContent } from "./admin-content";
import { getServerLocale } from "@/lib/server-locale";
import { resolveAdminBasePath, DEFAULT_ADMIN_BASE } from "@/lib/admin/admin-base";
import { getAdminFromRequest } from "@/lib/auth";
// Admin layout — guards all /admin/* routes.
//
// SERVER component: resolves the admin's saved locale from the
// admin-locale cookie BEFORE rendering, so the admin panel paints
// directly in the right language (no Arabic→English flash when an
// English-preferring admin refreshes a page). The client-side
// auth guard lives in AdminContent.
//
// STEALTH MASKING (layered, server-validated):
//   1. The proxy 404s cookie-less direct /admin requests and masks
//      cookie-less direct /api/admin/* requests.
//   2. THIS layout validates the session against the DB: a direct
//      /admin request carrying only a FAKE cookie (which passes
//      the proxy's presence-only check) renders the styled 404 via
//      notFound() — page content, title and flight payload stay
//      fully masked. Secret-space requests (marked by the
//      proxy-only x-admin-path header) render normally.
//   3. The admin base global (AdminBasePathGlobal) + the basePath
//      prop are disclosed only to session-validated admins or
//      visitors already inside the secret space (the URL is in
//      their address bar — nothing new is revealed).
// ============================================================

const ADMIN_BASE_PATH = resolveAdminBasePath();
const STEALTH = ADMIN_BASE_PATH !== DEFAULT_ADMIN_BASE;

/** Internal marker set exclusively by the proxy on secret rewrites. */
const ADMIN_PATH_HEADER = "x-admin-path";

/**
 * Server-side stealth-mask state (shared by generateMetadata and the
 * layout render so BOTH the page title and the rendered tree are
 * masked consistently):
 *   - isAdmin: the admin_session cookie resolves to a real session.
 *   - viaSecretSpace: the request arrived through the secret base
 *     (proxy-set marker — incoming copies are stripped by the proxy).
 *   - masked: stealth ON + direct request + no valid session →
 *     render the styled 404 instead of anything admin-related.
 */
async function getStealthMaskState(): Promise<{
  isAdmin: boolean;
  viaSecretSpace: boolean;
  masked: boolean;
}> {
  let isAdmin = false;
  let viaSecretSpace = false;

  try {
    const [{ cookies }, { headers }] = await Promise.all([
      import("next/headers"),
      import("next/headers"),
    ]);
    const cookieStore = await cookies();
    const headerList = await headers();
    viaSecretSpace = !!headerList.get(ADMIN_PATH_HEADER);
    const sessionCookie = cookieStore.get("admin_session");
    if (sessionCookie) {
      // DB-validated session — a fake cookie resolves to null here.
      const req = new NextRequest("http://localhost/admin", {
        headers: new Headers({
          cookie: `admin_session=${sessionCookie.value}`,
        }),
      });
      const admin = await getAdminFromRequest(req);
      isAdmin = !!admin;
    }
  } catch {
    // cookies()/headers() unavailable or the DB lookup failed —
    // treat the visitor as unauthenticated and direct (safe side).
  }

  return {
    isAdmin,
    viaSecretSpace,
    masked: STEALTH && !viaSecretSpace && !isAdmin,
  };
}

export async function generateMetadata(): Promise<Metadata> {
  const { masked } = await getStealthMaskState();
  if (masked) {
    // Masked visitors must not even see an admin-flavored title —
    // mirror the site's 404 presentation.
    return {
      title: { absolute: "404 | بلد الخير" },
      robots: { index: false, follow: false },
    };
  }
  const locale = await getServerLocale("bilad-alkhair-admin-locale");
  return locale === "en"
    ? {
        title: { absolute: "Control Panel | Balad Alkheir" },
        description:
          "The secure control panel of Balad Alkheir For Peace & Development.",
        robots: { index: false, follow: false },
      }
    : {
        title: { absolute: "لوحة التحكم | بلد الخير" },
        description: "لوحة التحكم الآمنة لمنظمة بلد الخير للسلام والتنمية.",
        robots: { index: false, follow: false },
      };
}

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const initialLocale = await getServerLocale("bilad-alkhair-admin-locale");
  const { isAdmin, viaSecretSpace, masked } = await getStealthMaskState();

  if (masked) {
    // Masked: to an outsider the control panel does not exist at the
    // guessable URL — not its pages, not its login form, not its
    // metadata, not the RSC flight payload (nothing renders at all).
    notFound();
  }

  // The stealth base may be disclosed when the visitor either holds
  // a valid session or is already inside the secret space (the URL
  // is in their address bar — nothing new is revealed). In classic
  // (non-stealth) mode it is public knowledge and always passed.
  const discloseBase = !STEALTH || isAdmin || viaSecretSpace;

  return (
    <AdminLanguageProvider initialLocale={initialLocale}>
      <PinGuardProvider>
        <ThemeApplier />
        {/* External admin base for client-side navigation (stealth).
            Disclosed only to session-validated admins or visitors
            already inside the secret space (see comment above).
            ROUND 34: this used to be a raw <script> tag — React 19
            never executes client-rendered scripts (it swaps them for
            a placeholder <div> + a console error), so the stealth
            base silently vanished whenever the layout mounted on a
            client-side navigation. The publisher component writes
            the global via a plain property assignment instead. */}
        {discloseBase && <AdminBasePathGlobal value={ADMIN_BASE_PATH} />}
        <AdminContent basePath={discloseBase ? ADMIN_BASE_PATH : undefined}>
          {children}
        </AdminContent>
      </PinGuardProvider>
    </AdminLanguageProvider>
  );
}
