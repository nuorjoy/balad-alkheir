"use client";

import { useState, useMemo, useRef } from "react";
import { useFetch, apiCall, fetchWithTimeout, READ_TIMEOUT_MS } from "@/lib/admin/use-fetch";
import { Modal } from "@/components/admin/modal";
import { SkeletonList } from "@/components/admin/skeleton";
import { StatCard } from "@/components/shared/stat-card";
import { ErrorState, EmptyState } from "@/components/admin/states";
import { UploadManager } from "@/components/admin/upload-manager";
import { useUploadStore } from "@/lib/admin/upload-store";
import { toast } from "sonner";
import {
  Mail,
  MailCheck,
  Calendar,
  Loader2,
  RefreshCw,
  Power,
  Trash2,
  Search,
  Download,
  Mailbox,
  UserPlus,
  CheckCircle2,
  XCircle,
  Send,
  Inbox,
  Paperclip,
  ExternalLink,
  Users,
  Link2,
  FileVideo,
  FileImage,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAdminLanguage } from "@/lib/admin/admin-language-provider";
import { usePinGuard } from "@/components/admin/pin-dialog";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { premiumToast } from "@/lib/admin/toast";
import { getAdminName } from "@/lib/admin/i18n";
import type { AdminDictionary, AdminLocale } from "@/lib/admin/i18n";

// ============================================================
// Newsletter Subscribers + Sent Messages
// Two tabs:
//   1. Subscribers — list, search, activate/deactivate, delete, export CSV
//   2. Sent Messages — list of past broadcasts, click to view full body
// + Send Message modal (subject + body + target + optional attachment)
// ============================================================

interface Subscriber {
  id: string;
  email: string;
  isActive: boolean;
  source: string | null;
  createdAt: string;
}

interface NewsletterListResponse {
  items: Subscriber[];
  total: number;
  activeCount: number;
  page: number;
  totalPages: number;
}

interface SendResponse {
  success: boolean;
  sentCount: number;
  messageId?: string;
  message?: string;
}

interface SentMessage {
  id: string;
  subject: string;
  body: string;
  attachmentUrl: string | null;
  attachmentName: string | null;
  attachmentFile: string | null;
  target: string;
  recipientCount: number;
  status: string;
  createdAt: string;
  sentBy: {
    id: string;
    nameAr: string;
    nameEn: string;
    photo: string | null;
    gender: string;
    role: string;
  } | null;
}

interface SentMessagesResponse {
  items: SentMessage[];
  total: number;
  page: number;
  totalPages: number;
}

type TabKey = "subscribers" | "messages";

