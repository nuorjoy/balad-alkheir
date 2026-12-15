"use client";

import { useState, useMemo, useRef, useEffect, type ComponentType } from "react";
import { useFetch } from "@/lib/admin/use-fetch";
import { useAdminLanguage } from "@/lib/admin/admin-language-provider";
import { LoadingState, ErrorState, EmptyState } from "@/components/admin/states";
import {
  translateActivitySummary,
  translateEntityName,
  ACTION_LABELS,
  ENTITY_LABELS,
} from "@/lib/admin/translate";
import type { AdminLocale } from "@/lib/admin/i18n";
import {
  Activity as ActivityIcon,
  Search,
  Plus,
  Pencil,
  Trash2,
  RefreshCw,
  RotateCcw,
  Filter,
  ChevronRight,
  ChevronLeft,
  Calendar,
  User,
  Globe,
  History,
  Upload,
  Download,
} from "lucide-react";
import { cn } from "@/lib/utils";

// ============================================================
// Activity Log — Premium Timeline UI (bilingual)
// ------------------------------------------------------------
// Action icons + colors:
//   LOGIN    → DoorEnterIcon (custom), GREEN/emerald gradient
//              chip: a LITERAL door on the right + an arrow whose
//              head reaches the door — the arrow ENTERS the door
//              ("تسجيل دخول" at a glance)
//   LOGOUT   → DoorExitIcon (custom), RED gradient chip: a literal
//              door on the left + an arrow LEAVING it — the arrow
//              EXITS the door ("سهم يخرج من الباب" — unmistakable)
//   The two glyphs share one visual language (door + arrow) and
//   differ only in arrangement, so direction reads instantly.
//   Both mirror via rtl:-scale-x-100 so the in/out semantics stay
//   true on the Arabic page too. Rendered at 18px (vs 16px for the
//   CRUD glyphs) — the security rows carry the visual weight.
//   CREATE   → Plus icon, green
//   UPDATE   → Pencil icon, blue
//   DELETE   → Trash2 icon, coral
//   RESTORE  → RotateCcw icon, gold
//   PUBLISH  → Upload icon, brand
//   UNPUBLISH→ Download icon, gray
// Session events (LOGIN/LOGOUT) deliberately carry a bolder gradient
// treatment than the CRUD pastels — they are the security-critical
// rows and deserve the visual weight (premium hierarchy).
//
// The `summary` strings stored in the DB are written in Arabic by
// the API routes (see `logActivity` call sites). We translate them
// to English client-side via `translateActivitySummary` — no DB
// changes are needed. Action/entity labels come from
// `ACTION_LABELS` / `ENTITY_LABELS` in `@/lib/admin/translate`.
// ============================================================

// ---- Custom directional door glyphs (round 31) ----------------
// Lucide's LogIn/LogOut brackets read as abstract "[→" — the user
// asked for an arrow that literally EXITS a door. These two SVGs
// follow the emergency-exit pictogram convention: a solid door +
// an arrow whose direction relative to the door carries the
// meaning. Stroke style matches the lucide set (24 viewBox,
// round caps/joins) so the timeline stays visually coherent.

/** LOGIN — arrow ENTERING the door (door on the right). */
function DoorEnterIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.1}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {/* the door */}
      <rect x="12.5" y="3.5" width="8.5" height="17" rx="1.4" />
      <circle cx="14.6" cy="12" r="0.9" fill="currentColor" stroke="none" />
      {/* the arrow — its head reaches the door edge (entering) */}
      <path d="M2 12h7" />
      <path d="m8.2 8.2 3.6 3.8-3.6 3.8" />
    </svg>
  );
}

/** LOGOUT — arrow EXITING the door (door on the left). */
function DoorExitIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.1}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {/* the door */}
      <rect x="3" y="3.5" width="8.5" height="17" rx="1.4" />
      <circle cx="9.4" cy="12" r="0.9" fill="currentColor" stroke="none" />
      {/* the arrow — leaves the door and heads away (exiting) */}
      <path d="M14 12h6" />
      <path d="m17.2 8.2 3.6 3.8-3.6 3.8" />
    </svg>
  );
}

