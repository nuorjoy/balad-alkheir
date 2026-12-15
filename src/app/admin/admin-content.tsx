"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { AdminShell } from "@/components/admin/admin-shell";
import { BrandBootSplash } from "@/components/admin/brand-boot-splash";
import { useAdminLanguage } from "@/lib/admin/admin-language-provider";
import { usePermissions } from "@/lib/admin/use-permissions";
import { adminPath, isAdminLoginPage } from "@/lib/admin/admin-path";

// ============================================================
// AdminContent — client-side guard rendered by the server-side
// admin layout. Redirects to /admin/login if not authenticated.
// (The locale resolution happens in the server layout so the
// first paint already matches the admin's saved language.)
//
// HYDRATION-SAFE LOGIN DETECTION: under the stealth proxy the
// rewrite is transparent, so during SSR usePathname() reports the
// EXTERNAL secret path (e.g. "/panel-…/admin/login") while the
// client resolves it through window.__ADMIN_BASE_PATH__. The
// server layout therefore forwards the SAME resolved base as a
// prop — both sides now map the pathname to "/admin/login"
// identically, so server and client render the same tree on the
// first paint (no hydration mismatch / boot-splash flash).
// ============================================================

export function AdminContent({
  children,
  basePath,
}: {
  children: React.ReactNode;
  /** Server-resolved external admin base (stealth) — see above. */
  basePath?: string;
}) {
  const pathname = usePathname();
  const { locale, dir } = useAdminLanguage();
  // /ME DEDUPE: the auth gate used to refetch /api/admin/auth/me on
  // EVERY pathname change (up to 4 identical requests across the page
  // with the sidebar/roles/blog consumers). The single-flight cache in
  // use-permissions now serves every consumer from one request.
  //
  // DERIVED AUTH STATE: authState/admin are computed during render
  // from the /me snapshot (no mirror-state effect — the React Compiler
  // lint rule forbids sync setState in effects, and derived state is
  // simpler and always consistent).
  const { data: meData, error: meError } = usePermissions();

  const authState: "loading" | "authenticated" | "unauthenticated" =
    meData?.admin
      ? "authenticated"
      : meError || meData
        ? "unauthenticated"
        : "loading";
  const admin = (meData?.admin as AdminUser | null) ?? null;

  // Apply dir/lang to <html> based on admin locale
  useEffect(() => {
    document.documentElement.dir = dir;
    document.documentElement.lang = locale;
  }, [locale, dir]);

  useEffect(() => {
    if (
      authState === "unauthenticated" &&
      !isAdminLoginPage(pathname, basePath)
    ) {
      // HARD navigation (window.location.replace, not router.replace):
      // the stealth login URL lives outside the client router's route
      // manifest (app routes are /admin/*; the secret path exists only
      // via the proxy rewrite), so a soft RSC transition to it silently
      // never completes — an admin with a stale cookie would be stuck
      // on the boot splash forever. A full page load is also the
      // correct post-401 semantic: fresh SSR, clean client state.
      window.location.replace(adminPath("/login"));
    }
  }, [authState, pathname, basePath]);

  // Login page is public — render without shell (matched in BOTH
  // the classic /admin space and the stealth secret space; the
  // server-provided basePath keeps SSR + client in agreement).
  if (isAdminLoginPage(pathname, basePath)) {
    return <>{children}</>;
  }

  // Premium brand boot splash — the logo breathes on a deep-teal
  // stage with an orbiting gold arc while the auth check runs
  // (replaces the old plain "جارٍ التحميل..." spinner).
  if (authState === "loading") {
    return <BrandBootSplash />;
  }

  if (authState === "unauthenticated") {
    return null;
  }

  return <AdminShell admin={admin}>{children}</AdminShell>;
}

interface AdminUser {
  id: string;
  nameAr: string;
  nameEn: string;
  title: string;
  titleEn?: string | null;
  /** Legacy, never sent by /me — optional for older payloads. */
  role?: string;
  roles?: string[];
  roleDetails?: Array<{ name: string; nameAr: string; nameEn: string }>;
  gender: string;
  phone: string;
  email: string;
  photo: string | null;
}