export default function NewsletterPage() {
  const { t, locale } = useAdminLanguage();
  const { requirePin } = usePinGuard();
  const dateLocale = locale === "ar" ? "ar-EG" : "en-US";

  const [tab, setTab] = useState<TabKey>("subscribers");

  const [tick, setTick] = useState(0);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "active" | "inactive">("all");
  const [actionId, setActionId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Subscriber | null>(null);
  const [deleting, setDeleting] = useState(false);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const queryParams = useMemo(() => {
    const params = new URLSearchParams();
    if (filter === "active") params.set("isActive", "true");
    if (filter === "inactive") params.set("isActive", "false");
    if (debouncedSearch) params.set("search", debouncedSearch);
    params.set("limit", "100");
    params.set("_", String(tick));
    return params.toString();
  }, [filter, debouncedSearch, tick]);

  const { data, loading, error } = useFetch<NewsletterListResponse>(
    `/api/admin/newsletter?${queryParams}`
  );

  const subscribers = data?.items || [];
  const total = data?.total ?? 0;
  const active = data?.activeCount ?? 0;

  const thisMonth = useMemo(() => {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    return subscribers.filter((s) => new Date(s.createdAt) >= monthStart).length;
  }, [subscribers]);

  const onSearchChange = (val: string) => {
    setSearch(val);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      setDebouncedSearch(val);
      setTick((t2) => t2 + 1);
    }, 350);
  };

  const handleToggleActive = (sub: Subscriber) => {
    requirePin(async () => {
      setActionId(sub.id);
      const res = await apiCall(`/api/admin/newsletter/${sub.id}`, "PUT", {
        action: sub.isActive ? "deactivate" : "activate",
      });
      setActionId(null);
      if (res.success) {
        toast.success(
          sub.isActive
            ? locale === "ar"
              ? "تم تعطيل المشترك"
              : "Subscriber deactivated"
            : locale === "ar"
              ? "تم تفعيل المشترك"
              : "Subscriber activated"
        );
        setTick((t2) => t2 + 1);
      } else {
        toast.error(res.error || t.common.errorOccurred);
      }
    });
  };

  const handleDelete = (sub: Subscriber) => {
    setDeleteTarget(sub);
  };

  // Run the destructive flow (PIN + DELETE API) for the subscriber
  // currently staged in `deleteTarget`. Called by ConfirmDialog.onConfirm.
  const runDelete = async () => {
    const sub = deleteTarget;
    if (!sub) return;
    requirePin(async () => {
      setDeleting(true);
      setActionId(sub.id);
      const res = await apiCall(`/api/admin/newsletter/${sub.id}`, "DELETE");
      setActionId(null);
      setDeleting(false);
      if (res.success) {
        premiumToast.deleted(t.common.deleteSuccess);
        setDeleteTarget(null);
        setTick((t2) => t2 + 1);
      } else {
        premiumToast.error(res.error || t.common.errorOccurred);
      }
    });
  };

  const handleExportCSV = async () => {
    setExporting(true);
    try {
      // EXPORT FIX: previously fetched a single limit=100 page while
      // claiming to export ALL subscribers — lists beyond 100 were
      // silently truncated. Now pages through the API until exhausted
      // (server caps each page at 100) and verifies res.ok first.
      const allSubs: Subscriber[] = [];
      let page = 1;
      let total = Infinity;
      while (allSubs.length < total && page <= 1000) {
        const res = await fetchWithTimeout(
          `/api/admin/newsletter?limit=100&page=${page}`,
          { cache: "no-store", headers: { Accept: "application/json" } },
          READ_TIMEOUT_MS
        );
        if (!res.ok) {
          throw new Error(`export failed (${res.status})`);
        }
        const json = await res.json();
        total = typeof json.total === "number" ? json.total : allSubs.length;
        const items: Subscriber[] = json.items || [];
        allSubs.push(...items);
        if (items.length === 0) break;
        page += 1;
      }
      const headers = ["Email", "Status", "Source", "Subscribed At"];
      const rows = allSubs.map((s) => [
        s.email,
        s.isActive ? "Active" : "Inactive",
        s.source || "",
        new Date(s.createdAt).toISOString(),
      ]);
      const escapeCell = (cell: string) => {
        if (cell.includes(",") || cell.includes('"') || cell.includes("\n")) {
          return `"${cell.replace(/"/g, '""')}"`;
        }
        return cell;
      };
      const csv = [
        headers.join(","),
        ...rows.map((r) => r.map(escapeCell).join(",")),
      ].join("\n");
      const blob = new Blob(["\uFEFF" + csv], {
        type: "text/csv;charset=utf-8;",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `subscribers-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      toast.success(
        locale === "ar"
          ? `تم تصدير ${allSubs.length} مشترك`
          : `Exported ${allSubs.length} subscribers`
      );
    } catch {
      toast.error(
        locale === "ar" ? "فشل تصدير البيانات" : "Export failed"
      );
    } finally {
      setExporting(false);
    }
  };

  const handleSendComplete = (sentCount: number) => {
    setSendOpen(false);
    setTick((t2) => t2 + 1);
    toast.success(
      locale === "ar"
        ? `تم إرسال الرسالة إلى ${sentCount} مشترك`
        : `Message sent to ${sentCount} subscribers`
    );
  };

  const tabs: { val: TabKey; label: string; icon: typeof Mail }[] = [
    { val: "subscribers", label: t.newsletter.title, icon: Mail },
    { val: "messages", label: t.newsletter.sentMessages, icon: Inbox },
  ];

  return (
    <div className="space-y-6">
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
              <Mailbox className="h-5 w-5" />
            </span>
            {t.newsletter.title}
          </h1>
          <p className="text-sm text-ink-soft mt-1.5">
            {t.newsletter.subtitle} — {total}{" "}
            {locale === "ar" ? "مشترك" : "subscribers"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setTick((t2) => t2 + 1)}
            className="w-10 h-10 flex items-center justify-center rounded-xl bg-white border border-brand-100 hover:bg-brand-50 transition"
            aria-label={t.common.refresh}
            title={t.common.refresh}
          >
            <RefreshCw className="h-4 w-4 text-brand-600" />
          </button>
          {tab === "subscribers" && (
            <button
              onClick={handleExportCSV}
              disabled={exporting}
              className="btn-secondary !py-2.5 !px-4 !text-sm disabled:opacity-60"
            >
              {exporting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              {t.newsletter.exportCsv}
            </button>
          )}
          <button
            onClick={() => setSendOpen(true)}
            className="btn-primary !py-2.5 !px-4 !text-sm"
          >
            <Send className="h-4 w-4" />
            {t.newsletter.sendEmail}
          </button>
        </div>
      </div>

      {/* Stats — unified Premium StatCards (was a local StatPill) */}
      <div className="stat-stagger grid grid-cols-1 md:grid-cols-3 gap-3">
        <StatCard
          label={t.newsletter.total}
          value={total}
          icon={<Mail className="h-4 w-4" />}
          color="brand"
          locale={dateLocale}
        />
        <StatCard
          label={t.newsletter.active}
          value={active}
          icon={<MailCheck className="h-4 w-4" />}
          color="green"
          locale={dateLocale}
        />
        <StatCard
          label={t.newsletter.thisMonth}
          value={thisMonth}
          icon={<UserPlus className="h-4 w-4" />}
          color="gold"
          locale={dateLocale}
        />
      </div>

      {/* Tabs */}
      <div className="bg-white rounded-2xl border border-brand-50 shadow-sm p-1.5 flex gap-1">
        {tabs.map((tb) => (
          <button
            key={tb.val}
            onClick={() => setTab(tb.val)}
            className={cn(
              "flex-1 flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-sm font-semibold transition",
              tab === tb.val
                ? "bg-gradient-to-l from-brand-500 to-brand-600 text-white shadow-md"
                : "text-ink-soft hover:bg-brand-50"
            )}
          >
            <tb.icon className="h-4 w-4" />
            {tb.label}
          </button>
        ))}
      </div>

      {/* Tab content */}
      {tab === "subscribers" ? (
        <SubscribersTab
          loading={loading}
          error={error}
          subscribers={subscribers}
          actionId={actionId}
          dateLocale={dateLocale}
          search={search}
          filter={filter}
          t={t}
          locale={locale}
          onSearchChange={onSearchChange}
          onFilterChange={setFilter}
          onToggleActive={handleToggleActive}
          onDelete={handleDelete}
          onRetry={() => setTick((t2) => t2 + 1)}
        />
      ) : (
        <SentMessagesTab t={t} locale={locale} dateLocale={dateLocale} />
      )}

      {/* Send Message Modal */}
      <SendMessageModal
        open={sendOpen}
        onClose={() => setSendOpen(false)}
        activeCount={active}
        totalCount={total}
        onComplete={handleSendComplete}
        locale={locale}
      />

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
        title={locale === "ar" ? "حذف المشترك" : "Delete Subscriber"}
        description={
          deleteTarget ? (
            <span>
              {locale === "ar" ? (
                <>
                  هل أنت متأكد من حذف المشترك{" "}
                  <strong className="text-ink">
                    &quot;{deleteTarget.email}&quot;
                  </strong>
                  ؟ لا يمكن التراجع عن هذا الإجراء.
                </>
              ) : (
                <>
                  Are you sure you want to delete subscriber{" "}
                  <strong className="text-ink">
                    &quot;{deleteTarget.email}&quot;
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
// Subscribers Tab — search + filter + table
// ============================================================

function SubscribersTab({
  loading,
  error,
  subscribers,
  actionId,
  dateLocale,
  search,
  filter,
  t,
  locale,
  onSearchChange,
  onFilterChange,
  onToggleActive,
  onDelete,
  onRetry,
}: {
  loading: boolean;
  error: string | null;
  subscribers: Subscriber[];
  actionId: string | null;
  dateLocale: string;
  search: string;
  filter: "all" | "active" | "inactive";
  t: AdminDictionary;
  locale: AdminLocale;
  onSearchChange: (val: string) => void;
  onFilterChange: (val: "all" | "active" | "inactive") => void;
  onToggleActive: (sub: Subscriber) => void;
  onDelete: (sub: Subscriber) => void;
  onRetry: () => void;
}) {
  return (
    <>
      {/* Filter + Search */}
      <div className="bg-white rounded-2xl border border-brand-50 shadow-sm p-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          {/* Filter tabs */}
          <div className="md:col-span-5">
            <div className="flex bg-cream rounded-lg p-1 gap-1">
              {[
                { val: "all" as const, label: t.common.all },
                { val: "active" as const, label: t.common.active },
                { val: "inactive" as const, label: t.common.inactive },
              ].map((opt) => (
                <button
                  key={opt.val}
                  onClick={() => onFilterChange(opt.val)}
                  className={cn(
                    "flex-1 py-1.5 px-2 rounded-md text-xs font-semibold transition",
                    filter === opt.val
                      ? "bg-white text-brand-700 shadow-sm"
                      : "text-ink-soft hover:text-ink"
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          {/* Search */}
          <div className="md:col-span-7">
            <div className="relative">
              <Search
                className={cn(
                  "absolute top-1/2 -translate-y-1/2 h-4 w-4 text-ink-soft",
                  locale === "ar" ? "right-3" : "left-3"
                )}
              />
              <input
                type="text"
                value={search}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={t.common.search}
                className={cn(
                  "form-input !py-2.5 !text-sm",
                  locale === "ar" ? "!pr-10" : "!pl-10"
                )}
                dir="ltr"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <SkeletonList count={5} />
      ) : error ? (
        <div className="bg-white rounded-2xl border border-brand-50 shadow-sm">
          <ErrorState message={error} onRetry={onRetry} />
        </div>
      ) : subscribers.length === 0 ? (
        <div className="bg-white rounded-2xl border border-brand-50 shadow-sm">
          <EmptyState
            icon={Mail}
            title={t.common.noData}
            message={
              locale === "ar"
                ? "لا توجد بيانات مشتركين مطابقة"
                : "No matching subscribers"
            }
          />
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-brand-50 shadow-sm overflow-hidden">
          {/* Table header (desktop) */}
          <div className="hidden md:grid grid-cols-12 gap-3 px-5 py-3 bg-cream border-b border-brand-50 text-xs font-bold text-ink-soft">
            <div className="col-span-5 flex items-center gap-1.5">
              <Mail className="h-3 w-3" />
              {t.newsletter.fields.email}
            </div>
            <div className="col-span-2">{t.newsletter.fields.status}</div>
            <div className="col-span-2">{t.newsletter.fields.source}</div>
            <div className="col-span-2 flex items-center gap-1.5">
              <Calendar className="h-3 w-3" />
              {t.newsletter.fields.date}
            </div>
            <div className="col-span-1 text-end">{t.common.actions}</div>
          </div>
          {/* Rows */}
          <div className="divide-y divide-brand-50">
            {subscribers.map((sub) => (
              <SubscriberRow
                key={sub.id}
                subscriber={sub}
                busy={actionId === sub.id}
                dateLocale={dateLocale}
                t={t}
                locale={locale}
                onToggleActive={() => onToggleActive(sub)}
                onDelete={() => onDelete(sub)}
              />
            ))}
          </div>
        </div>
      )}
    </>
  );
}

// ============================================================
// Subscriber Row (Premium)
// ============================================================

function SubscriberRow({
  subscriber,
  busy,
  dateLocale,
  t,
  locale,
  onToggleActive,
  onDelete,
}: {
  subscriber: Subscriber;
  busy: boolean;
  dateLocale: string;
  t: AdminDictionary;
  locale: "ar" | "en";
  onToggleActive: () => void;
  onDelete: () => void;
}) {
  const createdDate = new Date(subscriber.createdAt);
  const activeLabel = locale === "ar" ? "نشط" : "Active";
  const inactiveLabel = locale === "ar" ? "معطل" : "Inactive";
  const toggleTitle = subscriber.isActive
    ? locale === "ar"
      ? "تعطيل"
      : "Deactivate"
    : locale === "ar"
      ? "تفعيل"
      : "Activate";

  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-3 px-5 py-4 hover:bg-cream/50 transition">
      {/* Email */}
      <div className="md:col-span-5 flex items-center gap-3 min-w-0">
        <div
          className={cn(
            "w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0",
            subscriber.isActive
              ? "bg-green-50 text-green-600"
              : "bg-cream-dark text-ink-soft"
          )}
        >
          {subscriber.isActive ? (
            <MailCheck className="h-4 w-4" />
          ) : (
            <Mail className="h-4 w-4" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <a
            href={`mailto:${subscriber.email}`}
            className="text-sm font-bold text-ink hover:text-brand-600 hover:underline truncate block"
            dir="ltr"
          >
            {subscriber.email}
          </a>
          <span className="text-[10px] text-ink-soft md:hidden">
            {createdDate.toLocaleDateString(dateLocale, {
              year: "numeric",
              month: "short",
              day: "numeric",
            })}
          </span>
        </div>
      </div>

      {/* Status */}
      <div className="md:col-span-2 flex items-center">
        <span
          className={cn(
            "px-2 py-1 rounded-md text-[10px] font-bold flex items-center gap-1",
            subscriber.isActive
              ? "bg-green-100 text-green-700"
              : "bg-cream-dark text-ink-soft"
          )}
        >
          {subscriber.isActive ? (
            <CheckCircle2 className="h-3 w-3" />
          ) : (
            <XCircle className="h-3 w-3" />
          )}
          {subscriber.isActive ? activeLabel : inactiveLabel}
        </span>
      </div>

      {/* Source */}
      <div className="md:col-span-2 flex items-center">
        <span className="text-xs text-ink-soft">
          {subscriber.source || "—"}
        </span>
      </div>

      {/* Date */}
      <div
        className="md:col-span-2 flex items-center text-xs text-ink-soft"
        dir="ltr"
      >
        {createdDate.toLocaleDateString(dateLocale, {
          year: "numeric",
          month: "short",
          day: "numeric",
        })}
      </div>

      {/* Actions */}
      <div className="md:col-span-1 flex items-center justify-end gap-1">
        <button
          onClick={onToggleActive}
          disabled={busy}
          className={cn(
            "w-8 h-8 rounded-lg flex items-center justify-center transition disabled:opacity-50",
            subscriber.isActive
              ? "text-gold-600 hover:bg-gold-50"
              : "text-green-600 hover:bg-green-50"
          )}
          title={toggleTitle}
          aria-label={toggleTitle}
        >
          {busy ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Power className="h-3.5 w-3.5" />
          )}
        </button>
        <button
          onClick={onDelete}
          disabled={busy}
          className="w-8 h-8 rounded-lg flex items-center justify-center text-coral-500 hover:bg-coral-400/10 transition disabled:opacity-50"
          title={t.common.delete}
          aria-label={t.common.delete}
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

// ============================================================
// Sent Messages Tab — list of past broadcasts
// ============================================================

function SentMessagesTab({
  t,
  locale,
  dateLocale,
}: {
  t: AdminDictionary;
  locale: AdminLocale;
  dateLocale: string;
}) {
  const [tick, setTick] = useState(0);
  const [selected, setSelected] = useState<SentMessage | null>(null);

  const { data, loading, error } = useFetch<SentMessagesResponse>(
    `/api/admin/newsletter/messages?limit=50&_=${tick}`
  );

  const items = data?.items || [];

  return (
    <>
      {/* Header row with refresh */}
      <div className="flex items-center justify-between">
        <p className="text-xs text-ink-soft">
          {data
            ? locale === "ar"
              ? `${data.total} رسالة مرسلة`
              : `${data.total} sent messages`
            : ""}
        </p>
        <button
          onClick={() => setTick((t2) => t2 + 1)}
          className="text-xs text-brand-600 hover:text-brand-700 font-semibold flex items-center gap-1"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          {t.common.refresh}
        </button>
      </div>

      {loading ? (
        <SkeletonList count={5} />
      ) : error ? (
        <div className="bg-white rounded-2xl border border-brand-50 shadow-sm">
          <ErrorState
            message={error}
            onRetry={() => setTick((t2) => t2 + 1)}
          />
        </div>
      ) : items.length === 0 ? (
        <div className="bg-white rounded-2xl border border-brand-50 shadow-sm">
          <EmptyState
            icon={Inbox}
            title={t.newsletter.noSentMessages}
            message={
              locale === "ar"
                ? "لم يتم إرسال أي نشرة بعد"
                : "No newsletters have been sent yet"
            }
          />
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-brand-50 shadow-sm overflow-hidden">
          {/* Table header (desktop) */}
          <div className="hidden md:grid grid-cols-12 gap-3 px-5 py-3 bg-cream border-b border-brand-50 text-xs font-bold text-ink-soft">
            <div className="col-span-4 flex items-center gap-1.5">
              <Mail className="h-3 w-3" />
              {t.newsletter.fields.subject}
            </div>
            <div className="col-span-2 flex items-center gap-1.5">
              <Users className="h-3 w-3" />
              {t.newsletter.fields.recipientCount}
            </div>
            <div className="col-span-2">{t.newsletter.fields.target}</div>
            <div className="col-span-2">{t.newsletter.fields.sentBy}</div>
            <div className="col-span-2 flex items-center gap-1.5">
              <Calendar className="h-3 w-3" />
              {t.newsletter.fields.sentAt}
            </div>
          </div>
          {/* Rows */}
          <div className="divide-y divide-brand-50">
            {items.map((msg) => (
              <SentMessageRow
                key={msg.id}
                message={msg}
                t={t}
                locale={locale}
                dateLocale={dateLocale}
                onView={() => setSelected(msg)}
              />
            ))}
          </div>
        </div>
      )}

      {/* View Message Modal */}
      {selected && (
        <ViewMessageModal
          message={selected}
          onClose={() => setSelected(null)}
          t={t}
          locale={locale}
          dateLocale={dateLocale}
        />
      )}
    </>
  );
}

function SentMessageRow({
  message,
  t,
  locale,
  dateLocale,
  onView,
}: {
  message: SentMessage;
  t: AdminDictionary;
  locale: AdminLocale;
  dateLocale: string;
  onView: () => void;
}) {
  const sentDate = new Date(message.createdAt);
  const senderName = message.sentBy
    ? getAdminName(message.sentBy, locale)
    : locale === "ar"
      ? "نظام"
      : "System";
  const targetLabel =
    message.target === "active"
      ? locale === "ar"
        ? "النشطين"
        : "Active"
      : locale === "ar"
        ? "الكل"
        : "All";
  const statusLabel =
    message.status === "sent"
      ? locale === "ar"
        ? "تم الإرسال"
        : "Sent"
      : message.status === "partial"
        ? locale === "ar"
          ? "جزئي"
          : "Partial"
        : locale === "ar"
          ? "فشل"
          : "Failed";
  const statusClass =
    message.status === "sent"
      ? "bg-green-100 text-green-700"
      : message.status === "partial"
        ? "bg-gold-100 text-gold-700"
        : "bg-red-100 text-red-700";

  return (
    <div
      onClick={onView}
      className="grid grid-cols-1 md:grid-cols-12 gap-3 px-5 py-4 hover:bg-cream/50 transition cursor-pointer"
    >
      {/* Subject */}
      <div className="md:col-span-4 flex items-center gap-3 min-w-0">
        <div className="w-9 h-9 rounded-lg bg-brand-50 text-brand-600 flex items-center justify-center flex-shrink-0">
          <Mail className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <p className="text-sm font-bold text-ink truncate" dir="auto">
              {message.subject}
            </p>
            {(message.attachmentUrl || message.attachmentFile) && (
              <span
                className="inline-flex items-center gap-0.5 text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-gold-50 text-gold-700 whitespace-nowrap flex-shrink-0"
                title={
                  locale === "ar"
                    ? message.attachmentFile
                      ? "مرفق مرفوع"
                      : "رابط مرفق"
                    : message.attachmentFile
                      ? "Uploaded attachment"
                      : "Attachment link"
                }
              >
                <Paperclip className="h-2.5 w-2.5" />
                {message.attachmentFile ? (
                  <FileVideo className="h-2.5 w-2.5" />
                ) : (
                  <Link2 className="h-2.5 w-2.5" />
                )}
              </span>
            )}
          </div>
          <p className="text-[10px] text-ink-soft truncate" dir="auto">
            {message.body.slice(0, 80)}
            {message.body.length > 80 ? "…" : ""}
          </p>
        </div>
      </div>

      {/* Recipient count */}
      <div className="md:col-span-2 flex items-center">
        <span className="text-sm font-bold text-ink">
          {message.recipientCount.toLocaleString(dateLocale)}
        </span>
        <span className="text-[10px] text-ink-soft ms-1">
          {locale === "ar" ? "مشترك" : "subs"}
        </span>
      </div>

      {/* Target */}
      <div className="md:col-span-2 flex items-center">
        <span className="text-xs text-ink-soft">{targetLabel}</span>
      </div>

      {/* Sender */}
      <div className="md:col-span-2 flex items-center gap-2 min-w-0">
        {message.sentBy?.photo ? (
          <img
            src={message.sentBy.photo}
            alt={senderName}
            className="w-6 h-6 rounded-full object-cover flex-shrink-0"
          />
        ) : (
          <div className="w-6 h-6 rounded-full bg-brand-100 text-brand-700 flex items-center justify-center flex-shrink-0 text-[10px] font-bold">
            {senderName.charAt(0)}
          </div>
        )}
        <span className="text-xs font-medium text-ink truncate" dir="auto">
          {senderName}
        </span>
      </div>

      {/* Date + status */}
      <div className="md:col-span-2 flex items-center justify-between gap-2">
        <div className="flex flex-col">
          <span className="text-[11px] text-ink-soft" dir="ltr">
            {sentDate.toLocaleDateString(dateLocale, {
              year: "numeric",
              month: "short",
              day: "numeric",
            })}
          </span>
          <span className="text-[10px] text-ink-soft" dir="ltr">
            {sentDate.toLocaleTimeString(dateLocale, {
              hour: "2-digit",
              minute: "2-digit",
            })}
          </span>
        </div>
        <span
          className={cn(
            "px-1.5 py-0.5 rounded-md text-[9px] font-bold whitespace-nowrap",
            statusClass
          )}
        >
          {statusLabel}
        </span>
      </div>
    </div>
  );
}

// ============================================================
// View Message Modal — shows full subject + body + attachment
// ============================================================

function ViewMessageModal({
  message,
  onClose,
  t,
  locale,
  dateLocale,
}: {
  message: SentMessage;
  onClose: () => void;
  t: AdminDictionary;
  locale: AdminLocale;
  dateLocale: string;
}) {
  const sentDate = new Date(message.createdAt);
  const senderName = message.sentBy
    ? getAdminName(message.sentBy, locale)
    : locale === "ar"
      ? "نظام"
      : "System";
  const targetLabel =
    message.target === "active"
      ? locale === "ar"
        ? "المشتركون النشطون"
        : "Active subscribers"
      : locale === "ar"
        ? "جميع المشتركين"
        : "All subscribers";

  return (
    <Modal
      open={true}
      onClose={onClose}
      title={t.newsletter.viewMessage}
      size="lg"
    >
      <div className="space-y-4">
        {/* Subject */}
        <div>
          <p className="text-xs font-bold text-ink-soft mb-1">
            {t.newsletter.fields.subject}
          </p>
          <h3 className="text-lg font-bold text-ink leading-snug" dir="auto">
            {message.subject}
          </h3>
        </div>

        {/* Meta grid */}
        <div className="grid grid-cols-2 gap-3 p-3 bg-cream rounded-xl text-xs">
          <div>
            <p className="text-ink-soft mb-0.5">{t.newsletter.fields.sentBy}</p>
            <p className="font-bold text-ink" dir="auto">
              {senderName}
            </p>
          </div>
          <div>
            <p className="text-ink-soft mb-0.5">
              {t.newsletter.fields.sentAt}
            </p>
            <p className="font-bold text-ink" dir="ltr">
              {sentDate.toLocaleDateString(dateLocale, {
                year: "numeric",
                month: "short",
                day: "numeric",
              })}{" "}
              {sentDate.toLocaleTimeString(dateLocale, {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </p>
          </div>
          <div>
            <p className="text-ink-soft mb-0.5">{t.newsletter.fields.target}</p>
            <p className="font-bold text-ink" dir="auto">
              {targetLabel}
            </p>
          </div>
          <div>
            <p className="text-ink-soft mb-0.5">
              {t.newsletter.fields.recipientCount}
            </p>
            <p className="font-bold text-ink" dir="ltr">
              {message.recipientCount.toLocaleString(dateLocale)}
            </p>
          </div>
        </div>

        {/* Body */}
        <div>
          <p className="text-xs font-bold text-ink-soft mb-1">
            {t.newsletter.fields.body}
          </p>
          <div
            className="bg-cream rounded-xl p-4 text-sm text-ink whitespace-pre-wrap break-words max-h-[300px] overflow-y-auto"
            dir="auto"
          >
            {message.body}
          </div>
        </div>

        {/* Attachment */}
        {(message.attachmentFile || message.attachmentUrl) && (
          <div>
            <p className="text-xs font-bold text-ink-soft mb-1">
              {locale === "ar" ? "المرفق" : "Attachment"}
            </p>

            {/* Uploaded file — image preview / video player / download link */}
            {message.attachmentFile && (
              <AttachmentFileView
                file={message.attachmentFile}
                name={message.attachmentName || message.attachmentFile}
                locale={locale}
              />
            )}

            {/* External link attachment */}
            {!message.attachmentFile && message.attachmentUrl && (
              <a
                href={message.attachmentUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 p-3 bg-brand-50 hover:bg-brand-100 rounded-xl text-sm text-brand-700 transition group"
              >
                <Paperclip className="h-4 w-4 flex-shrink-0" />
                <span className="flex-1 truncate" dir="auto">
                  {message.attachmentName || message.attachmentUrl}
                </span>
                <ExternalLink className="h-3.5 w-3.5 flex-shrink-0 opacity-60 group-hover:opacity-100" />
              </a>
            )}
          </div>
        )}

        {/* Footer */}
        <div className="flex items-center justify-end pt-3 border-t border-brand-100">
          <button
            onClick={onClose}
            className="btn-secondary !py-2.5 !px-5 !text-sm"
          >
            {t.common.close}
          </button>
        </div>
      </div>
    </Modal>
  );
}

// ============================================================
// AttachmentFileView — renders an uploaded image / video / file
// ============================================================

function AttachmentFileView({
  file,
  name,
  locale,
}: {
  file: string;
  name: string;
  locale: AdminLocale;
}) {
  const isImage = /\.(png|jpe?g|gif|webp|svg|bmp)$/i.test(file);
  const isVideo = /\.(mp4|webm|ogg|mov|m4v|avi)$/i.test(file);
  const downloadLabel = locale === "ar" ? "تنزيل المرفق" : "Download attachment";

  return (
    <div className="space-y-2">
      {isImage && (
        <a
          href={file}
          target="_blank"
          rel="noopener noreferrer"
          className="block rounded-xl overflow-hidden border border-brand-100 bg-cream group"
          title={name}
        >
          <img
            src={file}
            alt={name}
            className="w-full max-h-[300px] object-contain bg-cream"
          />
        </a>
      )}
      {isVideo && (
        <video
          src={file}
          controls
          className="w-full max-h-[300px] rounded-xl border border-brand-100 bg-black"
        >
          {locale === "ar"
            ? "متصفحك لا يدعم تشغيل الفيديو"
            : "Your browser does not support video playback"}
        </video>
      )}
      <a
        href={file}
        download
        className="flex items-center gap-2 p-3 bg-brand-50 hover:bg-brand-100 rounded-xl text-sm text-brand-700 transition group"
      >
        {isImage ? (
          <FileImage className="h-4 w-4 flex-shrink-0" />
        ) : isVideo ? (
          <FileVideo className="h-4 w-4 flex-shrink-0" />
        ) : (
          <Paperclip className="h-4 w-4 flex-shrink-0" />
        )}
        <span className="flex-1 truncate" dir="auto" title={name}>
          {name}
        </span>
        <Download className="h-3.5 w-3.5 flex-shrink-0 opacity-60 group-hover:opacity-100" />
        <span className="text-[10px] font-bold text-brand-600 whitespace-nowrap">
          {downloadLabel}
        </span>
      </a>
    </div>
  );
}

// ============================================================
// Send Message Modal — premium composer + optional attachment
// ============================================================

function SendMessageModal({
  open,
  onClose,
  activeCount,
  totalCount,
  onComplete,
  locale,
}: {
  open: boolean;
  onClose: () => void;
  activeCount: number;
  totalCount: number;
  onComplete: (sentCount: number) => void;
  locale: "ar" | "en";
}) {
  const { t } = useAdminLanguage();
  const { requirePin } = usePinGuard();
  const clearUploads = useUploadStore((s) => s.clearCompleted);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [target, setTarget] = useState<"all" | "active">("active");
  const [attachmentUrl, setAttachmentUrl] = useState("");
  const [attachmentName, setAttachmentName] = useState("");
  const [attachmentFile, setAttachmentFile] = useState("");
  const [attachmentFileName, setAttachmentFileName] = useState("");
  const [sending, setSending] = useState(false);
  const [progressCount, setProgressCount] = useState(0);

  const targetCount = target === "all" ? totalCount : activeCount;

  const reset = () => {
    setSubject("");
    setBody("");
    setTarget("active");
    setAttachmentUrl("");
    setAttachmentName("");
    setAttachmentFile("");
    setAttachmentFileName("");
    setProgressCount(0);
  };

  const handleClose = () => {
    if (sending) return;
    reset();
    // Drop any leftover upload queue entries from this modal session so
    // re-opening later starts clean. Called as an event-handler side effect,
    // never inside an effect.
    clearUploads();
    onClose();
  };

  const handleClearFile = () => {
    setAttachmentFile("");
    setAttachmentFileName("");
    clearUploads();
  };

  const performSend = async (
    trimmedSubject: string,
    trimmedBody: string
  ) => {
    setSending(true);
    // Show the count we're about to send to while the request is in-flight.
    setProgressCount(targetCount);

    const res = await apiCall<SendResponse>(
      "/api/admin/newsletter/send",
      "POST",
      {
        subject: trimmedSubject,
        body: trimmedBody,
        target,
        attachmentUrl: attachmentUrl.trim(),
        attachmentName: attachmentName.trim(),
        attachmentFile: attachmentFile.trim(),
      }
    );

    setSending(false);

    if (res.success && res.data?.success) {
      reset();
      clearUploads();
      onComplete(res.data.sentCount);
    } else {
      toast.error(
        res.error ||
          res.data?.message ||
          t.common.errorOccurred
      );
    }
  };

  const handleSend = () => {
    const trimmedSubject = subject.trim();
    const trimmedBody = body.trim();
    if (trimmedSubject.length < 3) {
      toast.error(
        locale === "ar" ? "العنوان قصير جداً (3 أحرف على الأقل)" : "Subject too short (min 3 chars)"
      );
      return;
    }
    if (trimmedBody.length < 10) {
      toast.error(
        locale === "ar"
          ? "المحتوى قصير جداً (10 أحرف على الأقل)"
          : "Body too short (min 10 chars)"
      );
      return;
    }
    if (targetCount === 0) {
      toast.error(
        locale === "ar"
          ? "لا يوجد مشتركون لاستهدافهم"
          : "No subscribers to send to"
      );
      return;
    }

    // Sensitive operation — gate behind PIN verification
    requirePin(() => performSend(trimmedSubject, trimmedBody));
  };

  const targetLabel =
    locale === "ar" ? "الهدف" : "Target";
  const allSubsLabel = locale === "ar" ? "مشترك" : "subscribers";
  const activeSubsLabel = locale === "ar" ? "مشترك نشط" : "active";
  const willSendLabel = locale === "ar"
    ? `سيتم الإرسال إلى ${targetCount} مشترك`
    : `Will be sent to ${targetCount} subscribers`;
  const sendingLabel = locale === "ar"
    ? `جاري الإرسال إلى ${progressCount} مشترك...`
    : `Sending to ${progressCount} subscribers...`;

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={t.newsletter.composeEmail}
      size="lg"
    >
      <div className="space-y-4">
        {/* Subject */}
        <div>
          <label className="block text-xs font-bold text-ink-soft mb-1.5">
            {t.newsletter.emailSubject}
          </label>
          <input
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder={
              locale === "ar"
                ? "أدخل عنوان الرسالة..."
                : "Enter message subject..."
            }
            className="form-input"
            maxLength={200}
            disabled={sending}
            dir="auto"
          />
          <p className="text-[10px] text-ink-soft/60 mt-1" dir="ltr">
            {subject.length}/200
          </p>
        </div>

        {/* Body */}
        <div>
          <label className="block text-xs font-bold text-ink-soft mb-1.5">
            {t.newsletter.emailBody}
          </label>
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder={
              locale === "ar"
                ? "اكتب محتوى الرسالة هنا..."
                : "Write your message here..."
            }
            className="form-input resize-y w-full font-mono"
            style={{ minHeight: 200 }}
            maxLength={10000}
            disabled={sending}
            dir="auto"
          />
          <p className="text-[10px] text-ink-soft/60 mt-1" dir="ltr">
            {body.length}/10000
          </p>
        </div>

        {/* Attachment (optional) — link OR uploaded file */}
        <div className="space-y-3">
          {/* Active attachment banner */}
          {(attachmentFile || attachmentUrl) && (
            <div className="flex items-center gap-3 p-3 rounded-xl bg-brand-50 border border-brand-100">
              <div className="w-9 h-9 rounded-lg bg-white flex items-center justify-center flex-shrink-0 shadow-sm">
                {attachmentFile ? (
                  /\.(png|jpe?g|gif|webp|svg|bmp)$/i.test(attachmentFile) ? (
                    <FileImage className="h-4 w-4 text-brand-600" />
                  ) : (
                    <FileVideo className="h-4 w-4 text-gold-500" />
                  )
                ) : (
                  <Link2 className="h-4 w-4 text-brand-600" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-bold text-brand-700">
                  {locale === "ar" ? "المرفق النشط" : "Active attachment"}
                </p>
                <p
                  className="text-[11px] text-ink-soft truncate"
                  dir="ltr"
                  title={attachmentFile || attachmentUrl}
                >
                  {attachmentFileName ||
                    attachmentName ||
                    attachmentFile ||
                    attachmentUrl}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (attachmentFile) handleClearFile();
                  else {
                    setAttachmentUrl("");
                    setAttachmentName("");
                  }
                }}
                disabled={sending}
                className="w-8 h-8 rounded-lg bg-white hover:bg-coral-50 text-coral-500 flex items-center justify-center transition flex-shrink-0 disabled:opacity-50"
                title={t.common.delete}
                aria-label={t.common.delete}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-ink-soft mb-1.5">
                {locale === "ar" ? "رابط مرفق" : "Attachment link"}
              </label>
              <input
                type="url"
                value={attachmentUrl}
                onChange={(e) => setAttachmentUrl(e.target.value)}
                placeholder="https://example.com/file.pdf"
                className="form-input !py-2.5 !text-sm"
                disabled={sending || !!attachmentFile}
                dir="ltr"
                maxLength={500}
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-ink-soft mb-1.5">
                {t.newsletter.fields.attachmentName}
              </label>
              <input
                type="text"
                value={attachmentName}
                onChange={(e) => setAttachmentName(e.target.value)}
                placeholder={
                  locale === "ar"
                    ? "مثال: تقرير سنوي 2024"
                    : "e.g. Annual Report 2024"
                }
                className="form-input !py-2.5 !text-sm"
                disabled={sending}
                dir="auto"
                maxLength={200}
              />
            </div>
          </div>

          {/* Upload file (image or video) */}
          <div
            className={cn(
              "p-3 rounded-xl border border-brand-50 bg-cream/40",
              attachmentUrl && "opacity-60 pointer-events-none"
            )}
          >
            <div className="flex items-center gap-2 mb-2">
              <Paperclip className="h-4 w-4 text-brand-600" />
              <p className="text-xs font-bold text-ink">
                {locale === "ar" ? "رفع ملف (صورة / فيديو)" : "Upload file (image / video)"}
              </p>
            </div>
            <UploadManager
              category="image"
              accept="image/*,video/*"
              maxSize={250 * 1024 * 1024} // videos ≤250MB / images ≤10MB — matches server
              multiple={false}
              title={
                locale === "ar" ? "رفع ملف مرفق" : "Upload attachment file"
              }
              onCompleted={(item) => {
                if (item.result) {
                  setAttachmentFile(item.result);
                  setAttachmentFileName(item.filename);
                  toast.success(
                    locale === "ar"
                      ? "تم رفع الملف بنجاح"
                      : "File uploaded successfully"
                  );
                }
              }}
            />
            <p className="text-[10px] text-ink-soft/70 mt-2">
              {locale === "ar"
                ? "حد أقصى للصور: 10 ميجابايت • حد أقصى للفيديو: 250 ميجابايت"
                : "Images: up to 10 MB • Videos: up to 250 MB"}
            </p>
          </div>
        </div>

        {/* Target radio toggle */}
        <div>
          <label className="block text-xs font-bold text-ink-soft mb-2">
            {targetLabel}
          </label>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setTarget("all")}
              disabled={sending}
              className={cn(
                "p-3 rounded-xl border-2 text-start transition",
                target === "all"
                  ? "border-brand-500 bg-brand-50"
                  : "border-brand-100 bg-white hover:border-brand-200"
              )}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="text-sm font-bold text-ink">
                  {t.newsletter.sendToAll}
                </span>
                <span
                  className={cn(
                    "w-4 h-4 rounded-full border-2 flex items-center justify-center flex-shrink-0",
                    target === "all" ? "border-brand-500" : "border-brand-200"
                  )}
                >
                  {target === "all" && (
                    <span className="w-2 h-2 rounded-full bg-brand-500" />
                  )}
                </span>
              </div>
              <p className="text-xs text-ink-soft">
                {totalCount} {allSubsLabel}
              </p>
            </button>

            <button
              type="button"
              onClick={() => setTarget("active")}
              disabled={sending}
              className={cn(
                "p-3 rounded-xl border-2 text-start transition",
                target === "active"
                  ? "border-brand-500 bg-brand-50"
                  : "border-brand-100 bg-white hover:border-brand-200"
              )}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="text-sm font-bold text-ink">
                  {t.newsletter.sendToActive}
                </span>
                <span
                  className={cn(
                    "w-4 h-4 rounded-full border-2 flex items-center justify-center flex-shrink-0",
                    target === "active"
                      ? "border-brand-500"
                      : "border-brand-200"
                  )}
                >
                  {target === "active" && (
                    <span className="w-2 h-2 rounded-full bg-brand-500" />
                  )}
                </span>
              </div>
              <p className="text-xs text-ink-soft">
                {activeCount} {activeSubsLabel}
              </p>
            </button>
          </div>
        </div>

        {/* Footer: progress + actions */}
        <div className="flex items-center justify-between gap-3 pt-3 border-t border-brand-100">
          {sending ? (
            <div className="flex items-center gap-2 text-sm text-ink-soft">
              <Loader2 className="h-4 w-4 animate-spin text-brand-500" />
              {sendingLabel}
            </div>
          ) : (
            <p className="text-xs text-ink-soft">{willSendLabel}</p>
          )}
          <div className="flex items-center gap-2">
            <button
              onClick={handleClose}
              disabled={sending}
              className="btn-secondary !py-2 !px-4 !text-sm disabled:opacity-50"
            >
              {t.common.cancel}
            </button>
            <button
              onClick={handleSend}
              disabled={sending || targetCount === 0}
              className="btn-primary !py-2 !px-4 !text-sm disabled:opacity-50"
            >
              {sending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {t.newsletter.sending}
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  {t.newsletter.sendEmail}
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