type ActionType =
  | "CREATE"
  | "UPDATE"
  | "DELETE"
  | "RESTORE"
  | "LOGIN"
  | "LOGOUT"
  | "PUBLISH"
  | "UNPUBLISH";

interface ActivityEntry {
  id: string;
  action: ActionType;
  entity: string;
  entityId: string | null;
  entityName: string | null;
  summary: string;
  adminId: string | null;
  admin: {
    id: string;
    nameAr: string;
    nameEn: string;
    photo: string | null;
    gender: string;
  } | null;
  ipAddress: string | null;
  metadata: string | null;
  createdAt: string;
}

interface ActivityResponse {
  items: ActivityEntry[];
  total: number;
  page: number;
  totalPages: number;
  filters: {
    entities: string[];
    actions: string[];
  };
}

const ACTION_META: Record<
  ActionType,
  {
    color: string;
    bg: string;
    ring: string;
    // Lucide glyphs and the custom door SVGs share this contract.
    icon: ComponentType<{ className?: string }>;
    // Directional glyphs (login/logout) mirror on RTL pages so the
    // "inward/outward" semantics read naturally in Arabic too.
    iconClass?: string;
  }
> = {
  CREATE: {
    color: "text-green-700",
    bg: "bg-green-100",
    ring: "ring-green-200",
    icon: Plus,
  },
  UPDATE: {
    color: "text-blue-700",
    bg: "bg-blue-100",
    ring: "ring-blue-200",
    icon: Pencil,
  },
  DELETE: {
    color: "text-coral-600",
    bg: "bg-coral-400/15",
    ring: "ring-coral-400/30",
    icon: Trash2,
  },
  RESTORE: {
    color: "text-gold-700",
    bg: "bg-gold-100",
    ring: "ring-gold-200",
    icon: RotateCcw,
  },
  // LOGIN → GREEN (entering): gradient emerald chip + the custom
  // DoorEnter glyph — arrow head reaches INTO the literal door.
  // rtl:-scale-x-100 mirrors the glyph so "inward" stays true in RTL.
  LOGIN: {
    color: "text-white",
    bg: "bg-gradient-to-br from-emerald-400 to-emerald-600",
    ring: "ring-emerald-200",
    icon: DoorEnterIcon,
    iconClass: "rtl:-scale-x-100",
  },
  // LOGOUT → RED (exiting): gradient red chip + the custom DoorExit
  // glyph — the arrow LEAVES the literal door (سهم يخرج من الباب),
  // mirrored on RTL pages.
  LOGOUT: {
    color: "text-white",
    bg: "bg-gradient-to-br from-red-400 to-red-600",
    ring: "ring-red-200",
    icon: DoorExitIcon,
    iconClass: "rtl:-scale-x-100",
  },
  PUBLISH: {
    color: "text-brand-700",
    bg: "bg-brand-50",
    ring: "ring-brand-200",
    icon: Upload,
  },
  UNPUBLISH: {
    color: "text-ink-soft",
    bg: "bg-cream-dark",
    ring: "ring-ink-soft/20",
    icon: Download,
  },
};

// Entity display labels are sourced from ENTITY_LABELS in
// @/lib/admin/translate (bilingual dictionary keyed by locale).

const ENTITY_OPTION_VALUES = [
  "all",
  "MediaItem",
  "DonationAccount",
  "Admin",
  "BlogPost",
  "Section",
];

const ACTION_OPTION_VALUES = [
  "all",
  "CREATE",
  "UPDATE",
  "DELETE",
  "RESTORE",
  "LOGIN",
  "LOGOUT",
];

const PAGE_SIZE = 25;

