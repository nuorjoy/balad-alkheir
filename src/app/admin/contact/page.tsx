"use client";

import { useState, useMemo, useRef, useEffect, useReducer, useCallback } from "react";
import { apiCall, fetchWithTimeout, READ_TIMEOUT_MS } from "@/lib/admin/use-fetch";
import { adminPath } from "@/lib/admin/admin-path";
import { Modal } from "@/components/admin/modal";
import { LoadingState, ErrorState, EmptyState } from "@/components/admin/states";
import { useAdminLanguage } from "@/lib/admin/admin-language-provider";
import { usePinGuard } from "@/components/admin/pin-dialog";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { StatCard } from "@/components/shared/stat-card";
import { premiumToast } from "@/lib/admin/toast";
import { toast } from "sonner";
import {
  Mail,
  MailOpen,
  Phone,
  User,
  MessageSquare,
  Search,
  Trash2,
  RefreshCw,
  Inbox,
  ChevronDown,
  Loader2,
  ExternalLink,
  Calendar,
  Reply,
  CheckCircle2,
  X,
  Archive,
  ArchiveRestore,
  Download,
  Filter,
} from "lucide-react";
import { cn } from "@/lib/utils";

// ============================================================
// Contact Messages Admin — premium table UI with filters,
// search, mark-as-read/unread, archive/unarchive, delete
// (PIN-guarded), date filtering, CSV export, pagination.
// ============================================================

interface ContactMessage {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  social: string | null;
  subject: string | null;
  message: string;
  isRead: boolean;
  isReplied: boolean;
  isArchived: boolean;
  createdAt: string;
}

interface ContactListResponse {
  items: ContactMessage[];
  total: number;
  unreadCount: number;
  archivedCount?: number;
  // Global (tab-independent) count of read, non-archived messages.
  readCount?: number;
  page: number;
  totalPages: number;
}

type FilterTab = "all" | "unread" | "read" | "archived";

// ---------- List reducer (avoids set-state-in-effect) ----------
type ListState = {
  items: ContactMessage[];
  total: number;
  unreadCount: number;
  archivedCount: number;
  readCount: number;
  page: number;
  totalPages: number;
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
};

type ListAction =
  | { type: "start" }
  | { type: "startMore" }
  | {
      type: "success";
      items: ContactMessage[];
      total: number;
      unreadCount: number;
      archivedCount: number;
      readCount: number;
      page: number;
      totalPages: number;
      mode: "replace" | "append";
    }
  | { type: "error"; error: string };

function listReducer(state: ListState, action: ListAction): ListState {
  switch (action.type) {
    case "start":
      return {
        ...state,
        items: [],
        total: 0,
        page: 1,
        totalPages: 0,
        loading: true,
        loadingMore: false,
        error: null,
      };
    case "startMore":
      return { ...state, loadingMore: true };
    case "success":
      return {
        ...state,
        items:
          action.mode === "append"
            ? [...state.items, ...action.items]
            : action.items,
        total: action.total,
        unreadCount: action.unreadCount,
        archivedCount: action.archivedCount,
        readCount: action.readCount,
        page: action.page,
        totalPages: action.totalPages,
        loading: false,
        loadingMore: false,
        error: null,
      };
    case "error":
      return { ...state, loading: false, loadingMore: false, error: action.error };
  }
}

const PAGE_SIZE = 25;

