"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFetch } from "@/lib/admin/use-fetch";
import { StatCard } from "@/components/shared/stat-card";
import { formatAmountWithCurrency } from "@/lib/currencies";
import { SkeletonStatRow } from "@/components/admin/skeleton";
import { useAdminLanguage } from "@/lib/admin/admin-language-provider";
import { premiumToast } from "@/lib/admin/toast";
import type { AdminDictionary, AdminLocale } from "@/lib/admin/i18n";
import { translateActivitySummary } from "@/lib/admin/translate";
import { translateProofMethod } from "@/lib/admin/method-translate";
import { adminPath } from "@/lib/admin/admin-path";
import { cn } from "@/lib/utils";
import {
  Images,
  Wallet,
  FileCheck2,
  Users,
  Mail,
  FileText,
  Layers,
  MessageSquare,
  Activity as ActivityIcon,
  ArrowLeft,
  RefreshCw,
} from "lucide-react";
import Link from "next/link";

// ============================================================
// Admin Dashboard — premium, compact, bilingual
// ============================================================

interface DashboardData {
  stats: {
    media: { total: number; published: number };
    donations: { total: number; active: number };
    admins: { total: number; active: number };
    subscribers: { total: number; active: number };
    blog: { total: number; published: number };
    sections: { total: number };
    messages: { total: number; unread: number };
    notifications: { total: number; unread: number };
    activity: { total: number };
    proofs: { total: number; pending: number };
  };
  charts: {
    activityTrend: { date: string; count: number }[];
    mediaByCategory: { category: string; count: number }[];
    mediaCategories: Array<{
      name: string;
      nameAr: string;
      nameEn: string;
      color: string;
      icon: string;
    }>;
  };
  recent: {
    activity: Array<{
      id: string;
      action: string;
      entity: string;
      summary: string;
      createdAt: string;
      admin: {
        nameAr: string;
        nameEn: string;
        photo: string | null;
        gender: string;
      } | null;
    }>;
    notifications: Array<{
      id: string;
      type: string;
      title: string;
      message: string;
      isRead: boolean;
      createdAt: string;
    }>;
    messages: Array<{
      id: string;
      name: string;
      subject: string | null;
      isRead: boolean;
      createdAt: string;
    }>;
    proofs: Array<{
      id: string;
      donorName: string;
      method: string;
      amount: string | null;
      currency: string | null;
      status: "PENDING" | "REVIEWED" | "CONFIRMED" | "REJECTED" | "CANCELLED";
      createdAt: string;
    }>;
  };
  generatedAt: string;
}

const ACTION_ICONS: Record<string, string> = {
  CREATE: "➕",
  UPDATE: "✏️",
  DELETE: "🗑️",
  RESTORE: "♻️",
  LOGIN: "🔑",
  LOGOUT: "🚪",
  PUBLISH: "📢",
  UNPUBLISH: "🔇",
};

const CATEGORY_COLORS: Record<string, string> = {
  RELIEF: "#E89947",
  EMPOWER: "#D45D3E",
  TRAINING: "#1E6B5C",
  PEACE: "#2D8B6E",
};

function getCategoryLabel(
  category: string,
  t: AdminDictionary,
  locale: AdminLocale,
  mediaCategories?: Array<{ name: string; nameAr: string; nameEn: string }>
): string {
  // First check the dynamic list (custom categories) — return the
  // name in the current locale.
  if (mediaCategories) {
    const found = mediaCategories.find((c) => c.name === category);
    if (found) {
      return locale === "ar" ? found.nameAr : found.nameEn;
    }
  }
  // Fall back to built-in default category labels
  switch (category) {
    case "RELIEF":
      return t.media.relief;
    case "EMPOWER":
      return t.media.empower;
    case "TRAINING":
      return t.media.training;
    case "PEACE":
      return t.media.peace;
    default:
      return category;
  }
}

function getCategoryColor(
  category: string,
  mediaCategories?: Array<{ name: string; color: string }>
): string {
  if (mediaCategories) {
    const found = mediaCategories.find((c) => c.name === category);
    if (found) return found.color;
  }
  return CATEGORY_COLORS[category] || "#1E6B5C";
}

