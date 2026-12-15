"use client";

import Image from "next/image";
import Link from "next/link";
import {
  LayoutDashboard,
  Images,
  Image as ImageIcon,
  Wallet,
  FileCheck2,
  Users,
  Activity,
  Bell,
  Layers,
  Trash2,
  FileText,
  Mail,
  MessageSquare,
  Settings,
  X,
  Globe,
  ShieldCheck,
  Shield,
  BookOpen,
  Building2,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { useAdminLanguage } from "@/lib/admin/admin-language-provider";
import { usePermissions } from "@/lib/admin/use-permissions";
import { adminPath, internalAdminPath } from "@/lib/admin/admin-path";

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
  photo: string | null;
}

// Nav labels are looked up by key from t.sidebar.* — keeps the
// section table static and lets the dictionary drive every label.
type SidebarLabelKey =
  | "dashboard"
  | "activity"
  | "notifications"
  | "media"
  | "blog"
  | "sections"
  | "offices"
  | "programImages"
  | "newsletter"
  | "donations"
  | "proofs"
  | "admins"
  | "roles"
  | "contact"
  | "trash"
  | "settings"
  | "guide";

type SectionKey = "main" | "content" | "management";

interface NavItem {
  labelKey: SidebarLabelKey;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: "super";
  /** Permission key required to see this item. UX-only. */
  requiresPermission?: string;
  /** If true, item is always visible regardless of permissions. */
  alwaysVisible?: boolean;
}

const NAV_SECTIONS: { titleKey: SectionKey; items: NavItem[] }[] = [
  {
    titleKey: "main",
    items: [
      {
        labelKey: "dashboard",
        href: "/admin",
        icon: LayoutDashboard,
        alwaysVisible: true,
      },
      {
        labelKey: "activity",
        href: "/admin/activity",
        icon: Activity,
        requiresPermission: "activity.read",
      },
      {
        labelKey: "notifications",
        href: "/admin/notifications",
        icon: Bell,
        alwaysVisible: true,
      },
      {
        labelKey: "contact",
        href: "/admin/contact",
        icon: MessageSquare,
        requiresPermission: "contact.read",
      },
    ],
  },
  {
    titleKey: "content",
    items: [
      {
        labelKey: "media",
        href: "/admin/media",
        icon: Images,
        requiresPermission: "media.read",
      },
      {
        labelKey: "blog",
        href: "/admin/blog",
        icon: FileText,
        requiresPermission: "blog.read",
      },
      {
        labelKey: "sections",
        href: "/admin/sections",
        icon: Layers,
        requiresPermission: "sections.read",
      },
      {
        labelKey: "offices",
        href: "/admin/offices",
        icon: Building2,
        requiresPermission: "sections.read",
      },
      {
        labelKey: "programImages",
        href: "/admin/program-images",
        icon: ImageIcon,
        requiresPermission: "sections.read",
      },
      {
        labelKey: "newsletter",
        href: "/admin/newsletter",
        icon: Mail,
        requiresPermission: "newsletter.read",
      },
    ],
  },
  {
    titleKey: "management",
    items: [
      {
        labelKey: "donations",
        href: "/admin/donations",
        icon: Wallet,
        requiresPermission: "donations.read",
      },
      {
        labelKey: "proofs",
        href: "/admin/proofs",
        icon: FileCheck2,
        requiresPermission: "donations.read",
      },
      {
        labelKey: "admins",
        href: "/admin/admins",
        icon: Users,
        badge: "super",
        requiresPermission: "admins.read",
      },
      {
        labelKey: "roles",
        href: "/admin/roles",
        icon: Shield,
        requiresPermission: "roles.read",
      },
      {
        labelKey: "trash",
        href: "/admin/trash",
        icon: Trash2,
        requiresPermission: "trash.read",
      },
      {
        labelKey: "settings",
        href: "/admin/settings",
        icon: Settings,
        requiresPermission: "settings.read",
      },
      {
        labelKey: "guide",
        href: "/admin/guide",
        icon: BookOpen,
        alwaysVisible: true,
      },
    ],
  },
];

// ============================================================
// Desktop hover-collapse behaviour. On desktop (lg+, pointer:fine),
// the sidebar starts COLLAPSED (icon-only, w-20) and EXPANDS to its
// full width (w-72) when the cursor enters. Leaving collapses it
// back after a short delay so accidental mouse-out doesn't flicker
// the labels. On touch devices (no hover), the existing mobile
// drawer pattern is used (no collapsed state).
//
// BUG FIX (round 18): the previous implementation kept the label
// <span> in the layout with opacity-0 + translate-x-2 when
// collapsed. The invisible span still took ~70px of width, so the
// icon + invisible-span flex row overflowed the 56px-wide button
// (justify-center centered the pair, pushing the icon outside the
// sidebar bounds). The fix: the label span is now conditionally
// rendered (return null when collapsed on desktop) so the icon is
// the ONLY child of the button — it centers perfectly. The brand
// text + section headers + view-site label use the same pattern.
// The transitions still work because the conditional render is
// driven by the `expanded` flag which flips on hover with a 300ms
// width transition — the labels fade in via opacity on the first
// render after the flag flips (React's mount transition).
//
// Mobile drawer: the `open` prop drives the drawer overlay; when
// open, ALL labels are rendered (regardless of collapsed) so the
// drawer always shows full labels.
// ============================================================
const COLLAPSE_DELAY_MS = 200;
const EXPANDED_WIDTH_CLASS = "w-72";
const COLLAPSED_WIDTH_CLASS = "w-20";