function pickLabel(
  dict: Record<string, string>,
  key: string,
  locale: AdminLocale
): string {
  return dict[key] || (locale === "ar" ? key : key);
}

export default function ActivityPage() {
  const { t, locale } = useAdminLanguage();
  const isAr = locale === "ar";
  const localeStr = isAr ? "ar-EG" : "en-US";
  const [entity, setEntity] = useState("all");
  const [action, setAction] = useState("all");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);
  const [tick, setTick] = useState(0);

  // Debounce search manually
  const [searchTick, setSearchTick] = useState(0);
  // DEBOUNCE FIX: the timer was never stored/cleared — typing N chars
  // scheduled N overlapping timers → N sequential fetches (the exact
  // pattern every other page guards against with a searchTimer ref).
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
    },
    []
  );
  const onSearchChange = (val: string) => {
    setSearch(val);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      setDebouncedSearch(val);
      setSearchTick((t) => t + 1);
    }, 350);
  };

  const queryParams = useMemo(() => {
    const params = new URLSearchParams();
    if (entity !== "all") params.set("entity", entity);
    if (action !== "all") params.set("action", action);
    if (debouncedSearch) params.set("search", debouncedSearch);
    if (dateFrom) params.set("dateFrom", dateFrom);
    if (dateTo) params.set("dateTo", dateTo);
    params.set("page", String(page));
    params.set("limit", String(PAGE_SIZE));
    return params.toString();
  }, [entity, action, debouncedSearch, dateFrom, dateTo, page, searchTick, tick]);

  const { data, loading, error, refetch } = useFetch<ActivityResponse>(
    `/api/admin/activity?${queryParams}`
  );

  const resetFilters = () => {
    setEntity("all");
    setAction("all");
    setSearch("");
    setDebouncedSearch("");
    setDateFrom("");
    setDateTo("");
    setPage(1);
  };

  const hasActiveFilters =
    entity !== "all" ||
    action !== "all" ||
    debouncedSearch !== "" ||
    dateFrom !== "" ||
    dateTo !== "";

  const items = data?.items || [];
  const totalPages = data?.totalPages || 1;
  const total = data?.total || 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink flex items-center gap-2">
            <span
              className="w-9 h-9 rounded-xl flex items-center justify-center"
              style={{
                background: "linear-gradient(135deg, #1E6B5C, #0F3D34)",
                color: "white",
              }}
            >
              <ActivityIcon className="h-5 w-5" />
            </span>
            {t.activity.title}
          </h1>
          <p className="text-sm text-ink-soft mt-1.5">
            {t.activity.summaryCount(total)}
          </p>
        </div>
        <button
          onClick={() => setTick((t) => t + 1)}
          className="w-10 h-10 flex items-center justify-center rounded-xl bg-white border border-brand-100 hover:bg-brand-50 transition"
          aria-label={t.common.refresh}
          title={t.common.refresh}
        >
          <RefreshCw className="h-4 w-4 text-brand-600" />
        </button>
      </div>

      {/* Filter bar */}
      <div className="bg-white rounded-2xl border border-brand-50 shadow-sm p-4">
        <div className="flex items-center gap-2 mb-3 text-xs font-semibold text-ink-soft">
          <Filter className="h-3.5 w-3.5" />
          {t.activity.filterResults}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          {/* Entity */}
          <div className="md:col-span-3">
            <label className="block text-[11px] font-semibold text-ink-soft mb-1">
              {t.activity.entity}
            </label>
            <select
              value={entity}
              onChange={(e) => {
                setEntity(e.target.value);
                setPage(1);
              }}
              className="form-input !py-2 !text-sm"
            >
              {ENTITY_OPTION_VALUES.map((val) => (
                <option key={val} value={val}>
                  {val === "all"
                    ? t.common.all
                    : pickLabel(ENTITY_LABELS[locale], val, locale)}
                </option>
              ))}
            </select>
          </div>

          {/* Action */}
          <div className="md:col-span-3">
            <label className="block text-[11px] font-semibold text-ink-soft mb-1">
              {t.activity.action}
            </label>
            <select
              value={action}
              onChange={(e) => {
                setAction(e.target.value);
                setPage(1);
              }}
              className="form-input !py-2 !text-sm"
            >
              {ACTION_OPTION_VALUES.map((val) => (
                <option key={val} value={val}>
                  {val === "all"
                    ? t.common.all
                    : pickLabel(ACTION_LABELS[locale], val, locale)}
                </option>
              ))}
            </select>
          </div>

          {/* Date range */}
          <div className="md:col-span-3">
            <label className="block text-[11px] font-semibold text-ink-soft mb-1">
              {t.activity.from}
            </label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(1);
              }}
              className="form-input !py-2 !text-sm"
            />
          </div>
          <div className="md:col-span-3">
            <label className="block text-[11px] font-semibold text-ink-soft mb-1">
              {t.activity.to}
            </label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(1);
              }}
              className="form-input !py-2 !text-sm"
            />
          </div>

          {/* Search */}
          <div className="md:col-span-9">
            <label className="block text-[11px] font-semibold text-ink-soft mb-1">
              {isAr ? "بحث في النص" : "Search text"}
            </label>
            <div className="relative">
              <Search
                className={cn(
                  "absolute top-1/2 -translate-y-1/2 h-4 w-4 text-ink-soft",
                  isAr ? "right-3" : "left-3"
                )}
              />
              <input
                type="text"
                value={search}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={t.activity.searchPlaceholder}
                className={cn(
                  "form-input !py-2 !text-sm",
                  isAr ? "!pr-10" : "!pl-10"
                )}
              />
            </div>
          </div>

          {/* Reset */}
          <div className="md:col-span-3 flex items-end">
            <button
              onClick={resetFilters}
              disabled={!hasActiveFilters}
              className={cn(
                "w-full py-2 px-3 rounded-xl text-sm font-semibold transition flex items-center justify-center gap-1.5",
                hasActiveFilters
                  ? "bg-cream text-ink-soft hover:bg-cream-dark"
                  : "bg-cream/50 text-ink-soft/40 cursor-not-allowed"
              )}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {t.activity.reset}
            </button>
          </div>
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-brand-50 shadow-sm">
          <LoadingState message={t.activity.loadingLog} />
        </div>
      ) : error ? (
        <div className="bg-white rounded-2xl border border-brand-50 shadow-sm">
          <ErrorState message={error} onRetry={refetch} />
        </div>
      ) : items.length === 0 ? (
        <div className="bg-white rounded-2xl border border-brand-50 shadow-sm">
          <EmptyState
            icon={History}
            title={t.activity.emptyTitle}
            message={
              hasActiveFilters
                ? t.activity.emptyFiltered
                : t.activity.emptyDefault
            }
          />
        </div>
      ) : (
        <>
          {/* Timeline */}
          <div className="bg-white rounded-2xl border border-brand-50 shadow-sm p-5 md:p-6">
            <div className="relative">
              {/* Connecting line */}
              <div
                className="absolute top-0 bottom-0 w-0.5 bg-gradient-to-b from-brand-200 via-brand-100 to-transparent"
                style={{ right: "23px" }}
              />

              <div className="space-y-4">
                {items.map((entry) => (
                  <ActivityRow
                    key={entry.id}
                    entry={entry}
                    locale={locale}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="bg-white rounded-2xl border border-brand-50 shadow-sm p-4">
              <div className="flex items-center justify-between flex-wrap gap-3">
                <p className="text-xs text-ink-soft">
                  {t.activity.page} {page.toLocaleString(localeStr)}{" "}
                  {t.activity.of}{" "}
                  {totalPages.toLocaleString(localeStr)} •{" "}
                  {total.toLocaleString(localeStr)} {t.activity.activities}
                </p>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setPage(1)}
                    disabled={page === 1}
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-ink-soft hover:bg-brand-50 disabled:opacity-30 disabled:hover:bg-transparent transition text-xs"
                    title={t.activity.first}
                  >
                    <span className="text-base">«</span>
                  </button>
                  <button
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={page === 1}
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-ink-soft hover:bg-brand-50 disabled:opacity-30 disabled:hover:bg-transparent transition"
                    title={t.activity.prev}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                  <PageNumbers
                    page={page}
                    totalPages={totalPages}
                    onSelect={setPage}
                    localeStr={localeStr}
                  />
                  <button
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    disabled={page === totalPages}
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-ink-soft hover:bg-brand-50 disabled:opacity-30 disabled:hover:bg-transparent transition"
                    title={t.activity.next}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => setPage(totalPages)}
                    disabled={page === totalPages}
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-ink-soft hover:bg-brand-50 disabled:opacity-30 disabled:hover:bg-transparent transition text-xs"
                    title={t.activity.last}
                  >
                    <span className="text-base">»</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ============================================================
// Activity Row (Timeline entry)
// ============================================================

function ActivityRow({
  entry,
  locale,
}: {
  entry: ActivityEntry;
  locale: AdminLocale;
}) {
  const meta = ACTION_META[entry.action] || ACTION_META.UPDATE;
  const Icon = meta.icon;
  const date = new Date(entry.createdAt);
  const entityLabel =
    ENTITY_LABELS[locale][entry.entity] || entry.entity;
  const actionLabel =
    ACTION_LABELS[locale][entry.action] || entry.action;
  const summary = translateActivitySummary(
    entry.summary,
    entry.action,
    entry.entity,
    locale
  );
  const adminName = entry.admin
    ? locale === "ar"
      ? entry.admin.nameAr
      : entry.admin.nameEn
    : null;
  const systemLabel = locale === "ar" ? "النظام" : "System";

  return (
    <div className="relative flex gap-4 group">
      {/* Icon node */}
      <div className="relative flex-shrink-0" style={{ width: "48px" }}>
        <div
          className={cn(
            "w-12 h-12 rounded-2xl flex items-center justify-center ring-2 shadow-sm z-10 relative bg-white",
            meta.ring
          )}
        >
          <div
            className={cn(
              "w-9 h-9 rounded-xl flex items-center justify-center",
              meta.bg
            )}
          >
            {/* The directional door glyphs render slightly larger —
                their meaning depends on legible geometry. */}
            <Icon
              className={cn(
                entry.action === "LOGIN" || entry.action === "LOGOUT"
                  ? "h-[18px] w-[18px]"
                  : "h-4 w-4",
                meta.color,
                meta.iconClass
              )}
            />
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 min-w-0 pb-2">
        <div className="bg-cream/40 rounded-2xl border border-brand-50 p-4 group-hover:border-brand-100 group-hover:shadow-sm transition">
          {/* Top row: summary + action badge */}
          <div className="flex items-start justify-between gap-3 mb-2">
            <p className="text-sm font-semibold text-ink leading-relaxed flex-1">
              {summary}
            </p>
            <span
              className={cn(
                "px-2 py-0.5 rounded-md text-[10px] font-bold whitespace-nowrap flex-shrink-0",
                meta.bg,
                meta.color
              )}
            >
              {actionLabel}
            </span>
          </div>

          {/* Meta row */}
          <div className="flex items-center flex-wrap gap-x-4 gap-y-1.5 text-[11px] text-ink-soft">
            {/* Admin */}
            <div className="flex items-center gap-1.5">
              {entry.admin ? (
                <AdminAvatar admin={entry.admin} size={20} locale={locale} />
              ) : (
                <div className="w-5 h-5 rounded-full bg-cream-dark flex items-center justify-center">
                  <User className="h-3 w-3 text-ink-soft" />
                </div>
              )}
              <span className="font-medium">
                {adminName || systemLabel}
              </span>
            </div>

            {/* Entity */}
            <div className="flex items-center gap-1.5">
              <span className="w-1 h-1 rounded-full bg-ink-soft/30" />
              <span className="px-1.5 py-0.5 rounded bg-brand-50 text-brand-700 font-semibold">
                {entityLabel}
              </span>
              {entry.entityName && (
                <span className="text-ink-soft truncate max-w-[200px]">
                  {translateEntityName(entry.entityName, locale)}
                </span>
              )}
            </div>

            {/* Timestamp */}
            <div className="flex items-center gap-1.5">
              <Calendar className="h-3 w-3" />
              <span title={date.toLocaleString(locale === "ar" ? "ar-EG" : "en-US")}>
                {formatDateTime(date, locale)}
              </span>
            </div>

            {/* IP */}
            {entry.ipAddress && (
              <div className="flex items-center gap-1.5">
                <Globe className="h-3 w-3" />
                <span dir="ltr" className="font-mono text-[10px]">
                  {entry.ipAddress}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function AdminAvatar({
  admin,
  size = 20,
  locale,
}: {
  admin: {
    nameAr: string;
    nameEn: string;
    photo: string | null;
    gender: string;
  };
  size?: number;
  locale: AdminLocale;
}) {
  const name = locale === "ar" ? admin.nameAr : admin.nameEn;
  if (admin.photo) {
    return (
      <img
        src={admin.photo}
        alt={name}
        className="rounded-full object-cover flex-shrink-0"
        style={{ width: size, height: size }}
      />
    );
  }
  const isMale = admin.gender === "MALE";
  return (
    <div
      className="rounded-full flex items-center justify-center flex-shrink-0 font-bold text-white"
      style={{
        width: size,
        height: size,
        background: isMale
          ? "linear-gradient(135deg, #2D8B6E, #1E6B5C)"
          : "linear-gradient(135deg, #E89947, #D97F3A)",
        fontSize: size * 0.45,
      }}
    >
      {name?.charAt(0) || (locale === "ar" ? "؟" : "?")}
    </div>
  );
}

// ============================================================
// Page Numbers
// ============================================================

function PageNumbers({
  page,
  totalPages,
  onSelect,
  localeStr,
}: {
  page: number;
  totalPages: number;
  onSelect: (p: number) => void;
  localeStr: string;
}) {
  const pages: number[] = [];
  // Show up to 5 page numbers around the current
  const start = Math.max(1, page - 2);
  const end = Math.min(totalPages, start + 4);
  for (let i = start; i <= end; i++) pages.push(i);

  return (
    <div className="flex items-center gap-1 mx-1">
      {pages.map((p) => (
        <button
          key={p}
          onClick={() => onSelect(p)}
          className={cn(
            "min-w-8 h-8 px-2 rounded-lg text-sm font-semibold transition",
            p === page
              ? "bg-gradient-to-l from-brand-500 to-brand-600 text-white shadow-md"
              : "text-ink-soft hover:bg-brand-50"
          )}
        >
          {p.toLocaleString(localeStr)}
        </button>
      ))}
    </div>
  );
}

// ============================================================
// Helpers
// ============================================================

function formatDateTime(date: Date, locale: AdminLocale): string {
  const now = new Date();
  const diff = Math.floor((now.getTime() - date.getTime()) / 1000);
  if (locale === "ar") {
    if (diff < 60) return "الآن";
    if (diff < 3600) return `قبل ${Math.floor(diff / 60)} دقيقة`;
    if (diff < 86400) return `قبل ${Math.floor(diff / 3600)} ساعة`;
    if (diff < 604800) return `قبل ${Math.floor(diff / 86400)} يوم`;
    return date.toLocaleDateString("ar-EG", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  }
  if (diff < 60) return "now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 604800) return `${Math.floor(diff / 86400)}d ago`;
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}