function timeAgo(dateStr: string, locale: "ar" | "en"): string {
  const date = new Date(dateStr);
  const now = new Date();
  const diff = Math.floor((now.getTime() - date.getTime()) / 1000);
  if (locale === "ar") {
    if (diff < 60) return "الآن";
    if (diff < 3600) return `قبل ${Math.floor(diff / 60)} د`;
    if (diff < 86400) return `قبل ${Math.floor(diff / 3600)} س`;
    return `قبل ${Math.floor(diff / 86400)} ي`;
  }
  if (diff < 60) return "now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

export default function AdminDashboard() {
  const { t, locale } = useAdminLanguage();

  // ---------- Premium refresh (accurate data pull) ----------
  // `refreshKey` changes the useFetch URL with ?fresh=1, which the
  // dashboard API treats as an explicit cache BYPASS — the button
  // always lands the truly newest aggregates (the 60s server cache
  // would otherwise silently serve the previous snapshot).
  const [refreshKey, setRefreshKey] = useState(0);
  const { data, loading, refreshing, error } = useFetch<DashboardData>(
    refreshKey > 0
      ? `/api/admin/dashboard?fresh=1&_=${refreshKey}`
      : "/api/admin/dashboard",
    { cache: "no-store" }
  );
  const refresh = useCallback(() => setRefreshKey((k) => k + 1), []);

  // ---------- Premium refresh feedback ----------
  // Silent (skeleton-free) refresh: useFetch keeps the current
  // data visible while re-requesting. When the in-flight refresh
  // settles we surface ONE toast — success when fresh data
  // landed, an actionable error otherwise. The dictionary is
  // read through a ref (passively synced) so a mid-refresh
  // language switch can't re-fire the toast.
  const tRef = useRef(t);
  useEffect(() => {
    tRef.current = t;
  }, [t]);
  const wasRefreshing = useRef(false);
  useEffect(() => {
    if (wasRefreshing.current && !refreshing) {
      if (error) premiumToast.error(tRef.current.dashboard.refreshFailed);
      else premiumToast.success(tRef.current.dashboard.refreshed);
    }
    wasRefreshing.current = refreshing;
  }, [refreshing, error]);

  const localeStr = locale === "ar" ? "ar-EG" : "en-US";
  const systemText = locale === "ar" ? "النظام" : "System";
  const noSubjectText = locale === "ar" ? "بدون موضوع" : "No subject";
  const proofsTitle = locale === "ar" ? "آخر إثباتات التبرع" : "Recent donation proofs";
  const proofsViewAll = locale === "ar" ? "عرض الكل" : "View all";
  const proofsPending = locale === "ar" ? "جديد" : "new";
  const proofsEmpty =
    locale === "ar" ? "لا توجد إثباتات بعد" : "No proofs yet";

  // ---------- Method translation for the recent-proofs widget ----
  // The donor may have submitted the proof's `method` label in
  // either Arabic or English; the admin always sees their active
  // locale. Async lookup with the in-memory accounts cache; updates
  // the local map state once translations resolve. Mirrors the
  // proofs page pattern (see src/app/admin/proofs/page.tsx).
  const recentProofs = useMemo(
    () => data?.recent?.proofs ?? [],
    [data]
  );
  const [proofMethodLabels, setProofMethodLabels] = useState<
    Record<string, string>
  >({});
  useEffect(() => {
    if (recentProofs.length === 0) return;
    let active = true;
    (async () => {
      const entries = await Promise.all(
        recentProofs.map(
          async (p) => [p.id, await translateProofMethod(p.method, locale)] as const
        )
      );
      if (active) {
        setProofMethodLabels((prev) => {
          const next = { ...prev };
          for (const [id, label] of entries) next[id] = label;
          return next;
        });
      }
    })();
    return () => {
      active = false;
    };
  }, [recentProofs, locale]);

  if (loading || !data) {
    return (
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-ink">{t.dashboard.title}</h1>
          <p className="text-sm text-ink-soft mt-1">{t.dashboard.subtitle}</p>
        </div>
        <SkeletonStatRow count={8} />
      </div>
    );
  }

  const { stats, charts, recent } = data;
  const maxActivity = Math.max(
    ...charts.activityTrend.map((d) => d.count),
    1
  );
  const maxCategory = Math.max(
    ...charts.mediaByCategory.map((d) => d.count),
    1
  );

  return (
    <div className="space-y-5">
      {/* Page header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink">
            {t.dashboard.title}
          </h1>
          <p className="text-sm text-ink-soft mt-1">{t.dashboard.subtitle}</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {/* Live pill — last sync timestamp (announced politely) */}
          <div
            className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white border border-brand-100"
            aria-live="polite"
            title={`${t.dashboard.lastSync}: ${new Date(data.generatedAt).toLocaleString(localeStr)}`}
          >
            <span
              className={cn(
                "w-2 h-2 rounded-full animate-pulse",
                refreshing ? "bg-gold-500" : "bg-green-500"
              )}
            />
            <span className="text-xs font-medium text-ink-soft tabular-nums">
              {refreshing
                ? t.dashboard.refreshing
                : `${t.dashboard.live} — ${new Date(data.generatedAt).toLocaleTimeString(localeStr)}`}
            </span>
          </div>
          {/* Premium refresh button — pulls fresh data without
              blanking the page (silent refresh keeps the current
              view while the request is in flight). */}
          <button
            type="button"
            onClick={refresh}
            disabled={refreshing}
            aria-label={
              refreshing ? t.dashboard.refreshing : t.dashboard.refreshNow
            }
            title={
              refreshing ? t.dashboard.refreshing : t.dashboard.refreshNow
            }
            className={cn(
              "group inline-flex items-center gap-2 px-4 h-9 rounded-xl",
              "text-white text-xs font-bold tracking-wide",
              "bg-gradient-to-br from-[#2D8B6E] to-[#1E6B5C]",
              "shadow-[0_4px_14px_-6px_rgba(30,107,92,0.55)]",
              "hover:shadow-[0_6px_18px_-6px_rgba(30,107,92,0.65)] hover:brightness-105",
              "active:scale-[0.97] transition-all duration-200",
              "focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-300 focus-visible:ring-offset-1",
              "disabled:opacity-80 disabled:cursor-wait",
              "overflow-hidden relative"
            )}
          >
            <RefreshCw
              className={cn(
                "h-3.5 w-3.5 flex-shrink-0 transition-transform duration-300",
                refreshing ? "animate-spin" : "group-hover:rotate-45"
              )}
            />
            <span>{t.dashboard.refreshNow}</span>
          </button>
        </div>
      </div>

      {/* Stat cards grid — 8 cards in a balanced 4×2 grid on
          desktop (2 columns on mobile). The internal "notifications"
          card was retired: the topbar badge already surfaces unread
          notifications, so the grid lands on exactly 4×2. */}
      <div className="stat-stagger grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard
          label={t.dashboard.mediaItems}
          value={stats.media.total}
          icon={Images}
          color="brand"
          subtitle={`${stats.media.published} ${t.dashboard.published}`}
        />
        <StatCard
          label={t.dashboard.donationAccounts}
          value={stats.donations.total}
          icon={Wallet}
          color="gold"
          subtitle={`${stats.donations.active} ${t.dashboard.active}`}
        />
        <StatCard
          label={t.dashboard.donationProofs}
          value={stats.proofs.total}
          icon={FileCheck2}
          color="gold"
          subtitle={`${stats.proofs.pending} ${t.dashboard.newCount}`}
        />
        <StatCard
          label={t.dashboard.admins}
          value={stats.admins.total}
          icon={Users}
          color="coral"
          subtitle={`${stats.admins.active} ${t.dashboard.active}`}
        />
        <StatCard
          label={t.dashboard.subscribers}
          value={stats.subscribers.total}
          icon={Mail}
          color="blue"
          subtitle={`${stats.subscribers.active} ${t.dashboard.active}`}
        />
        <StatCard
          label={t.dashboard.blogPosts}
          value={stats.blog.total}
          icon={FileText}
          color="purple"
          subtitle={`${stats.blog.published} ${t.dashboard.published}`}
        />
        <StatCard
          label={t.dashboard.sections}
          value={stats.sections.total}
          icon={Layers}
          color="green"
        />
        <StatCard
          label={t.dashboard.contactMessages}
          value={stats.messages.total}
          icon={MessageSquare}
          color="brand"
          subtitle={`${stats.messages.unread} ${t.dashboard.unread}`}
        />
      </div>

      {/* Charts row */}
      <div className="grid lg:grid-cols-3 gap-5">
        {/* Activity trend chart */}
        <div className="lg:col-span-2 bg-white rounded-2xl p-5 border border-brand-50 shadow-sm">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h3 className="font-bold text-ink">
                {t.dashboard.activity7Days}
              </h3>
              <p className="text-xs text-ink-soft">
                {t.dashboard.totalActivity}: {stats.activity.total}
              </p>
            </div>
            <ActivityIcon className="h-5 w-5 text-brand-400" />
          </div>
          <div className="flex items-end justify-between gap-2 h-36">
            {charts.activityTrend.map((day, idx) => {
              const height = (day.count / maxActivity) * 100;
              const date = new Date(day.date);
              const dayName = date.toLocaleDateString(localeStr, {
                weekday: "short",
              });
              return (
                <div
                  key={idx}
                  className="flex-1 flex flex-col items-center gap-2 group"
                >
                  <div className="text-xs font-bold text-ink opacity-0 group-hover:opacity-100 transition">
                    {day.count}
                  </div>
                  <div
                    className="w-full rounded-t-lg transition-all duration-500 hover:opacity-80"
                    style={{
                      height: `${Math.max(height, 4)}%`,
                      background:
                        "linear-gradient(180deg, #2D8B6E 0%, #1E6B5C 100%)",
                      minHeight: 8,
                    }}
                  />
                  <span className="text-[10px] text-ink-soft font-medium">
                    {dayName}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Media by category */}
        <div className="bg-white rounded-2xl p-5 border border-brand-50 shadow-sm">
          <h3 className="font-bold text-ink mb-1">
            {t.dashboard.mediaByCategory}
          </h3>
          <p className="text-xs text-ink-soft mb-5">
            {t.dashboard.mediaDistribution}
          </p>
          <div className="space-y-3.5">
            {charts.mediaByCategory.map((cat) => (
              <div key={cat.category}>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-sm font-medium text-ink">
                    {getCategoryLabel(cat.category, t, locale, charts.mediaCategories)}
                  </span>
                  <span className="text-sm font-bold text-ink-soft">
                    {cat.count}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-cream-dark overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-700"
                    style={{
                      width: `${(cat.count / maxCategory) * 100}%`,
                      backgroundColor: getCategoryColor(
                        cat.category,
                        charts.mediaCategories
                      ),
                    }}
                  />
                </div>
              </div>
            ))}
            {charts.mediaByCategory.length === 0 && (
              <p className="text-sm text-ink-soft text-center py-4">
                {t.common.noData}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Recent activity + messages */}
      <div className="grid lg:grid-cols-2 gap-5">
        {/* Recent activity */}
        <div className="bg-white rounded-2xl p-5 border border-brand-50 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-bold text-ink">
              {t.dashboard.recentActivity}
            </h3>
            <Link
              href={adminPath("/activity")}
              className="text-xs text-brand-600 hover:underline font-medium flex items-center gap-1"
            >
              {t.dashboard.viewAll}
              <ArrowLeft className="h-3 w-3" />
            </Link>
          </div>
          <div className="space-y-3">
            {recent.activity.slice(0, 5).map((act) => {
              const adminName = act.admin
                ? locale === "ar"
                  ? act.admin.nameAr
                  : act.admin.nameEn
                : systemText;
              const summary = translateActivitySummary(
                act.summary,
                act.action,
                act.entity,
                locale
              );
              return (
                <div key={act.id} className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-brand-50 flex items-center justify-center text-sm flex-shrink-0">
                    {ACTION_ICONS[act.action] || "•"}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-ink truncate">{summary}</p>
                    <p className="text-[10px] text-ink-soft">
                      {adminName} • {timeAgo(act.createdAt, locale)}
                    </p>
                  </div>
                </div>
              );
            })}
            {recent.activity.length === 0 && (
              <p className="text-sm text-ink-soft text-center py-4">
                {t.dashboard.noActivity}
              </p>
            )}
          </div>
        </div>

        {/* Recent messages */}
        <div className="bg-white rounded-2xl p-5 border border-brand-50 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-bold text-ink">
              {t.dashboard.recentMessages}
            </h3>
            <Link
              href={adminPath("/contact")}
              className="text-xs text-brand-600 hover:underline font-medium flex items-center gap-1"
            >
              {t.dashboard.viewAll}
              <ArrowLeft className="h-3 w-3" />
            </Link>
          </div>
          <div className="space-y-2">
            {recent.messages.map((msg) => (
              <Link
                key={msg.id}
                href={adminPath("/contact")}
                className="flex items-center gap-3 p-2 rounded-lg hover:bg-brand-50/50 transition"
              >
                <div
                  className={`w-2 h-2 rounded-full flex-shrink-0 ${
                    msg.isRead ? "bg-ink-soft/30" : "bg-coral-500"
                  }`}
                />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-ink truncate">
                    {msg.name}
                  </p>
                  <p className="text-xs text-ink-soft truncate">
                    {msg.subject || noSubjectText}
                  </p>
                </div>
                <span className="text-[10px] text-ink-soft flex-shrink-0">
                  {timeAgo(msg.createdAt, locale)}
                </span>
              </Link>
            ))}
            {recent.messages.length === 0 && (
              <p className="text-sm text-ink-soft text-center py-4">
                {t.dashboard.noMessages}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Recent donation proofs — full-width premium strip */}
      <div className="bg-white rounded-2xl p-5 border border-brand-50 shadow-sm">
        <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
          <div className="flex items-center gap-2.5">
            <span
              className="w-8 h-8 rounded-lg flex items-center justify-center shadow-sm"
              style={{
                background: "linear-gradient(135deg, #1E6B5C, #2D8B6E)",
                color: "white",
              }}
            >
              <FileCheck2 className="h-4 w-4" />
            </span>
            <div>
              <h3 className="font-bold text-ink">{proofsTitle}</h3>
              <p className="text-[10px] text-ink-soft">
                {stats.proofs.total} —{" "}
                <span className="text-gold-600 font-bold">
                  {stats.proofs.pending} {proofsPending}
                </span>
              </p>
            </div>
          </div>
          <Link
            href={adminPath("/proofs")}
            className="text-xs text-brand-600 hover:underline font-medium flex items-center gap-1"
          >
            {proofsViewAll}
            <ArrowLeft className="h-3 w-3" />
          </Link>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-2.5">
          {recent.proofs.map((proof) => {
            const statusColor =
              proof.status === "PENDING"
                ? "bg-gold-50 text-gold-700"
                : proof.status === "REVIEWED"
                  ? "bg-blue-50 text-blue-700"
                  : proof.status === "CONFIRMED"
                    ? "bg-green-50 text-green-700"
                    : proof.status === "REJECTED"
                      ? "bg-coral-400/10 text-coral-600"
                      : "bg-slate-100 text-slate-600";
            return (
              <Link
                key={proof.id}
                href={adminPath("/proofs")}
                className="p-3 rounded-xl border border-brand-50 hover:border-brand-200 hover:bg-brand-50/40 transition group"
              >
                <div className="flex items-center justify-between gap-1.5 mb-1.5">
                  <p className="text-sm font-bold text-ink truncate group-hover:text-brand-700 transition">
                    {proof.donorName}
                  </p>
                  <span
                    className={`w-2 h-2 rounded-full flex-shrink-0 ${
                      proof.status === "PENDING"
                        ? "bg-gold-500"
                        : proof.status === "REVIEWED"
                          ? "bg-blue-500"
                          : proof.status === "CONFIRMED"
                            ? "bg-green-500"
                            : proof.status === "REJECTED"
                              ? "bg-coral-500"
                              : "bg-slate-500"
                    }`}
                  />
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${statusColor}`}
                  >
                    {proofMethodLabels[proof.id] ?? proof.method}
                  </span>
                  {proof.amount && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-cream-dark text-ink-soft">
                      {formatAmountWithCurrency(proof.amount, proof.currency)}
                    </span>
                  )}
                </div>
                <p className="text-[10px] text-ink-soft mt-1.5">
                  {timeAgo(proof.createdAt, locale)}
                </p>
              </Link>
            );
          })}
          {recent.proofs.length === 0 && (
            <p className="text-sm text-ink-soft text-center py-4 col-span-full">
              {proofsEmpty}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
