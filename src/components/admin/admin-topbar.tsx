"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Menu,
  Bell,
  LogOut,
  Info,
  AlertTriangle,
  CheckCircle,
  XCircle,
  Mail,
  UserPlus,
  Languages,
  Settings,
  X,
  Sun,
  Moon,
  Sunrise,
  Sunset,
  Briefcase,
  Shield,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  useAdminLanguage,
  getAdminName,
  getAdminTitle,
} from "@/lib/admin/admin-language-provider";
import { translateNotification } from "@/lib/admin/translate";
import { adminPath } from "@/lib/admin/admin-path";
import type { AdminLocale } from "@/lib/admin/i18n";

interface AdminUser {
  id: string;
  nameAr: string;
  nameEn: string;
  title: string;
  /** English job title (mirrors `title`) — used by getAdminTitle(). */
  titleEn?: string | null;
  /**
   * LEGACY single-role string — the /me API has NEVER sent it, so it
   * must not drive any UI. Kept optional for older cached payloads.
   */
  role?: string;
  /** RBAC role slugs (e.g. ["system_admin"]) from /me. */
  roles?: string[];
  /**
   * Bilingual role records (highest sortOrder first) from /me — the
   * correct localized role name per admin (round 28: replaces the
   * "every user is an Editor" fallback).
   */
  roleDetails?: Array<{ name: string; nameAr: string; nameEn: string }>;
  gender: string;
  phone: string;
  email: string;
  photo: string | null;
}

interface Notification {
  id: string;
  type: string;
  title: string;
  message: string;
  link: string | null;
  isRead: boolean;
  createdAt: string;
}

const NOTIF_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  INFO: Info,
  SUCCESS: CheckCircle,
  WARNING: AlertTriangle,
  ERROR: XCircle,
  NEW_MESSAGE: Mail,
  NEW_SUBSCRIBER: UserPlus,
  NEW_DONATION: CheckCircle,
  SYSTEM: Info,
};

const NOTIF_COLORS: Record<string, string> = {
  INFO: "text-brand-500 bg-brand-50",
  SUCCESS: "text-green-600 bg-green-50",
  WARNING: "text-gold-500 bg-gold-50",
  ERROR: "text-coral-500 bg-coral-400/10",
  NEW_MESSAGE: "text-brand-500 bg-brand-50",
  NEW_SUBSCRIBER: "text-gold-500 bg-gold-50",
  NEW_DONATION: "text-green-600 bg-green-50",
  SYSTEM: "text-ink-soft bg-cream-dark",
};

// Locale-aware relative time formatter — used in the notifications
// dropdown so timestamps read naturally in both ar + en.
function timeAgo(dateStr: string, locale: AdminLocale): string {
  const date = new Date(dateStr);
  const now = new Date();
  const diff = Math.floor((now.getTime() - date.getTime()) / 1000);
  if (locale === "ar") {
    if (diff < 60) return "الآن";
    if (diff < 3600) return `قبل ${Math.floor(diff / 60)} دقيقة`;
    if (diff < 86400) return `قبل ${Math.floor(diff / 3600)} ساعة`;
    if (diff < 604800) return `قبل ${Math.floor(diff / 86400)} يوم`;
    return date.toLocaleDateString("ar-EG");
  }
  if (diff < 60) return "now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 604800) return `${Math.floor(diff / 86400)}d ago`;
  return date.toLocaleDateString("en-US");
}