export function AdminSidebar({
  open,
  onClose,
  onCollapseChange,
  admin,
  pathname,
  onNavigate,
}: {
  open: boolean;
  onClose: () => void;
  /** Lifted state callback — fires whenever the desktop collapsed
   *  flag changes, so the parent shell can sync the main content's
   *  margin to the sidebar's actual width (no random gap). */
  onCollapseChange?: (collapsed: boolean) => void;
  admin: AdminUser | null;
  pathname: string;
  onNavigate: (href: string) => void;
}) {
  const { t, locale, dir } = useAdminLanguage();
  const isRtl = dir === "rtl";
  const { can, loaded } = usePermissions();

  // STEALTH-aware pathname: NAV hrefs live in the internal
  // /admin space; under ADMIN_SECRET_PATH the browser pathname
  // carries the secret prefix — normalize it back so the
  // active-state comparisons below keep working unchanged.
  const internalPathname = internalAdminPath(pathname);
  const brandName = locale === "ar" ? "بلد الخير" : "Balad Alkheir";
  const dashboardLabel = locale === "ar" ? "لوحة التحكم" : "Dashboard";

  // ---- Desktop hover-collapse state -------------------------------------
  // Default: collapsed (icon-only). When the cursor enters the
  // sidebar, we expand. When it leaves, we wait COLLAPSE_DELAY_MS
  // before collapsing — re-entering cancels the pending timer so a
  // quick mouse-out (e.g. while moving toward a child) doesn't
  // collapse the labels out from under the user.
  const [collapsed, setCollapsed] = useState(true);
  const leaveTimer = useRef<number | null>(null);

  const cancelLeaveTimer = () => {
    if (leaveTimer.current !== null) {
      window.clearTimeout(leaveTimer.current);
      leaveTimer.current = null;
    }
  };

  const handleMouseEnter = () => {
    cancelLeaveTimer();
    setCollapsed(false);
  };

  const handleMouseLeave = () => {
    cancelLeaveTimer();
    leaveTimer.current = window.setTimeout(() => {
      setCollapsed(true);
      leaveTimer.current = null;
    }, COLLAPSE_DELAY_MS);
  };

  // Cleanup any pending leave timer on unmount.
  useEffect(() => cancelLeaveTimer, []);

  // Lift the desktop collapsed state to the parent shell so the
  // main content's margin can track the sidebar's width (no random
  // gap when collapsed). The callback is gated by `open` so the
  // mobile drawer doesn't affect the desktop margin — when the
  // drawer is open on mobile, the shell keeps the desktop margin
  // based on the LAST collapsed value (which is the desktop state).
  useEffect(() => {
    if (onCollapseChange) onCollapseChange(collapsed);
  }, [collapsed, onCollapseChange]);

  // Effective expanded state — when the mobile drawer is open
  // (`open === true`) the sidebar is the drawer overlay and must
  // show full labels regardless of the desktop collapsed flag. On
  // desktop (`open === false`), the collapsed flag controls width.
  const expanded = open || !collapsed;

  // While the permissions endpoint is loading (data === null), fall
  // back to showing all items so the sidebar doesn't flicker empty
  // on first paint. As soon as permissions resolve, items are
  // filtered to exactly what the admin can access. This is UX-only —
  // the real permission check happens server-side on every API call.
  const itemVisible = (item: NavItem): boolean => {
    if (item.alwaysVisible) return true;
    if (!item.requiresPermission) return true;
    // Permissions not yet loaded → show all (fallback) so the
    // sidebar isn't empty during the initial fetch.
    if (!loaded) return true;
    return can(item.requiresPermission);
  };

  return (
    <aside
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className={cn(
        "fixed top-0 bottom-0 z-50 flex flex-col overflow-hidden",
        "transition-[width,transform] duration-300 ease-out will-change-[width,transform]",
        expanded ? EXPANDED_WIDTH_CLASS : COLLAPSED_WIDTH_CLASS,
        // Horizontal slide for the mobile drawer.
        isRtl ? "right-0" : "left-0",
        open
          ? "translate-x-0"
          : isRtl
            ? "translate-x-full lg:translate-x-0"
            : "-translate-x-full lg:translate-x-0"
      )}
      style={{
        background: "linear-gradient(180deg, #0A2A24 0%, #061A16 100%)",
        color: "#FBF7F1",
      }}
      aria-label={locale === "ar" ? "القائمة الجانبية" : "Admin navigation"}
    >
      {/* ============================================================
          Brand header — the logo is ALWAYS rendered (anchor for the
          collapsed state). The brand text + dashboard subtitle are
          conditionally rendered when expanded so they don't take
          layout space when collapsed (the previous opacity-0 +
          translate-x-2 approach left an invisible 70px-wide block
          that broke icon centering — see file header comment).
          The mobile close (X) button is rendered only when the
          drawer is open (`open === true`); it sits INSIDE the brand
          row, anchored to the inboard edge, with a fixed 32px size
          so it never overflows the sidebar frame.
          ============================================================ */}
      <div
        className={cn(
          "p-4 border-b border-white/10 flex items-center",
          expanded ? "justify-between gap-2" : "justify-center"
        )}
      >
        <Link
          href={adminPath("/")}
          onClick={(e) => {
            e.preventDefault();
            onNavigate(adminPath("/"));
          }}
          className="flex items-center gap-3 min-w-0 flex-1"
          aria-label={brandName}
        >
          <Image
            src="/logo.jpeg"
            alt={brandName}
            width={44}
            height={44}
            className="rounded-xl bg-white p-1 flex-shrink-0"
          />
          {expanded && (
            <div className="min-w-0 transition-opacity duration-200">
              <div
                className="font-bold text-sm whitespace-nowrap"
                style={{ fontFamily: "var(--font-reem-kufi)" }}
              >
                {brandName}
              </div>
              <div className="text-[10px] text-white/50 whitespace-nowrap">
                {dashboardLabel}
              </div>
            </div>
          )}
        </Link>
        {/* Mobile close button — fixed 32px, inboard-anchored, only
            rendered when the drawer is open. Never overflows the
            sidebar frame (the parent has overflow-hidden + the
            button's flex-shrink-0 prevents the brand row from
            squeezing it). */}
        {open && (
          <button
            onClick={onClose}
            className="lg:hidden w-8 h-8 flex items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 flex-shrink-0 transition-colors"
            aria-label={t.common.close}
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* ============================================================
          Navigation — when collapsed, each button renders ONLY the
          icon (no label span) so the icon centers perfectly in the
          56px-wide button. When expanded, the label span is rendered
          alongside the icon (flex-1, text-start). The active state
          gradient + hover bg are preserved in both states.
          ============================================================ */}
      <nav className="flex-1 overflow-y-auto overflow-x-hidden py-4 px-3 space-y-6 admin-scrollbar">
        {NAV_SECTIONS.map((section) => {
          const sectionLabel = t.sidebar[section.titleKey];
          const visibleItems = section.items.filter(itemVisible);
          if (visibleItems.length === 0) return null;
          return (
            <div key={section.titleKey}>
              {/* Section header — conditionally rendered (no
                  invisible-placeholder when collapsed). */}
              {expanded && (
                <h3 className="px-3 mb-2 text-[10px] font-bold uppercase tracking-wider text-white/40 whitespace-nowrap transition-opacity duration-200">
                  {sectionLabel}
                </h3>
              )}
              <div className="space-y-1">
                {visibleItems.map((item) => {
                  const isActive =
                    item.href === "/admin"
                      ? internalPathname === "/admin"
                      : internalPathname.startsWith(item.href);
                  const Icon = item.icon;
                  const showBadge =
                    item.badge === "super" && !can("admins.read");
                  const itemLabel = t.sidebar[item.labelKey];
                  return (
                    <button
                      key={item.href}
                      onClick={() => onNavigate(adminPath(item.href))}
                      disabled={showBadge}
                      title={expanded ? undefined : itemLabel}
                      aria-label={itemLabel}
                      aria-current={isActive ? "page" : undefined}
                      className={cn(
                        "w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all",
                        expanded ? "justify-start" : "justify-center",
                        isActive
                          ? "bg-gradient-to-l from-brand-500 to-brand-600 text-white shadow-lg"
                          : "text-white/70 hover:bg-white/10 hover:text-white",
                        showBadge && "opacity-40 cursor-not-allowed"
                      )}
                    >
                      <Icon className="h-4 w-4 flex-shrink-0" />
                      {/* Label span — rendered ONLY when expanded so the
                          icon is the sole child (and thus perfectly
                          centered) when collapsed. */}
                      {expanded && (
                        <span className="flex-1 text-start whitespace-nowrap transition-opacity duration-200 ease-out">
                          {itemLabel}
                        </span>
                      )}
                      {showBadge && expanded && (
                        <ShieldCheck className="h-3 w-3 text-gold-400 flex-shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      {/* ============================================================
          Footer: view site — icon is always rendered; label is
          conditionally rendered when expanded (same pattern as the
          nav items).
          ============================================================ */}
      <div className="p-4 border-t border-white/10">
        <a
          href="/"
          target="_blank"
          rel="noopener noreferrer"
          className={cn(
            "flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-white/70 hover:bg-white/10 hover:text-white transition",
            expanded ? "justify-start" : "justify-center"
          )}
          aria-label={t.sidebar.viewSite}
          title={expanded ? undefined : t.sidebar.viewSite}
        >
          <Globe className="h-4 w-4 flex-shrink-0" />
          {expanded && (
            <span className="whitespace-nowrap transition-opacity duration-200 ease-out">
              {t.sidebar.viewSite}
            </span>
          )}
        </a>
      </div>
    </aside>
  );
}