export default function ContactMessagesPage() {
  const { t, locale, dir } = useAdminLanguage();
  const { requirePin } = usePinGuard();

  const [tab, setTab] = useState<FilterTab>("all");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [refreshTick, setRefreshTick] = useState(0);
  const [viewing, setViewing] = useState<ContactMessage | null>(null);
  const [actionId, setActionId] = useState<string | null>(null);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [showDateFilter, setShowDateFilter] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ContactMessage | null>(null);
  const [deleting, setDeleting] = useState(false);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // RACE FIX (same pattern as media): invalidate in-flight loadMore
  // appends when the filters/tab change mid-request.
  const fetchGen = useRef(0);
  const [state, dispatch] = useReducer(listReducer, {
    items: [],
    total: 0,
    unreadCount: 0,
  readCount: 0,
    archivedCount: 0,
    page: 1,
    totalPages: 0,
    loading: true,
    loadingMore: false,
    error: null,
  });

  const isRtl = dir === "rtl";

  // Debounced search — re-trigger page-1 fetch whenever it changes.
  const onSearchChange = (val: string) => {
    setSearch(val);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      setDebouncedSearch(val);
    }, 350);
  };

  // ---------- Build query string from current filters ----------
  const buildParams = useCallback(
    (page: number) => {
      const params = new URLSearchParams();
      params.set("page", String(page));
      params.set("limit", String(PAGE_SIZE));
      if (tab === "unread") {
        params.set("isRead", "false");
        params.set("isArchived", "false");
      }
      if (tab === "read") {
        params.set("isRead", "true");
        params.set("isArchived", "false");
      }
      if (tab === "archived") params.set("isArchived", "true");
      if (tab === "all") params.set("isArchived", "false");
      if (debouncedSearch) params.set("search", debouncedSearch);
      if (fromDate) params.set("fromDate", fromDate);
      if (toDate) params.set("toDate", toDate);
      return params;
    },
    [tab, debouncedSearch, fromDate, toDate]
  );

  // ---------- Fetch page 1 when filters / search / refresh change ----------
  useEffect(() => {
    let active = true;
    fetchGen.current += 1;
    dispatch({ type: "start" });
    const params = buildParams(1);

    fetch(`/api/admin/contact?${params.toString()}`, {
      cache: "no-store",
      headers: { Accept: "application/json" },
    })
      .then(async (res) => {
        if (!active) return null;
        if (res.status === 401) {
          window.location.href = adminPath("/login");
          return null;
        }
        return res.json() as Promise<ContactListResponse>;
      })
      .then((json) => {
        if (!active || !json) return;
        dispatch({
          type: "success",
          items: json.items || [],
          total: json.total || 0,
          unreadCount: json.unreadCount || 0,
          archivedCount: json.archivedCount || 0,
          readCount: json.readCount ?? 0,
          page: json.page || 1,
          totalPages: json.totalPages || 0,
          mode: "replace",
        });
      })
      .catch(() => {
        if (active) {
          dispatch({ type: "error", error: t.common.errorOccurred });
        }
      });
    return () => {
      active = false;
    };
  }, [tab, debouncedSearch, refreshTick, fromDate, toDate, buildParams, t.common.errorOccurred]);

  const refetch = useCallback(() => {
    setRefreshTick((tk) => tk + 1);
  }, []);

  const hasMore = state.items.length < state.total;

  // ---------- Load more ----------
  const loadMore = async () => {
    if (state.loadingMore || !hasMore) return;
    const gen = fetchGen.current;
    dispatch({ type: "startMore" });
    const nextPage = state.page + 1;
    const params = buildParams(nextPage);

    try {
      const res = await fetchWithTimeout(`/api/admin/contact?${params.toString()}`, {
        cache: "no-store",
        headers: { Accept: "application/json" },
      }, READ_TIMEOUT_MS);
      if (res.status === 401) {
        window.location.href = adminPath("/login");
        return;
      }
      const json = (await res.json()) as ContactListResponse;
      // Stale append guard: filters changed while in flight → drop.
      if (gen !== fetchGen.current) return;
      dispatch({
        type: "success",
        items: json.items || [],
        total: json.total || 0,
        unreadCount: json.unreadCount || state.unreadCount,
        archivedCount: json.archivedCount ?? state.archivedCount,
        readCount: json.readCount ?? state.readCount,
        page: json.page || nextPage,
        totalPages: json.totalPages || 0,
        mode: "append",
      });
    } catch {
      if (gen === fetchGen.current) {
        dispatch({ type: "error", error: t.common.errorOccurred });
      }
    }
  };

  // ---------- Toggle read/unread ----------
  const handleToggleRead = (msg: ContactMessage, markRead: boolean) => {
    if (msg.isRead === markRead) return;
    setActionId(msg.id);
    apiCall(`/api/admin/contact/${msg.id}`, "PUT", {
      action: markRead ? "read" : "unread",
    })
      .then((res) => {
        setActionId(null);
        if (res.success) {
          // Easier: just refetch the current view
          refetch();
          toast.success(t.common.saveSuccess);
        } else {
          toast.error(res.error || t.common.errorOccurred);
        }
      });
  };

  // ---------- Toggle archived/unarchived ----------
  const handleToggleArchive = (msg: ContactMessage, archive: boolean) => {
    setActionId(msg.id);
    apiCall(`/api/admin/contact/${msg.id}`, "PUT", {
      action: archive ? "archive" : "unarchive",
    })
      .then((res) => {
        setActionId(null);
        if (res.success) {
          refetch();
          toast.success(
            archive
              ? locale === "ar"
                ? "تمت الأرشفة"
                : "Archived"
              : locale === "ar"
                ? "تم إلغاء الأرشفة"
                : "Unarchived"
          );
        } else {
          toast.error(res.error || t.common.errorOccurred);
        }
      });
  };

  // ---------- Export to CSV ----------
  const handleExport = async () => {
    setExporting(true);
    try {
      const params = buildParams(1);
      // Use a large limit for export (server caps at 10000)
      params.set("limit", "5000");
      params.delete("page");
      const res = await fetch(`/api/admin/contact/export?${params.toString()}`, {
        cache: "no-store",
      });
      if (res.status === 401) {
        window.location.href = adminPath("/login");
        return;
      }
      if (!res.ok) {
        toast.error(t.common.errorOccurred);
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const disposition = res.headers.get("Content-Disposition") || "";
      const match = disposition.match(/filename="?([^"]+)"?/);
      a.download = match ? match[1] : "contact-messages.csv";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success(
        locale === "ar" ? "تم تنزيل الملف" : "File downloaded"
      );
    } catch {
      toast.error(t.common.errorOccurred);
    } finally {
      setExporting(false);
    }
  };

  // ---------- Delete (PIN-guarded) ----------
  const handleDelete = (msg: ContactMessage) => {
    setDeleteTarget(msg);
  };

  // Run the destructive flow (PIN + DELETE API) for the message
  // currently staged in `deleteTarget`. Called by ConfirmDialog.onConfirm.
  const runDelete = async () => {
    const msg = deleteTarget;
    if (!msg) return;
    requirePin(async () => {
      setDeleting(true);
      setActionId(msg.id);
      const res = await apiCall(`/api/admin/contact/${msg.id}`, "DELETE");
      setActionId(null);
      setDeleting(false);
      if (res.success) {
        premiumToast.deleted(t.common.deleteSuccess);
        setDeleteTarget(null);
        refetch();
      } else {
        premiumToast.error(res.error || t.common.errorOccurred);
      }
    });
  };

  // ---------- View message (mark as read on first view) ----------
  const handleView = async (msg: ContactMessage) => {
    setViewing(msg);
    if (!msg.isRead) {
      // Server-side auto-marks as read on GET /api/admin/contact/[id]
      try {
        await fetch(`/api/admin/contact/${msg.id}`, { cache: "no-store" });
        // Optimistically update local state
        const updated = { ...msg, isRead: true };
        setViewing(updated);
        refetch();
      } catch {
        /* silent — the modal still shows the message body */
      }
    }
  };

  // ---------- Reply via WhatsApp ----------
  const replyWhatsApp = (msg: ContactMessage) => {
    const phone = msg.phone.replace(/[^\d+]/g, "");
    const text =
      locale === "ar"
        ? `مرحباً ${msg.name}، شكراً لتواصلك مع منظمة بلد الخير.`
        : `Hello ${msg.name}, thank you for contacting Balad Alkheir.`;
    const url = `https://wa.me/${phone.replace(/^\+/, "")}?text=${encodeURIComponent(text)}`;
    window.open(url, "_blank", "noopener,noreferrer");
    // Mark as replied
    apiCall(`/api/admin/contact/${msg.id}`, "PUT", { action: "replied" }).then(() => refetch());
  };

  // ---------- Reply via email ----------
  const replyEmail = (msg: ContactMessage) => {
    if (!msg.email) {
      toast.error(locale === "ar" ? "لا يوجد بريد إلكتروني" : "No email available");
      return;
    }
    const subject = `Re: ${msg.subject || (locale === "ar" ? "رسالتك إلى بلد الخير" : "Your message to Balad Alkheir")}`;
    const body =
      locale === "ar"
        ? `مرحباً ${msg.name}،\n\nشكراً لتواصلك معنا.`
        : `Hello ${msg.name},\n\nThank you for contacting us.`;
    // Use `assign` instead of setting `window.location.href` directly —
    // the latter trips the `react-hooks/immutability` rule.
    // ENCODE FIX: the visitor-supplied email address segment was
    // interpolated raw (subject/body were encoded). Encode it too.
    window.location.assign(
      `mailto:${encodeURIComponent(msg.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
    );
    apiCall(`/api/admin/contact/${msg.id}`, "PUT", { action: "replied" }).then(() => refetch());
  };

  const tabs = useMemo(
    () =>
      [
        {
          key: "all" as const,
          label: locale === "ar" ? "الكل" : "All",
          count: state.total,
        },
        {
          key: "unread" as const,
          label: locale === "ar" ? "غير مقروء" : "Unread",
          count: state.unreadCount,
        },
        {
          key: "read" as const,
          label: locale === "ar" ? "مقروء" : "Read",
          // READ-COUNT FIX: use the server's global readCount — the
          // old total - unread went negative/wrong on filtered tabs.
          count: state.readCount ?? Math.max(0, state.total - state.unreadCount),
        },
        {
          key: "archived" as const,
          label: locale === "ar" ? "مؤرشف" : "Archived",
          count: state.archivedCount,
        },
      ],
    [locale, state.total, state.unreadCount, state.archivedCount]
  );

  const { loading, error, items, total, unreadCount } = state;

  // Localized strings — keep the page bilingual without touching the
  // shared admin dictionary (this page is self-contained).
  const L = useMemo(
    () => ({
      title: locale === "ar" ? "رسائل التواصل" : "Contact Messages",
      subtitle:
        locale === "ar"
          ? "إدارة رسائل المستخدمين الواردة من نموذج التواصل"
          : "Manage incoming messages from the contact form",
      searchPlaceholder:
        locale === "ar"
          ? "ابحث بالاسم، الهاتف، البريد، الموضوع..."
          : "Search name, phone, email, subject...",
      empty: locale === "ar" ? "لا توجد رسائل" : "No messages",
      emptyHint:
        locale === "ar"
          ? "ستظهر الرسائل الواردة من نموذج التواصل هنا"
          : "Incoming contact form messages will appear here",
      noResults:
        locale === "ar" ? "لا توجد نتائج مطابقة" : "No matching results",
      noSubject: locale === "ar" ? "بدون موضوع" : "No subject",
      noEmail: locale === "ar" ? "غير متوفر" : "Not provided",
      reply: locale === "ar" ? "رد" : "Reply",
      markRead: locale === "ar" ? "تعليم كمقروء" : "Mark as read",
      markUnread: locale === "ar" ? "تعليم كغير مقروء" : "Mark as unread",
      replied: locale === "ar" ? "تم الرد" : "Replied",
      archived: locale === "ar" ? "مؤرشف" : "Archived",
      archive: locale === "ar" ? "أرشفة" : "Archive",
      unarchive: locale === "ar" ? "إلغاء الأرشفة" : "Unarchive",
      export: locale === "ar" ? "تصدير CSV" : "Export CSV",
      dateFilter: locale === "ar" ? "تصفية بالتاريخ" : "Date filter",
      from: locale === "ar" ? "من" : "From",
      to: locale === "ar" ? "إلى" : "To",
      clear: locale === "ar" ? "مسح" : "Clear",
      messageBody: locale === "ar" ? "نص الرسالة" : "Message body",
      contactInfo: locale === "ar" ? "معلومات المرسل" : "Sender info",
      receivedAt: locale === "ar" ? "تاريخ الاستلام" : "Received",
    }),
    [locale]
  );

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink flex items-center gap-2">
            <span
              className="w-9 h-9 rounded-xl flex items-center justify-center"
              style={{
                background: "linear-gradient(135deg, #1E6B5C, #2D8B6E)",
                color: "white",
              }}
            >
              <Mail className="h-5 w-5" />
            </span>
            {L.title}
          </h1>
          <p className="text-sm text-ink-soft mt-1.5">{L.subtitle}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleExport}
            disabled={exporting || items.length === 0}
            className="h-10 px-3 flex items-center justify-center rounded-xl bg-white border border-brand-100 hover:bg-brand-50 transition text-xs font-bold text-brand-700 disabled:opacity-50 disabled:cursor-not-allowed gap-1.5"
            title={L.export}
          >
            {exporting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            <span className="hidden sm:inline">{L.export}</span>
          </button>
          <button
            onClick={refetch}
            className="w-10 h-10 flex items-center justify-center rounded-xl bg-white border border-brand-100 hover:bg-brand-50 transition"
          aria-label={t.common.refresh}
          title={t.common.refresh}
        >
          <RefreshCw className="h-4 w-4 text-brand-600" />
        </button>
        </div>
      </div>

      {/* Stats — unified Premium StatCards (was a local StatChip) */}
      <div className="stat-stagger grid grid-cols-2 sm:grid-cols-4 gap-3">
        <StatCard
          icon={<Inbox className="h-4 w-4" />}
          label={locale === "ar" ? "إجمالي" : "Total"}
          value={total}
          color="brand"
        />
        <StatCard
          icon={<Mail className="h-4 w-4" />}
          label={locale === "ar" ? "غير مقروء" : "Unread"}
          value={unreadCount}
          color="coral"
        />
        <StatCard
          icon={<MailOpen className="h-4 w-4" />}
          label={locale === "ar" ? "مقروء" : "Read"}
          value={total - unreadCount}
          color="green"
        />
        <StatCard
          icon={<Archive className="h-4 w-4" />}
          label={locale === "ar" ? "مؤرشف" : "Archived"}
          value={state.archivedCount}
          color="gold"
        />
      </div>

      {/* Filter bar */}
      <div className="bg-white rounded-2xl border border-brand-50 shadow-sm p-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          {/* Tabs */}
          <div className="md:col-span-5">
            <div className="flex bg-cream rounded-lg p-1 gap-1 flex-wrap">
              {tabs.map((tb) => (
                <button
                  key={tb.key}
                  onClick={() => setTab(tb.key)}
                  className={cn(
                    "flex-1 min-w-[60px] py-2 px-2 rounded-md text-[11px] font-semibold transition flex items-center justify-center gap-1",
                    tab === tb.key
                      ? "bg-white text-brand-700 shadow-sm"
                      : "text-ink-soft hover:text-ink"
                  )}
                >
                  {tb.label}
                  <span
                    className={cn(
                      "px-1.5 py-0.5 rounded text-[9px] font-bold",
                      tab === tb.key
                        ? "bg-brand-100 text-brand-700"
                        : "bg-cream-dark text-ink-soft"
                    )}
                  >
                    {tb.count}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Search */}
          <div className="md:col-span-5">
            <label className="block text-xs font-semibold text-ink-soft mb-1.5">
              {t.common.search}
            </label>
            <div className="relative">
              <Search
                className={cn(
                  "absolute top-1/2 -translate-y-1/2 h-4 w-4 text-ink-soft",
                  isRtl ? "right-3" : "left-3"
                )}
              />
              <input
                type="text"
                value={search}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={L.searchPlaceholder}
                className={cn(
                  "form-input !py-2.5 !text-sm",
                  isRtl ? "!pr-10" : "!pl-10"
                )}
                dir="auto"
              />
              {search && (
                <button
                  onClick={() => {
                    setSearch("");
                    setDebouncedSearch("");
                  }}
                  className={cn(
                    "absolute top-1/2 -translate-y-1/2 w-7 h-7 flex items-center justify-center rounded-full hover:bg-ink-soft/10 text-ink-soft",
                    isRtl ? "left-2" : "right-2"
                  )}
                  aria-label={L.clear}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Date filter toggle */}
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-ink-soft mb-1.5">
              {L.dateFilter}
            </label>
            <button
              onClick={() => setShowDateFilter((v) => !v)}
              className={cn(
                "w-full h-[42px] px-3 rounded-xl border flex items-center justify-center gap-1.5 text-xs font-bold transition",
                showDateFilter || fromDate || toDate
                  ? "bg-brand-50 border-brand-200 text-brand-700"
                  : "bg-white border-brand-100 text-ink-soft hover:bg-cream"
              )}
            >
              <Filter className="h-3.5 w-3.5" />
              {(fromDate || toDate)
                ? locale === "ar"
                  ? "مُفعّل"
                  : "Active"
                : L.dateFilter}
            </button>
          </div>
        </div>

        {/* Date filter row — collapsed by default */}
        {showDateFilter && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-3 pt-3 border-t border-brand-50">
            <div>
              <label className="block text-[11px] font-semibold text-ink-soft mb-1">
                {L.from}
              </label>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="form-input !py-2 !text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-ink-soft mb-1">
                {L.to}
              </label>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="form-input !py-2 !text-sm"
              />
            </div>
            <div className="flex items-end">
              <button
                onClick={() => {
                  setFromDate("");
                  setToDate("");
                }}
                className="btn-secondary !py-2 !px-3 !text-xs w-full"
                disabled={!fromDate && !toDate}
              >
                <X className="h-3 w-3" />
                {L.clear}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Messages list */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-brand-50 shadow-sm">
          <LoadingState
            message={locale === "ar" ? "جاري تحميل الرسائل..." : "Loading messages..."}
          />
        </div>
      ) : error ? (
        <div className="bg-white rounded-2xl border border-brand-50 shadow-sm">
          <ErrorState message={error} onRetry={refetch} />
        </div>
      ) : items.length === 0 ? (
        <div className="bg-white rounded-2xl border border-brand-50 shadow-sm">
          <EmptyState
            icon={Inbox}
            title={debouncedSearch || tab !== "all" ? L.noResults : L.empty}
            message={L.emptyHint}
          />
        </div>
      ) : (
        <>
          <div className="space-y-2">
            {items.map((msg) => (
              <MessageRow
                key={msg.id}
                msg={msg}
                busy={actionId === msg.id}
                onView={() => handleView(msg)}
                onToggleRead={(markRead) => handleToggleRead(msg, markRead)}
                onToggleArchive={(archive) => handleToggleArchive(msg, archive)}
                onDelete={() => handleDelete(msg)}
                onReplyWhatsApp={() => replyWhatsApp(msg)}
                onReplyEmail={() => replyEmail(msg)}
                locale={locale}
                noSubjectLabel={L.noSubject}
                noEmailLabel={L.noEmail}
                markReadLabel={L.markRead}
                markUnreadLabel={L.markUnread}
                archiveLabel={L.archive}
                unarchiveLabel={L.unarchive}
                archivedLabel={L.archived}
                deleteLabel={t.common.delete}
                repliedLabel={L.replied}
              />
            ))}
          </div>

          {/* Counter + Load more */}
          <div className="flex flex-col items-center gap-3 pt-2">
            <p className="text-xs text-ink-soft">
              {locale === "ar"
                ? `عرض ${items.length.toLocaleString("ar-EG")} من ${total.toLocaleString("ar-EG")} رسالة`
                : `Showing ${items.length.toLocaleString("en-US")} of ${total.toLocaleString("en-US")} messages`}
            </p>
            {hasMore && (
              <button
                onClick={loadMore}
                disabled={state.loadingMore}
                className="btn-secondary !py-2.5 !px-6 !text-sm disabled:opacity-60"
              >
                {state.loadingMore ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {t.common.loading}
                  </>
                ) : (
                  <>
                    <ChevronDown className="h-4 w-4" />
                    {locale === "ar" ? "تحميل المزيد" : "Load more"}
                  </>
                )}
              </button>
            )}
          </div>
        </>
      )}

      {/* View modal */}
      {viewing && (
        <MessageModal
          msg={viewing}
          onClose={() => setViewing(null)}
          onReplyWhatsApp={() => replyWhatsApp(viewing)}
          onReplyEmail={() => replyEmail(viewing)}
          onToggleArchive={(archive) => handleToggleArchive(viewing, archive)}
          locale={locale}
          L={L}
        />
      )}

      {/* Premium delete confirmation — replaces native confirm() */}
      <ConfirmDialog
        open={deleteTarget !== null}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        onConfirm={runDelete}
        variant="danger"
        icon="trash"
        loading={deleting}
        title={locale === "ar" ? "حذف الرسالة" : "Delete Message"}
        description={
          deleteTarget ? (
            <span>
              {locale === "ar" ? (
                <>
                  هل أنت متأكد من حذف رسالة من{" "}
                  <strong className="text-ink">
                    &quot;{deleteTarget.name}&quot;
                  </strong>
                  ؟ لا يمكن التراجع عن هذا الإجراء.
                </>
              ) : (
                <>
                  Are you sure you want to delete the message from{" "}
                  <strong className="text-ink">
                    &quot;{deleteTarget.name}&quot;
                  </strong>
                  ? This action cannot be undone.
                </>
              )}
            </span>
          ) : null
        }
        confirmLabel={locale === "ar" ? "نعم، حذف" : "Yes, delete"}
        cancelLabel={t.common.cancel}
      />
    </div>
  );
}

// ============================================================
// Message Row
// ============================================================
function MessageRow({
  msg,
  busy,
  onView,
  onToggleRead,
  onToggleArchive,
  onDelete,
  onReplyWhatsApp,
  onReplyEmail,
  locale,
  noSubjectLabel,
  noEmailLabel,
  markReadLabel,
  markUnreadLabel,
  archiveLabel,
  unarchiveLabel,
  archivedLabel,
  deleteLabel,
  repliedLabel,
}: {
  msg: ContactMessage;
  busy: boolean;
  onView: () => void;
  onToggleRead: (markRead: boolean) => void;
  onToggleArchive: (archive: boolean) => void;
  onDelete: () => void;
  onReplyWhatsApp: () => void;
  onReplyEmail: () => void;
  locale: "ar" | "en";
  noSubjectLabel: string;
  noEmailLabel: string;
  markReadLabel: string;
  markUnreadLabel: string;
  archiveLabel: string;
  unarchiveLabel: string;
  archivedLabel: string;
  deleteLabel: string;
  repliedLabel: string;
}) {
  const date = new Date(msg.createdAt);
  const preview = msg.message.slice(0, 100);
  return (
    <div
      className={cn(
        "bg-white rounded-2xl border p-4 transition shadow-sm hover:shadow-md group",
        msg.isArchived
          ? "border-gold-200 bg-gold-50/30"
          : msg.isRead
            ? "border-brand-50"
            : "border-coral-400/30 bg-coral-400/[0.02]"
      )}
    >
      <div className="flex items-start gap-3">
        {/* Status dot */}
        <div
          className={cn(
            "w-2.5 h-2.5 rounded-full mt-1.5 flex-shrink-0",
            msg.isArchived
              ? "bg-gold-500"
              : msg.isRead
                ? "bg-ink-soft/30"
                : "bg-coral-500 animate-pulse"
          )}
        />

        {/* Main content */}
        <button
          onClick={onView}
          className="flex-1 min-w-0 text-start"
        >
          <div className="flex items-center gap-2 mb-1 flex-wrap">
            <h3 className="font-bold text-sm text-ink flex items-center gap-1.5">
              <User className="h-3.5 w-3.5 text-ink-soft" />
              {msg.name}
            </h3>
            {msg.isArchived && (
              <span className="px-1.5 py-0.5 rounded text-[9px] bg-gold-100 text-gold-700 font-bold flex items-center gap-0.5">
                <Archive className="h-2.5 w-2.5" />
                {archivedLabel}
              </span>
            )}
            {msg.isReplied && (
              <span className="px-1.5 py-0.5 rounded text-[9px] bg-green-100 text-green-700 font-bold flex items-center gap-0.5">
                <CheckCircle2 className="h-2.5 w-2.5" />
                {repliedLabel}
              </span>
            )}
            <span className="text-[10px] text-ink-soft flex items-center gap-1">
              <Calendar className="h-2.5 w-2.5" />
              {date.toLocaleDateString(locale === "ar" ? "ar-EG" : "en-US", {
                month: "short",
                day: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-ink-soft mb-1.5">
            <span className="flex items-center gap-1" dir="ltr">
              <Phone className="h-3 w-3" />
              {msg.phone}
            </span>
            {msg.email && (
              <span className="flex items-center gap-1" dir="ltr">
                <Mail className="h-3 w-3" />
                {msg.email}
              </span>
            )}
            {!msg.email && (
              <span className="flex items-center gap-1 text-ink-soft/60">
                <Mail className="h-3 w-3" />
                {noEmailLabel}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="px-2 py-0.5 rounded-md bg-cream-dark text-ink-soft font-semibold text-[10px]">
              {msg.subject || noSubjectLabel}
            </span>
            <p className="text-ink-soft truncate flex-1">{preview}</p>
          </div>
        </button>

        {/* Actions */}
        <div className="flex items-center gap-1 flex-shrink-0">
          <button
            onClick={onReplyWhatsApp}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-brand-600 hover:bg-brand-50 transition"
            title={locale === "ar" ? "رد عبر واتساب" : "Reply via WhatsApp"}
            aria-label={locale === "ar" ? "رد عبر واتساب" : "Reply via WhatsApp"}
          >
            <MessageSquare className="h-4 w-4" />
          </button>
          {msg.email && (
            <button
              onClick={onReplyEmail}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-gold-600 hover:bg-gold-50 transition"
              title={locale === "ar" ? "رد عبر البريد" : "Reply via email"}
              aria-label={locale === "ar" ? "رد عبر البريد" : "Reply via email"}
            >
              <Reply className="h-4 w-4" />
            </button>
          )}
          <button
            onClick={() => onToggleRead(!msg.isRead)}
            disabled={busy}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-ink-soft hover:bg-cream-dark transition disabled:opacity-50"
            title={msg.isRead ? markUnreadLabel : markReadLabel}
            aria-label={msg.isRead ? markUnreadLabel : markReadLabel}
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : msg.isRead ? (
              <MailOpen className="h-4 w-4" />
            ) : (
              <Mail className="h-4 w-4" />
            )}
          </button>
          <button
            onClick={() => onToggleArchive(!msg.isArchived)}
            disabled={busy}
            className={cn(
              "w-8 h-8 rounded-lg flex items-center justify-center transition disabled:opacity-50",
              msg.isArchived
                ? "text-gold-600 hover:bg-gold-50"
                : "text-ink-soft hover:bg-cream-dark"
            )}
            title={msg.isArchived ? unarchiveLabel : archiveLabel}
            aria-label={msg.isArchived ? unarchiveLabel : archiveLabel}
          >
            {msg.isArchived ? (
              <ArchiveRestore className="h-4 w-4" />
            ) : (
              <Archive className="h-4 w-4" />
            )}
          </button>
          <button
            onClick={onDelete}
            disabled={busy}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-coral-500 hover:bg-coral-400/10 transition disabled:opacity-50"
            title={deleteLabel}
            aria-label={deleteLabel}
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// Message Modal — full view
// ============================================================
function MessageModal({
  msg,
  onClose,
  onReplyWhatsApp,
  onReplyEmail,
  onToggleArchive,
  locale,
  L,
}: {
  msg: ContactMessage;
  onClose: () => void;
  onReplyWhatsApp: () => void;
  onReplyEmail: () => void;
  onToggleArchive: (archive: boolean) => void;
  locale: "ar" | "en";
  L: {
    reply: string;
    messageBody: string;
    contactInfo: string;
    receivedAt: string;
    noSubject: string;
    noEmail: string;
    replied: string;
    archived: string;
    archive: string;
    unarchive: string;
  };
}) {
  const date = new Date(msg.createdAt);
  return (
    <Modal
      open={true}
      onClose={onClose}
      title={locale === "ar" ? "رسالة من" : "Message from"}
      size="lg"
    >
      <div className="space-y-4">
        {/* Sender card */}
        <div className="p-4 bg-cream/60 rounded-xl border border-brand-100">
          <div className="text-[10px] font-semibold text-ink-soft uppercase tracking-wide mb-2">
            {L.contactInfo}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            <div>
              <div className="text-[10px] text-ink-soft mb-0.5">
                {locale === "ar" ? "الاسم" : "Name"}
              </div>
              <div className="font-bold text-ink flex items-center gap-1.5">
                <User className="h-3.5 w-3.5 text-brand-500" />
                {msg.name}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-ink-soft mb-0.5">
                {locale === "ar" ? "الهاتف" : "Phone"}
              </div>
              <a
                href={`https://wa.me/${msg.phone.replace(/[^\d]/g, "")}`}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-brand-600 hover:underline flex items-center gap-1.5"
                dir="ltr"
              >
                <Phone className="h-3.5 w-3.5" />
                {msg.phone}
              </a>
            </div>
            <div>
              <div className="text-[10px] text-ink-soft mb-0.5">
                {locale === "ar" ? "البريد" : "Email"}
              </div>
              <div className="font-medium text-ink" dir="ltr">
                {msg.email || L.noEmail}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-ink-soft mb-0.5">
                {locale === "ar" ? "الموضوع" : "Subject"}
              </div>
              <div className="font-medium text-ink">
                {msg.subject || L.noSubject}
              </div>
            </div>
            {msg.social && (
              <div className="col-span-2">
                <div className="text-[10px] text-ink-soft mb-0.5">
                  {locale === "ar" ? "تواصل اجتماعي" : "Social"}
                </div>
                <a
                  href={msg.social}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-brand-600 hover:underline text-xs flex items-center gap-1"
                  dir="ltr"
                >
                  <ExternalLink className="h-3 w-3" />
                  {msg.social}
                </a>
              </div>
            )}
            <div className="col-span-2">
              <div className="text-[10px] text-ink-soft mb-0.5">
                {L.receivedAt}
              </div>
              <div className="text-xs text-ink-soft flex items-center gap-1.5">
                <Calendar className="h-3 w-3" />
                {date.toLocaleString(locale === "ar" ? "ar-EG" : "en-US")}
              </div>
            </div>
          </div>
        </div>

        {/* Message body */}
        <div>
          <div className="text-[10px] font-semibold text-ink-soft uppercase tracking-wide mb-2">
            {L.messageBody}
          </div>
          <div className="p-4 bg-white rounded-xl border border-brand-100 text-sm text-ink leading-relaxed whitespace-pre-wrap">
            {msg.message}
          </div>
        </div>

        {/* Footer: reply actions */}
        <div className="flex items-center justify-end gap-2 pt-3 border-t border-brand-100 flex-wrap">
          <button
            onClick={() => onToggleArchive(!msg.isArchived)}
            className={cn(
              "btn-secondary !py-2.5 !px-4 !text-sm flex items-center gap-1.5",
              msg.isArchived && "!bg-gold-50 !text-gold-700 !border-gold-200"
            )}
          >
            {msg.isArchived ? (
              <ArchiveRestore className="h-4 w-4" />
            ) : (
              <Archive className="h-4 w-4" />
            )}
            {msg.isArchived ? L.unarchive : L.archive}
          </button>
          <button
            onClick={onClose}
            className="btn-secondary !py-2.5 !px-4 !text-sm"
          >
            {locale === "ar" ? "إغلاق" : "Close"}
          </button>
          {msg.email && (
            <button
              onClick={onReplyEmail}
              className="btn-gold !py-2.5 !px-4 !text-sm flex items-center gap-1.5"
            >
              <Mail className="h-4 w-4" />
              {locale === "ar" ? "رد بالبريد" : "Reply by email"}
            </button>
          )}
          <button
            onClick={onReplyWhatsApp}
            className="btn-primary !py-2.5 !px-4 !text-sm flex items-center gap-1.5"
          >
            <MessageSquare className="h-4 w-4" />
            {locale === "ar" ? "رد بواتساب" : "Reply on WhatsApp"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
