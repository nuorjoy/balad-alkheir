"use client";

import { useRouter, usePathname } from "next/navigation";
import { useState, useCallback } from "react";
import { AdminSidebar } from "./admin-sidebar";
import { AdminTopbar } from "./admin-topbar";
import { AdminFooter } from "./admin-footer";
import { useAdminLanguage } from "@/lib/admin/admin-language-provider";
import { adminPath } from "@/lib/admin/admin-path";
import { cn } from "@/lib/utils";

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

export function AdminShell({
  admin,
  children,
}: {
  admin: AdminUser | null;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { dir } = useAdminLanguage();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // ============================================================
  // PREMIUM SIDEBAR LAYOUT (round 19)
  // ------------------------------------------------------------
  // The sidebar is FIXED (position: fixed) so it overlays the
  // content; the main content area uses a dir-aware margin to
  // "make room" for it. The previous implementation used a STATIC
  // `lg:ml-72` margin — when the sidebar collapsed to w-20 (80px),
  // the main content still reserved 288px, leaving a ~208px gap
  // of empty space (the user's report: "ينطوي ويترك فراغ كبير
  // بطريقة عشوائية وغير جميلة").
  //
  // The fix: the main content's margin now TRACKS the sidebar's
  // collapsed state:
  //   • Sidebar collapsed (w-20 = 80px) → main margin = lg:ml-20
  //   • Sidebar expanded (w-72 = 288px) → main margin = lg:ml-72
  //   • Mobile (drawer closed) → main margin = 0 (full width)
  //
  // The transition is smooth (transition-[margin] duration-300) so
  // the main content slides in/out in lockstep with the sidebar's
  // width transition — premium, consistent, no random gaps.
  //
  // Implementation: the AdminSidebar owns the `collapsed` state
  // (driven by hover). To avoid prop-drilling or a context, the
  // sidebar lifts its state to the shell via an `onCollapseChange`
  // callback. The shell then applies the matching margin class.
  // ============================================================
  const [sidebarCollapsed, setSidebarCollapsed] = useState(true);

  // Close sidebar (mobile) whenever we navigate — invoked by the sidebar
  // itself rather than via an effect, to avoid cascading renders.
  const navigate = useCallback(
    (href: string) => {
      setSidebarOpen(false);
      router.push(href);
    },
    [router]
  );

  // dir / lang on <html> are owned by the admin layout's effect
  // (it runs on every locale change). We don't duplicate that here —
  // we just respect the current dir to pick the correct sidebar
  // gutter margin below.

  // Effective expanded state — when the mobile drawer is open
  // (`sidebarOpen === true`) the sidebar is the drawer overlay and
  // the main content stays full-width (the drawer is on top). On
  // desktop, the collapsed flag drives the margin.
  const desktopExpanded = !sidebarCollapsed;

  // Premium margin: tracks the sidebar width. The transition-[margin]
  // duration-300 matches the sidebar's width transition so the two
  // move in lockstep — no random gaps, no jarring jumps.
  const marginClass = desktopExpanded
    ? dir === "rtl"
      ? "lg:mr-72"
      : "lg:ml-72"
    : dir === "rtl"
      ? "lg:mr-20"
      : "lg:ml-20";

  return (
    <div
      className="min-h-screen flex admin-shell"
      style={{ color: "var(--color-ink)" }}
    >
      {/* Sidebar */}
      <AdminSidebar
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        onCollapseChange={setSidebarCollapsed}
        admin={admin}
        pathname={pathname}
        onNavigate={navigate}
      />

      {/* Main content area — dir-aware gutter that tracks the
          sidebar's collapsed state so there's no random gap when
          the sidebar is collapsed. The transition-[margin] is
          matched to the sidebar's width transition (300ms ease-out)
          for a premium, in-lockstep slide. */}
      <div
        className={cn(
          "flex-1 flex flex-col min-w-0 transition-[margin] duration-300 ease-out",
          marginClass
        )}
      >
        <AdminTopbar
          admin={admin}
          onMenuClick={() => setSidebarOpen(true)}
          onLogout={async () => {
            await fetch("/api/admin/auth/logout", { method: "POST" });
            // HARD navigation (not router.replace): the stealth login
            // URL lives outside the client router's route manifest
            // (the app routes are /admin/*; the secret path only
            // exists through the proxy rewrite), so a soft RSC
            // transition to it silently never completes. A full page
            // load also guarantees a clean post-logout state — no
            // residual client cache, no stale admin tree — which is
            // exactly what a logout should produce.
            window.location.href = adminPath("/login");
          }}
        />

        <main className="flex-1 p-4 md:p-6 lg:p-8 overflow-x-hidden">
          {children}
        </main>

        <AdminFooter />
      </div>

      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}
    </div>
  );
}