export function AdminTopbar({
  admin,
  onMenuClick,
  onLogout,
}: {
  admin: AdminUser | null;
  onMenuClick: () => void;
  onLogout: () => void;
}) {
  const router = useRouter();
  const { t, locale, dir, toggleLocale } = useAdminLanguage();
  const isRtl = dir === "rtl";

  // Welcome-line clock (date + greeting) — RE-RENDER FIX: this state
  // used to tick at 1 Hz, re-rendering the ENTIRE topbar (including
  // the notification dropdown) every second. The welcome line only
  // shows a DATE + day-phase greeting, so a 30s cadence is visually
  // identical while cutting topbar re-renders by ~97%. The live
  // hh:mm:ss pill ticks inside PremiumClock (isolated component).
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- clock must start post-hydration; initial state is null so markup matches the server render exactly
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);

  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [profileOpen, setProfileOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  // Default-password security warning — the flag is set at login
  // (src/app/admin/login/page.tsx) when the account still uses the
  // default password, and cleared after a successful password change
  // (src/app/admin/settings/page.tsx). Read inside useEffect (never
  // during render) so SSR/CSR hydration stays consistent.
  const [showDefaultPwWarning, setShowDefaultPwWarning] = useState(false);
  useEffect(() => {
    try {
      if (sessionStorage.getItem("ba_default_pw") === "1") {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- sessionStorage must be read post-hydration; initial state is false so no hydration mismatch is possible
        setShowDefaultPwWarning(true);
      }
    } catch {
      /* sessionStorage unavailable — banner stays hidden */
    }
  }, []);

  const dismissDefaultPwWarning = () => {
    try {
      sessionStorage.removeItem("ba_default_pw");
    } catch {
      /* ignore */
    }
    setShowDefaultPwWarning(false);
  };

  const dateLocale = locale === "ar" ? "ar-EG" : "en-US";
  const firstName = admin ? getAdminName(admin, locale).split(" ")[0] : "";
  const fallbackName = locale === "ar" ? "مسؤول" : "Admin";

  // ------------------------------------------------------------
  // ROUND 28 — correct job title + role per user (precision fix).
  // The old label mapped a legacy `admin.role` string that the /me
  // API never actually sent, so EVERY admin rendered as "محرر /
  // Editor". Now:
  //   * jobTitle  — the account's real وظيفة (Admin.title/titleEn,
  //                 localized) — the primary line under the name.
  //   * topRole   — the highest-ranked RBAC role record (bilingual)
  //                 for the dropdown badge.
  // Fallbacks keep the chip meaningful for accounts without a job
  // title or role assignment.
  // ------------------------------------------------------------
  const jobTitle = getAdminTitle(admin, locale);
  const topRole = admin?.roleDetails?.[0];
  const topRoleName = topRole
    ? locale === "ar"
      ? topRole.nameAr
      : topRole.nameEn
    : admin?.roles?.[0] || "";
  // The chip under the name: the user's actual job title, falling
  // back to the highest role's localized name.
  const roleLabel = !admin
    ? ""
    : jobTitle || topRoleName || t.topbar.admin;

  // Time-aware greeting (Task 26 — Job E) — derived from the
  // shared `now` clock state so it flips automatically at the
  // boundary (12:00, 17:00, 21:00, 5:00). The greeting string is a
  // template ("صباح الخير، {name} ☀️") with the emoji already baked
  // in; we substitute the first name in here so the emoji stays
  // adjacent to the name in the same text node (no extra element).
  // Before the first client tick (SSR/CSR hydration), `now` is null
  // so we fall back to the "morning" greeting — that keeps the
  // server-rendered markup identical to the first client render.
  const greetingHour = now ? now.getHours() : 5;
  const greetingName = firstName || fallbackName;
  const greetingTemplate =
    greetingHour >= 5 && greetingHour < 12
      ? t.topbar.greetingMorning
      : greetingHour >= 12 && greetingHour < 17
        ? t.topbar.greetingAfternoon
        : greetingHour >= 17 && greetingHour < 21
          ? t.topbar.greetingEvening
          : t.topbar.greetingNight;
  const greeting = greetingTemplate.replace("{name}", greetingName);

  // Fetch notifications — polling every 15s for near-real-time.
  // All setState calls inside `refreshNotifications` happen after
  // `await fetch`, so they are deferred and never run synchronously
  // inside this effect body.
  const refreshNotifications = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/notifications?limit=10", {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = await res.json();
      setNotifications(data.items || []);
      setUnreadCount(data.unreadCount || 0);
    } catch {
      // ignore — transient network errors don't need UI feedback
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- async setState deferred via await inside refreshNotifications
    void refreshNotifications();
    // POLLING FIX: pause the 15s poll while the tab is hidden — the
    // old interval kept firing in background tabs.
    let interval: ReturnType<typeof setInterval> | null = null;
    const startPolling = () => {
      if (!interval) {
        interval = setInterval(() => void refreshNotifications(), 15_000);
      }
    };
    const stopPolling = () => {
      if (interval) {
        clearInterval(interval);
        interval = null;
      }
    };
    if (document.visibilityState === "visible") startPolling();
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        startPolling();
        void refreshNotifications();
      } else {
        stopPolling();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopPolling();
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refreshNotifications]);

  // Close dropdowns on outside click. The setState calls inside
  // `handleClick` only fire later (on user click), not during the
  // effect execution, so this is fine under the lint rule.
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
      if (
        profileRef.current &&
        !profileRef.current.contains(e.target as Node)
      ) {
        setProfileOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  const markAsRead = async (id: string) => {
    try {
      await fetch(`/api/admin/notifications/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "read" }),
      });
      void refreshNotifications();
    } catch {
      // ignore
    }
  };

  const markAllRead = async () => {
    const unread = notifications.filter((n) => !n.isRead);
    if (unread.length === 0) return;
    try {
      // N+1 FIX: fire the PUTs in parallel and refetch ONCE at the end
      // (markAsRead refetches per-item — N sequential refreshes).
      await Promise.all(
        unread.map((n) =>
          fetch(`/api/admin/notifications/${n.id}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "read" }),
          }).catch(() => undefined)
        )
      );
      void refreshNotifications();
    } catch {
      // ignore
    }
  };

  return (
    <>
      {/* Thin amber security banner — visible only while the default
          password is still in use (flag set at login). Dismissible. */}
      {showDefaultPwWarning && (
        <div
          role="alert"
          className="w-full flex items-center justify-center gap-2 px-4 py-1.5 bg-amber-100 border-b border-amber-300 text-amber-900 text-xs md:text-sm font-medium"
        >
          <AlertTriangle className="h-3.5 w-3.5 flex-shrink-0" />
          <span className="text-center">
            {locale === "ar"
              ? "تنبيه أمني: ما زلت تستخدم كلمة المرور الافتراضية — غيّرها الآن من "
              : "Security alert: you are still using the default password — change it now in "}
            <Link
              href={adminPath("/security")}
              className="underline font-bold hover:text-amber-700 transition"
            >
              {locale === "ar" ? "صفحة التغيير" : "the change page"}
            </Link>
          </span>
          <button
            type="button"
            onClick={dismissDefaultPwWarning}
            className="ms-1 p-1 rounded-md hover:bg-amber-200 transition flex-shrink-0"
            aria-label={locale === "ar" ? "إخفاء التنبيه" : "Dismiss warning"}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      <header
        className="sticky top-0 z-30 flex items-center justify-between h-16 px-4 md:px-6 backdrop-blur-xl border-b bg-cream/90 border-brand-100"
      >
      {/* Left: menu + welcome */}
      <div className="flex items-center gap-3">
        <button
          onClick={onMenuClick}
          className="lg:hidden w-10 h-10 flex items-center justify-center rounded-xl bg-brand-500 text-white hover:bg-brand-600 transition"
          aria-label={t.common.view}
        >
          <Menu className="h-5 w-5" />
        </button>
        <div className="hidden sm:block">
          <h1 className="font-bold text-base text-ink">
            {greeting}
          </h1>
          {/* Live date line — re-rendered by the clock tick so it flips
              precisely at midnight instead of freezing at first paint. */}
          <p className="text-xs text-ink-soft">
            {now
              ? now.toLocaleDateString(dateLocale, {
                  weekday: "long",
                  year: "numeric",
                  month: "long",
                  day: "numeric",
                })
              : "\u00A0"}
          </p>
        </div>
      </div>

      {/* Right: clock + language toggle + notifications + profile */}
      <div className="flex items-center gap-2 md:gap-3">
        {/* Premium live clock pill */}
        <PremiumClock locale={locale} dateLocale={dateLocale} />
        {/* Language toggle — premium compact pill */}
        <button
          onClick={toggleLocale}
          className="h-10 px-3 flex items-center gap-1.5 rounded-xl bg-white border border-brand-100 hover:bg-brand-50 hover:border-brand-300 transition group"
          aria-label={
            locale === "ar" ? "Switch to English" : "التبديل إلى العربية"
          }
          title={locale === "ar" ? "English" : "العربية"}
        >
          <Languages className="h-4 w-4 text-brand-600 group-hover:scale-110 transition" />
          <span className="text-xs font-bold text-brand-700">
            {locale === "ar" ? "EN" : "ع"}
          </span>
        </button>

        {/* Notifications */}
        <div className="relative" ref={notifRef}>
          <button
            onClick={() => setNotifOpen((v) => !v)}
            className="relative w-10 h-10 flex items-center justify-center rounded-xl bg-white border border-brand-100 hover:bg-brand-50 transition"
            aria-label={t.topbar.notifications}
          >
            <Bell className="h-5 w-5 text-brand-600" />
            {unreadCount > 0 && (
              <span
                className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 flex items-center justify-center rounded-full text-[10px] font-bold text-white animate-pulse"
                style={{ background: "#D45D3E" }}
              >
                {unreadCount > 9 ? "9+" : unreadCount}
              </span>
            )}
          </button>

          {/* Notifications dropdown */}
          {notifOpen && (
            <div
              className={cn(
                "absolute top-full mt-2 w-80 md:w-96 rounded-2xl shadow-2xl border border-brand-100 overflow-hidden z-50 bg-cream",
                isRtl ? "left-0" : "right-0"
              )}
            >
              <div className="flex items-center justify-between p-4 border-b border-brand-100">
                <h3 className="font-bold text-sm text-ink flex items-center gap-2">
                  <Bell className="h-4 w-4 text-brand-500" />
                  {t.topbar.notifications}
                  {unreadCount > 0 && (
                    <span className="text-xs px-2 py-0.5 rounded-full bg-coral-500 text-white">
                      {unreadCount} {t.topbar.newNotifications}
                    </span>
                  )}
                </h3>
                {unreadCount > 0 && (
                  <button
                    onClick={markAllRead}
                    className="text-xs text-brand-600 hover:underline font-medium"
                  >
                    {t.topbar.markAllRead}
                  </button>
                )}
              </div>
              <div className="max-h-96 overflow-y-auto admin-scrollbar">
                {notifications.length === 0 ? (
                  <div className="p-8 text-center text-ink-soft text-sm">
                    <Bell className="h-8 w-8 mx-auto mb-2 opacity-30" />
                    {t.topbar.noNotifications}
                  </div>
                ) : (
                  notifications.map((n) => {
                    const Icon = NOTIF_ICONS[n.type] || Info;
                    // Translate known system notifications to the
                    // admin's current language (titles + messages are
                    // stored in Arabic; English admins see a full
                    // translation, Arabic admins see the original).
                    const translated = translateNotification(
                      n.title,
                      n.message,
                      n.type,
                      locale
                    );
                    return (
                      <button
                        key={n.id}
                        onClick={() => {
                          if (!n.isRead) markAsRead(n.id);
                          if (n.link) router.push(n.link);
                          setNotifOpen(false);
                        }}
                        className={cn(
                          "w-full flex items-start gap-3 p-3 border-b border-brand-50 hover:bg-brand-50/50 transition text-start",
                          !n.isRead && "bg-brand-50/30"
                        )}
                      >
                        <div
                          className={cn(
                            "w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0",
                            NOTIF_COLORS[n.type] || NOTIF_COLORS.INFO
                          )}
                        >
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="font-semibold text-sm text-ink truncate">
                              {translated.title}
                            </p>
                            {!n.isRead && (
                              <span className="w-2 h-2 rounded-full bg-coral-500 flex-shrink-0" />
                            )}
                          </div>
                          <p className="text-xs text-ink-soft line-clamp-2 mt-0.5">
                            {translated.message}
                          </p>
                          <p className="text-[10px] text-ink-soft/60 mt-1">
                            {timeAgo(n.createdAt, locale)}
                          </p>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
              <div className="p-2 border-t border-brand-100">
                <button
                  onClick={() => {
                    router.push(adminPath("/notifications"));
                    setNotifOpen(false);
                  }}
                  className="w-full text-center py-2 text-sm font-medium text-brand-600 hover:bg-brand-50 rounded-lg transition"
                >
                  {t.topbar.viewAll}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Profile */}
        <div className="relative" ref={profileRef}>
          <button
            onClick={() => setProfileOpen((v) => !v)}
            className="group flex items-center gap-2 p-1 pr-2 rounded-xl bg-white border border-brand-100 hover:bg-brand-50 hover:border-brand-200 transition"
            aria-label={getAdminName(admin, locale) || fallbackName}
          >
            <AdminAvatar admin={admin} size={32} locale={locale} withRing />
            <div className="hidden md:block text-start">
              <div className="text-xs font-bold text-ink leading-tight">
                {getAdminName(admin, locale)}
              </div>
              <div className="text-[10px] text-ink-soft leading-tight">
                {roleLabel}
              </div>
            </div>
          </button>

          {profileOpen && (
            <div
              className={cn(
                "absolute top-full mt-2 w-64 rounded-2xl shadow-2xl border border-brand-100 overflow-hidden z-50 bg-cream",
                isRtl ? "left-0" : "right-0"
              )}
            >
              {/* Profile header — premium: larger 64px avatar with
                  the same gold gradient ring + status dot. Round 28:
                  the header now shows the user's ACTUAL job title
                  (الوظيفة) and their highest-ranked RBAC role badge —
                  no more generic "Editor" for everyone. */}
              <div className="p-4 border-b border-brand-100 text-center">
                <AdminAvatar admin={admin} size={64} locale={locale} withRing />
                <p className="font-bold text-sm text-ink mt-3">
                  {getAdminName(admin, locale)}
                </p>
                <p className="text-xs text-ink-soft" dir="ltr">
                  {admin?.email}
                </p>
                {/* Job title (الوظيفة) — Briefcase icon + localized
                    title, single line with graceful truncation so the
                    text can never overflow the 256px dropdown. */}
                {jobTitle && (
                  <div className="mt-2 flex items-center justify-center gap-1.5 min-w-0">
                    <Briefcase
                      className="h-3 w-3 text-brand-500 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="text-[11px] font-semibold text-ink truncate">
                      {jobTitle}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-center gap-1.5 flex-wrap mt-2">
                  {topRoleName && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-brand-50 text-brand-700 max-w-full">
                      <Shield
                        className="h-2.5 w-2.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span className="truncate">{topRoleName}</span>
                    </span>
                  )}
                  {admin?.phone && (
                    <span
                      className="inline-block text-[10px] font-medium px-2 py-0.5 rounded-full bg-gold-50 text-gold-700"
                      dir="ltr"
                    >
                      {admin.phone}
                    </span>
                  )}
                </div>
              </div>

              {/* Menu items */}
              <div className="p-2 space-y-0.5">
                {/* Settings */}
                <button
                  onClick={() => {
                    router.push(adminPath("/settings"));
                    setProfileOpen(false);
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium text-ink hover:bg-brand-50 transition"
                >
                  <Settings className="h-4 w-4 text-brand-500" />
                  {t.sidebar.settings}
                </button>

                {/* Language toggle */}
                <button
                  onClick={toggleLocale}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium text-ink hover:bg-brand-50 transition"
                >
                  <Languages className="h-4 w-4 text-gold-500" />
                  {locale === "ar" ? "English" : "العربية"}
                  <span className="ms-auto text-[10px] px-1.5 py-0.5 rounded bg-brand-50 text-brand-600 font-bold">
                    {locale === "ar" ? "EN" : "ع"}
                  </span>
                </button>

                {/* Divider */}
                <div className="my-1 border-t border-brand-100" />

                {/* Logout */}
                <button
                  onClick={onLogout}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium text-coral-600 hover:bg-coral-400/10 transition"
                >
                  <LogOut className="h-4 w-4" />
                  {t.auth.logout}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
    </>
  );
}

// ============================================================
// PremiumClock — live bilingual clock for the admin toolbar
// ------------------------------------------------------------
// * Ticks every second (driven by the shared `now` state in AdminTopbar)
// * Locale-aware digits: ar → Arabic-Indic (٠-٩), en → Latin (0-9)
// * 12-hour format with a ص/م · AM/PM badge (locale-aware)
// * Day-phase icon chip: Sunrise / Sun / Sunset / Moon with gradients
// * tabular-nums so digits never jitter between renders
// * Pulsing colon separator for a subtle "alive" feel
// * Full localized date in the tooltip (title)
// ============================================================

type DayPhase = "sunrise" | "day" | "sunset" | "night";

function getDayPhase(date: Date): DayPhase {
  const h = date.getHours();
  if (h >= 5 && h < 8) return "sunrise";
  if (h >= 8 && h < 16) return "day";
  if (h >= 16 && h < 19) return "sunset";
  return "night";
}

const PHASE_META: Record<
  DayPhase,
  { Icon: React.ComponentType<{ className?: string }>; chip: string }
> = {
  sunrise: {
    Icon: Sunrise,
    chip: "bg-gradient-to-br from-gold-300 to-gold-500 text-white",
  },
  day: {
    Icon: Sun,
    chip: "bg-gradient-to-br from-gold-400 to-coral-400 text-white",
  },
  sunset: {
    Icon: Sunset,
    chip: "bg-gradient-to-br from-coral-400 to-coral-500 text-white",
  },
  night: {
    Icon: Moon,
    chip: "bg-gradient-to-br from-brand-600 to-brand-800 text-white",
  },
};

/** Two-digit, locale-aware clock part (ar → Arabic-Indic digits). */
function clockPart(n: number, locale: AdminLocale): string {
  if (locale === "ar") {
    return n.toLocaleString("ar-EG", {
      minimumIntegerDigits: 2,
      useGrouping: false,
    });
  }
  return String(n).padStart(2, "0");
}

function PremiumClock({
  locale,
  dateLocale,
}: {
  locale: AdminLocale;
  dateLocale: string;
}) {
  // RE-RENDER FIX: the 1 Hz tick lives HERE (isolated leaf) — a second
  // tick in the topbar body re-rendered the whole toolbar per second.
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- post-hydration clock start; null initial keeps SSR/CSR markup identical
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 1_000);
    return () => clearInterval(id);
  }, []);
  // Placeholder skeleton until the first client tick — keeps SSR/CSR
  // markup identical (hydration-safe) instead of rendering a server
  // timestamp that would immediately differ.
  if (!now) {
    return (
      <div
        aria-hidden="true"
        className="h-10 px-3 flex items-center gap-2.5 rounded-xl bg-white border border-brand-100 opacity-60"
      >
        <span className="w-7 h-7 rounded-lg bg-cream animate-pulse" />
        <span className="w-14 h-4 rounded bg-cream animate-pulse" />
      </div>
    );
  }

  const hours24 = now.getHours();
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  const minutes = now.getMinutes();
  const seconds = now.getSeconds();
  const isPM = hours24 >= 12;

  // Locale-aware 12-hour display: Arabic keeps ٠-٩ digits naturally,
  // English uses Latin digits — both with tabular-nums for stability.
  const hh = clockPart(hours12, locale);
  const mm = clockPart(minutes, locale);
  const ss = clockPart(seconds, locale);
  const period = locale === "ar" ? (isPM ? "م" : "ص") : isPM ? "PM" : "AM";

  const phase = getDayPhase(now);
  const { Icon: PhaseIcon, chip } = PHASE_META[phase];
  const fullDate = now.toLocaleDateString(dateLocale, {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  return (
    <div
      className="h-10 px-2.5 sm:px-3 flex items-center gap-2 sm:gap-2.5 rounded-xl bg-white border border-brand-100 hover:border-brand-300 hover:bg-brand-50/60 transition select-none"
      title={fullDate}
      aria-live="off"
      role="timer"
      aria-label={fullDate}
    >
      {/* Day-phase icon chip */}
      <span
        className={cn(
          "w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-1 shadow-sm",
          chip
        )}
        aria-hidden="true"
      >
        <PhaseIcon className="h-3.5 w-3.5" />
      </span>

      {/* Time — embedded LTR so hh:mm:ss order is identical in both
          locales; digits themselves are locale-aware. */}
      <div className="flex items-baseline gap-0.5" dir="ltr">
        <span className="text-sm font-bold text-ink tabular-nums tracking-wide">
          {hh}
        </span>
        <span
          className="text-sm font-bold text-coral-500 animate-pulse"
          aria-hidden="true"
        >
          :
        </span>
        <span className="text-sm font-bold text-ink tabular-nums tracking-wide">
          {mm}
        </span>
        {/* Seconds — desktop refinement only, keeps mobile compact */}
        <span className="hidden md:inline text-[10px] font-semibold text-ink-soft tabular-nums">
          :{ss}
        </span>
      </div>

      {/* ص/م · AM/PM badge */}
      <span
        className={cn(
          "text-[10px] font-bold px-1.5 py-0.5 rounded-md tabular-nums",
          "bg-brand-50 text-brand-700"
        )}
      >
        {period}
      </span>
    </div>
  );
}

function AdminAvatar({
  admin,
  size = 40,
  locale,
  withRing = false,
}: {
  admin: AdminUser | null;
  size?: number;
  locale: AdminLocale;
  // Task 26 — Job D: an optional premium gold gradient ring (used by
  // the topbar avatar button + the dropdown's larger avatar). When
  // true, the avatar is wrapped in a 2px gold gradient ring that
  // intensifies (ring-2 → ring-4 + glow) on the parent button's
  // hover state, plus a small green status dot at the bottom-end
  // corner indicating "online/active".
  withRing?: boolean;
}) {
  if (!admin) return null;
  const displayName = getAdminName(admin, locale);
  // Status dot size scales with the avatar — a 4px dot for a 32px
  // avatar is too small to read; a 14px dot on a 64px avatar would
  // dominate. Anchored at ~13% of the avatar's dimension with a
  // floor of 9px and a ceiling of 14px.
  const dotSize = Math.max(9, Math.min(14, Math.round(size * 0.18)));
  // Ring color is a gold gradient via CSS (Tailwind can't do
  // gradient rings natively — a `ring` utility is a single color).
  // We fake it with a wrapping span + a `padding` ring buffer.
  const isMale = admin.gender === "MALE";

  const inner = (
    <>
      {admin.photo ? (
        <img
          src={admin.photo}
          alt={displayName}
          className="rounded-full object-cover flex-shrink-0 w-full h-full"
          style={{ width: size, height: size }}
        />
      ) : (
        <div
          className="rounded-full flex items-center justify-center flex-shrink-0 font-bold w-full h-full"
          style={{
            width: size,
            height: size,
            // Premium diagonal gradient: brand-emerald → gold (the
            // site's two brand accents) — gives the no-photo fallback
            // a warmer, more expensive feel than the old single-
            // color brand gradient. Gender still picks the dominant
            // direction (male → brand-heavy, female → gold-heavy).
            background: isMale
              ? "linear-gradient(135deg, var(--brand-400) 0%, var(--brand-500) 50%, var(--gold-400) 130%)"
              : "linear-gradient(135deg, var(--gold-400) 0%, var(--gold-500) 50%, var(--brand-400) 130%)",
            color: "white",
            fontSize: size * 0.4,
          }}
        >
          {displayName.charAt(0) || (locale === "ar" ? "؟" : "?")}
        </div>
      )}
      {/* Status dot — small green dot at the bottom-end corner of
          the avatar, indicating "online/active". Wrapped in a tiny
          white ring so it stays visible against any avatar color. */}
      <span
        aria-hidden
        className="absolute bottom-0 end-0 rounded-full bg-green-500 border-2 border-white shadow-sm"
        style={{ width: dotSize, height: dotSize }}
      />
    </>
  );

  if (!withRing) {
    // Non-ring path — used by old call sites that haven't been
    // upgraded. Renders the plain avatar (photo or gradient) with
    // the status dot, no premium ring.
    return (
      <div className="relative inline-block" style={{ width: size, height: size }}>
        {admin.photo ? (
          <img
            src={admin.photo}
            alt={displayName}
            className="rounded-full object-cover flex-shrink-0"
            style={{ width: size, height: size }}
          />
        ) : (
          <div
            className="rounded-full flex items-center justify-center flex-shrink-0 font-bold"
            style={{
              width: size,
              height: size,
              background: isMale
                ? "linear-gradient(135deg, var(--brand-400), var(--brand-500))"
                : "linear-gradient(135deg, var(--gold-400), var(--gold-500))",
              color: "white",
              fontSize: size * 0.4,
            }}
          >
            {displayName.charAt(0) || (locale === "ar" ? "؟" : "?")}
          </div>
        )}
        <span
          aria-hidden
          className="absolute bottom-0 end-0 rounded-full bg-green-500 border-2 border-white shadow-sm"
          style={{ width: dotSize, height: dotSize }}
        />
      </div>
    );
  }

  // Premium ring path — the avatar is wrapped in a 2px gold
  // gradient ring (faked via a padding-buffer + outer rounded div
  // with the gradient background; the avatar sits inside). On the
  // parent button's hover state, the ring intensifies via the
  // `group-hover:` variants.
  return (
    <span
      className="relative inline-block rounded-full bg-gradient-to-br from-gold-300 via-gold-400 to-brand-500 p-[2px] shadow-md transition-all duration-300 group-hover:shadow-glow group-hover:scale-105 group-hover:ring-2 group-hover:ring-gold-200"
      style={{ width: size + 4, height: size + 4 }}
      aria-label={displayName}
    >
      <span
        className="block rounded-full bg-white overflow-hidden relative"
        style={{ width: size, height: size }}
      >
        {inner}
      </span>
    </span>
  );
}
