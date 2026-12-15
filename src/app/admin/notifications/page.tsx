"use client";

import { useState, useMemo, useEffect } from "react";
import { useFetch, apiCall } from "@/lib/admin/use-fetch";
import { useAdminLanguage } from "@/lib/admin/admin-language-provider";
import { translateNotification } from "@/lib/admin/translate";
import { translateProofMethod } from "@/lib/admin/method-translate";
import type { AdminLocale } from "@/lib/admin/i18n";
import { Modal } from "@/components/admin/modal";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { premiumToast } from "@/lib/admin/toast";
import { LoadingState, ErrorState, EmptyState } from "@/components/admin/states";
import { toast } from "sonner";
import {
  Bell,
  Info,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  MessageSquare,
  UserPlus,
  DollarSign,
  Settings as SettingsIcon,
  Plus,
  Trash2,
  CheckCheck,
  MailOpen,
  Mail,
  ExternalLink,
  Loader2,
  RefreshCw,
  Clock,
} from "lucide-react";
import { cn } from "@/lib/utils";

// ============================================================
// Notifications Management — Premium UI
// ============================================================

type NotificationType =
  | "INFO"
  | "SUCCESS"
  | "WARNING"
  | "ERROR"
  | "NEW_MESSAGE"
  | "NEW_SUBSCRIBER"
  | "NEW_DONATION"
  | "SYSTEM";

interface Notification {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  link: string | null;
  isRead: boolean;
  adminId: string | null;
  createdAt: string;
}

interface NotificationListResponse {
  items: Notification[];
  total: number;
  page: number;
  totalPages: number;
  unreadCount: number;
}

const TYPE_META: Record<
  NotificationType,
  {
    label: string;
    labelEn: string;
    icon: typeof Info;
    color: string;
    bg: string;
    ring: string;
  }
> = {
  INFO: {
    label: "معلومات",
    labelEn: "Info",
    icon: Info,
    color: "text-blue-600",
    bg: "bg-blue-50",
    ring: "ring-blue-100",
  },
  SUCCESS: {
    label: "نجاح",
    labelEn: "Success",
    icon: CheckCircle2,
    color: "text-green-600",
    bg: "bg-green-50",
    ring: "ring-green-100",
  },
  WARNING: {
    label: "تحذير",
    labelEn: "Warning",
    icon: AlertTriangle,
    color: "text-gold-600",
    bg: "bg-gold-50",
    ring: "ring-gold-100",
  },
  ERROR: {
    label: "خطأ",
    labelEn: "Error",
    icon: XCircle,
    color: "text-coral-500",
    bg: "bg-coral-400/10",
    ring: "ring-coral-400/20",
  },
  NEW_MESSAGE: {
    label: "رسالة تواصل جديدة",
    labelEn: "New contact message",
    icon: MessageSquare,
    color: "text-brand-600",
    bg: "bg-brand-50",
    ring: "ring-brand-100",
  },
  NEW_SUBSCRIBER: {
    label: "مشترك جديد في النشرة",
    labelEn: "New newsletter subscriber",
    icon: UserPlus,
    color: "text-purple-600",
    bg: "bg-purple-50",
    ring: "ring-purple-100",
  },
  NEW_DONATION: {
    label: "إثبات تبرع جديد",
    labelEn: "New donation proof",
    icon: DollarSign,
    color: "text-gold-600",
    bg: "bg-gold-50",
    ring: "ring-gold-100",
  },
  SYSTEM: {
    label: "النظام",
    labelEn: "System",
    icon: SettingsIcon,
    color: "text-ink-soft",
    bg: "bg-cream-dark",
    ring: "ring-ink-soft/20",
  },
};

const TYPE_OPTIONS: NotificationType[] = [
  "INFO",
  "SUCCESS",
  "WARNING",
  "ERROR",
  "NEW_MESSAGE",
  "NEW_SUBSCRIBER",
  "NEW_DONATION",
  "SYSTEM",
];

function getFilterTabs(isAr: boolean): { val: "all" | "unread" | NotificationType; label: string }[] {
  return [
    { val: "all", label: isAr ? "الكل" : "All" },
    { val: "unread", label: isAr ? "غير مقروء" : "Unread" },
    { val: "NEW_DONATION", label: isAr ? "تبرعات" : "Donations" },
    { val: "NEW_MESSAGE", label: isAr ? "رسائل" : "Messages" },
    { val: "NEW_SUBSCRIBER", label: isAr ? "مشتركون" : "Subscribers" },
    { val: "INFO", label: isAr ? "معلومات" : "Info" },
    { val: "SUCCESS", label: isAr ? "نجاح" : "Success" },
    { val: "WARNING", label: isAr ? "تحذير" : "Warning" },
    { val: "ERROR", label: isAr ? "خطأ" : "Error" },
    { val: "SYSTEM", label: isAr ? "النظام" : "System" },
  ];
}

function getTypeLabel(type: NotificationType, isAr: boolean): string {
  const meta = TYPE_META[type];
  if (!meta) return type;
  return isAr ? meta.label : meta.labelEn;
}

interface CurrentAdmin {
  id: string;
  nameAr: string;
  /** Legacy — never sent by /me (kept optional). */
  role?: string;
  /** RBAC role slugs from /me (e.g. ["system_admin"]). */
  roles?: string[];
  roleDetails?: Array<{ name: string; nameAr: string; nameEn: string }>;
}

export default function NotificationsPage() {
  const { t, locale } = useAdminLanguage();
  const isAr = locale === "ar";
  const [tick, setTick] = useState(0);
  const [filter, setFilter] = useState<"all" | "unread" | NotificationType>(
    "all"
  );
  const [modalOpen, setModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [actionId, setActionId] = useState<string | null>(null);
  const [currentAdmin, setCurrentAdmin] = useState<CurrentAdmin | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Notification | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Fetch current admin role once
  useEffect(() => {
    let active = true;
    async function loadAdmin() {
      try {
        const res = await fetch("/api/admin/auth/me", { cache: "no-store" });
        const data = await res.json();
        if (active && data.admin) {
          setCurrentAdmin({
            id: data.admin.id,
            nameAr: data.admin.nameAr,
            roles: data.admin.roles || [],
            roleDetails: data.admin.roleDetails || [],
          });
        }
      } catch {
        // ignore
      }
    }
    loadAdmin();
    return () => {
      active = false;
    };
  }, []);

  const queryParams = useMemo(() => {
    const params = new URLSearchParams();
    if (filter === "unread") params.set("isRead", "false");
    else if (filter !== "all") params.set("type", filter);
    params.set("limit", "100");
    params.set("_", String(tick));
    return params.toString();
  }, [filter, tick]);

  const { data, loading, error, refetch } = useFetch<NotificationListResponse>(
    `/api/admin/notifications?${queryParams}`
  );

  const notifications = data?.items || [];
  // ROUND 28 precision fix: the old check compared a `role` string
  // the /me API never sent (always false — the create-notification
  // button was unreachable). The real signal is the RBAC
  // system_admin role assignment.
  const isSuperAdmin =
    currentAdmin?.roles?.includes("system_admin") ||
    currentAdmin?.roleDetails?.some((r) => r.name === "system_admin") ||
    currentAdmin?.role === "SUPER_ADMIN" ||
    false;

  const handleMarkRead = async (n: Notification, read: boolean) => {
    setActionId(n.id);
    const res = await apiCall(`/api/admin/notifications/${n.id}`, "PUT", {
      action: read ? "read" : "unread",
    });
    setActionId(null);
    if (res.success) {
      toast.success(read ? (isAr ? "تم وضع علامة مقروء" : "Marked as read") : (isAr ? "تم وضع علامة غير مقروء" : "Marked as unread"));
      setTick((t) => t + 1);
    } else {
      toast.error(res.error || (isAr ? "فشل التحديث" : "Update failed"));
    }
  };

  const handleDelete = (n: Notification) => {
    setDeleteTarget(n);
  };

  // Run the destructive flow (DELETE API) for the notification currently
  // staged in `deleteTarget`. Called by ConfirmDialog.onConfirm.
  // (Not PIN-guarded — matches the previous behavior.)
  const runDelete = async () => {
    const n = deleteTarget;
    if (!n) return;
    setDeleting(true);
    setActionId(n.id);
    const res = await apiCall(`/api/admin/notifications/${n.id}`, "DELETE");
    setActionId(null);
    setDeleting(false);
    if (res.success) {
      premiumToast.deleted(isAr ? "تم حذف الإشعار" : "Notification deleted");
      setDeleteTarget(null);
      setTick((t) => t + 1);
    } else {
      premiumToast.error(res.error || (isAr ? "فشل الحذف" : "Delete failed"));
    }
  };

  const handleMarkAllRead = async () => {
    // SINGLE-request mark-all-read (round 21 fix). The previous
    // implementation looped over each unread notification and sent
    // a PUT per row — O(n) requests + O(n) round-trips, slow, and
    // gave the "no change, takes time, no result" symptom. The new
    // PATCH /api/admin/notifications endpoint does the whole thing
    // in ONE atomic DB update + returns the exact count updated.
    if (notifications.length === 0) return;
    setMarkingAll(true);
    try {
      const res = await apiCall<{ updatedCount?: number }>("/api/admin/notifications", "PATCH", {
        action: "markAllRead",
      });
      if (res.success) {
        const count = res.data?.updatedCount ?? 0;
        if (count === 0) {
          toast.info(isAr ? "لا توجد إشعارات غير مقروءة" : "No unread notifications");
        } else {
          toast.success(isAr ? `تم وضع ${count} إشعار كمقروء` : `Marked ${count} notification(s) as read`);
        }
        setTick((t) => t + 1);
      } else {
        premiumToast.error(res.error || (isAr ? "فشل التحديث" : "Update failed"));
      }
    } catch {
      premiumToast.error(isAr ? "فشل التحديث" : "Update failed");
    } finally {
      setMarkingAll(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink flex items-center gap-2">
            <span
              className="w-9 h-9 rounded-xl flex items-center justify-center relative"
              style={{
                background: "linear-gradient(135deg, #1E6B5C, #2D8B6E)",
                color: "white",
              }}
            >
              <Bell className="h-5 w-5" />
              {!!data?.unreadCount && (
                <span className="absolute -top-1 -right-1 min-w-5 h-5 px-1 rounded-full bg-coral-500 text-white text-[10px] font-bold flex items-center justify-center border-2 border-cream">
                  {data.unreadCount > 99 ? "99+" : data.unreadCount}
                </span>
              )}
            </span>
            {t.notifications.title}
          </h1>
          <p className="text-sm text-ink-soft mt-1.5">
            {data?.total ?? 0} {isAr ? "إشعار إجمالي" : "total notifications"}
            {!!data?.unreadCount && (
              <span className="text-coral-600 font-semibold">
                {" "}
                • {data.unreadCount} {t.notifications.unread}
              </span>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setTick((t) => t + 1)}
            className="w-10 h-10 flex items-center justify-center rounded-xl bg-white border border-brand-100 hover:bg-brand-50 transition"
            aria-label={t.common.refresh}
            title={t.common.refresh}
          >
            <RefreshCw className="h-4 w-4 text-brand-600" />
          </button>
          <button
            onClick={handleMarkAllRead}
            disabled={markingAll || !data?.unreadCount}
            className="btn-secondary !py-2.5 !px-4 !text-sm disabled:opacity-50"
          >
            {markingAll ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CheckCheck className="h-4 w-4" />
            )}
            {t.notifications.markAllRead}
          </button>
          {isSuperAdmin && (
            <button
              onClick={() => setModalOpen(true)}
              className="btn-gold !py-2.5 !px-4 !text-sm"
            >
              <Plus className="h-4 w-4" />
              {t.notifications.create}
            </button>
          )}
        </div>
      </div>

      {/* Filter */}
      <div className="bg-white rounded-2xl border border-brand-50 shadow-sm p-2">
        <div className="flex gap-1 overflow-x-auto">
          {getFilterTabs(isAr).map((tab) => (
            <button
              key={tab.val}
              onClick={() => setFilter(tab.val)}
              className={cn(
                "flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-semibold transition whitespace-nowrap",
                filter === tab.val
                  ? "bg-gradient-to-l from-brand-500 to-brand-600 text-white shadow-md"
                  : "text-ink-soft hover:bg-brand-50"
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-brand-50 shadow-sm">
          <LoadingState message={isAr ? "جاري تحميل الإشعارات..." : "Loading notifications..."} />
        </div>
      ) : error ? (
        <div className="bg-white rounded-2xl border border-brand-50 shadow-sm">
          <ErrorState message={error} onRetry={() => setTick((t) => t + 1)} />
        </div>
      ) : notifications.length === 0 ? (
        <div className="bg-white rounded-2xl border border-brand-50 shadow-sm">
          <EmptyState
            icon={Bell}
            title={isAr ? "لا توجد إشعارات" : "No notifications"}
            message={
              filter === "unread"
                ? (isAr ? "لا توجد إشعارات غير مقروءة" : "No unread notifications")
                : filter === "all"
                  ? (isAr ? "ستظهر الإشعارات الجديدة هنا" : "New notifications will appear here")
                  : (isAr
                      ? `لا توجد إشعارات من نوع "${
                          getFilterTabs(isAr).find((t) => t.val === filter)?.label
                        }"`
                      : `No "${
                          getFilterTabs(isAr).find((t) => t.val === filter)?.label
                        }" notifications`)
            }
            action={
              isSuperAdmin && (
                <button
                  onClick={() => setModalOpen(true)}
                  className="btn-gold !py-2.5 !px-5 !text-sm"
                >
                  <Plus className="h-4 w-4" />
                  {t.notifications.create}
                </button>
              )
            }
          />
        </div>
      ) : (
        <div className="space-y-2">
          {notifications.map((n) => (
            <NotificationRow
              key={n.id}
              notification={n}
              busy={actionId === n.id}
              onMarkRead={() => handleMarkRead(n, !n.isRead)}
              onDelete={() => handleDelete(n)}
              isAr={isAr}
              locale={locale}
            />
          ))}
        </div>
      )}

      {/* Create Modal (super admins only) */}
      {modalOpen && isSuperAdmin && (
        <CreateNotificationModal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          submitting={submitting}
          isAr={isAr}
          onSubmit={async (payload) => {
            setSubmitting(true);
            const res = await apiCall("/api/admin/notifications", "POST", payload);
            setSubmitting(false);
            if (res.success) {
              toast.success(isAr ? "تم إنشاء الإشعار بنجاح" : "Notification created successfully");
              setModalOpen(false);
              setTick((t) => t + 1);
            } else {
              toast.error(res.error || (isAr ? "فشل إنشاء الإشعار" : "Failed to create notification"));
            }
          }}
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
        title={isAr ? "حذف الإشعار" : "Delete Notification"}
        description={
          deleteTarget ? (
            <span>
              {(() => {
                const translated = translateNotification(
                  deleteTarget.title,
                  deleteTarget.message,
                  deleteTarget.type,
                  locale
                );
                return isAr ? (
                  <>
                    هل أنت متأكد من حذف الإشعار{" "}
                    <strong className="text-ink">
                      &quot;{translated.title}&quot;
                    </strong>
                    ؟ لا يمكن التراجع عن هذا الإجراء.
                  </>
                ) : (
                  <>
                    Are you sure you want to delete notification{" "}
                    <strong className="text-ink">
                      &quot;{translated.title}&quot;
                    </strong>
                    ? This action cannot be undone.
                  </>
                );
              })()}
            </span>
          ) : null
        }
        confirmLabel={isAr ? "نعم، حذف" : "Yes, delete"}
        cancelLabel={isAr ? "إلغاء" : "Cancel"}
      />
    </div>
  );
}

// ============================================================
// Notification Row (Premium)
// ============================================================

function NotificationRow({
  notification,
  busy,
  onMarkRead,
  onDelete,
  isAr,
  locale,
}: {
  notification: Notification;
  busy: boolean;
  onMarkRead: () => void;
  onDelete: () => void;
  isAr: boolean;
  locale: AdminLocale;
}) {
  const meta = TYPE_META[notification.type];
  const Icon = meta.icon;
  const createdDate = new Date(notification.createdAt);

  // Translate title + message to the current locale (no-op for ar).
  const translated = translateNotification(
    notification.title,
    notification.message,
    notification.type,
    locale
  );
  const typeLabel = getTypeLabel(notification.type, isAr);

  // ---------- Bank-name translation for NEW_DONATION messages ----
  // The donation-proof notification message embeds the bank/wallet
  // label the donor picked (in the donor's locale, stored raw in DB).
  // `translateNotification` rewrites the prefix into EN but leaves
  // the embedded bank label in its original script. We post-process
  // the translated message to swap the Arabic bank label for its EN
  // equivalent via the same method translator the proofs page uses.
  // No-op when `locale === "ar"` (translateProofMethod returns the
  // input unchanged for Arabic) or when the message doesn't match
  // the donation-proof pattern.
  const [displayMessage, setDisplayMessage] = useState(translated.message);
  useEffect(() => {
    if (locale === "ar" || notification.type !== "NEW_DONATION") {
      setDisplayMessage(translated.message);
      return;
    }
    let active = true;
    (async () => {
      // Pull the bank/method label out of the ORIGINAL Arabic
      // message — the regex is the same one used by
      // translateNotification's NEW_DONATION pattern.
      const m = notification.message.match(
        /^(.+?) أرسل إثبات تبرع عبر (.+?)(?: — (.+))?$/
      );
      if (!m) {
        setDisplayMessage(translated.message);
        return;
      }
      const bankEn = await translateProofMethod(m[2], "en");
      const prefix = `${m[1]} submitted a donation proof via ${bankEn}`;
      const finalMsg = m[3] ? `${prefix} — ${m[3]}` : prefix;
      if (active) setDisplayMessage(finalMsg);
    })();
    return () => {
      active = false;
    };
  }, [notification.message, notification.type, locale, translated.message]);

  // Relative time
  const relativeTime = useMemo(() => {
    const diff = Date.now() - createdDate.getTime();
    const seconds = Math.floor(diff / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);
    if (seconds < 60) return isAr ? "الآن" : "now";
    if (minutes < 60) return isAr ? `قبل ${minutes} دقيقة` : `${minutes}m ago`;
    if (hours < 24) return isAr ? `قبل ${hours} ساعة` : `${hours}h ago`;
    if (days < 7) return isAr ? `قبل ${days} يوم` : `${days}d ago`;
    return createdDate.toLocaleDateString(isAr ? "ar-EG" : "en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  }, [createdDate, isAr]);

  return (
    <div
      className={cn(
        "bg-white rounded-2xl border shadow-sm overflow-hidden transition-all hover:shadow-md",
        notification.isRead
          ? "border-brand-50 opacity-90"
          : "border-brand-200 bg-brand-50/30"
      )}
    >
      <div className="p-4">
        <div className="flex items-start gap-3">
          {/* Type icon */}
          <div
            className={cn(
              "w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 ring-2",
              meta.bg,
              meta.color,
              meta.ring
            )}
          >
            <Icon className="h-5 w-5" />
          </div>

          {/* Main content */}
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap mb-1">
              <h3 className="font-bold text-sm text-ink">
                {translated.title}
              </h3>
              {!notification.isRead && (
                <span className="w-2 h-2 rounded-full bg-coral-500 flex-shrink-0" />
              )}
              <span
                className={cn(
                  "px-1.5 py-0.5 rounded-md text-[9px] font-bold",
                  meta.bg,
                  meta.color
                )}
              >
                {typeLabel}
              </span>
            </div>
            <p className="text-xs text-ink-soft mb-2 line-clamp-2">
              {displayMessage}
            </p>
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 text-[11px] text-ink-soft">
                <Clock className="h-3 w-3" />
                <span>{relativeTime}</span>
                {notification.link && (
                  <a
                    href={notification.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-0.5 text-brand-600 hover:underline mr-2"
                    dir="ltr"
                  >
                    <ExternalLink className="h-3 w-3" />
                    <span className="truncate max-w-[100px]">
                      {notification.link}
                    </span>
                  </a>
                )}
              </div>
              <div className="flex items-center gap-1">
                <span
                  className={cn(
                    "px-1.5 py-0.5 rounded-md text-[9px] font-bold flex items-center gap-0.5",
                    notification.isRead
                      ? "bg-cream-dark text-ink-soft"
                      : "bg-coral-400/15 text-coral-600"
                  )}
                >
                  {notification.isRead ? (
                    <MailOpen className="h-2.5 w-2.5" />
                  ) : (
                    <Mail className="h-2.5 w-2.5" />
                  )}
                  {notification.isRead ? (isAr ? "مقروء" : "Read") : (isAr ? "غير مقروء" : "Unread")}
                </span>
                <button
                  onClick={onMarkRead}
                  disabled={busy}
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-brand-600 hover:bg-brand-50 transition disabled:opacity-50"
                  title={notification.isRead ? (isAr ? "وضع علامة غير مقروء" : "Mark as unread") : (isAr ? "وضع علامة مقروء" : "Mark as read")}
                >
                  {busy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : notification.isRead ? (
                    <Mail className="h-3.5 w-3.5" />
                  ) : (
                    <MailOpen className="h-3.5 w-3.5" />
                  )}
                </button>
                <button
                  onClick={onDelete}
                  disabled={busy}
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-coral-500 hover:bg-coral-400/10 transition disabled:opacity-50"
                  title={isAr ? "حذف" : "Delete"}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// Create Notification Modal (super admins only)
// ============================================================

interface NotificationFormPayload {
  type: NotificationType;
  title: string;
  message: string;
  link: string;
}

function CreateNotificationModal({
  open,
  onClose,
  submitting,
  isAr,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  submitting: boolean;
  isAr: boolean;
  onSubmit: (payload: NotificationFormPayload) => Promise<void>;
}) {
  const [type, setType] = useState<NotificationType>("INFO");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [link, setLink] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      toast.error(isAr ? "الرجاء إدخال العنوان" : "Please enter a title");
      return;
    }
    if (!message.trim()) {
      toast.error(isAr ? "الرجاء إدخال الرسالة" : "Please enter a message");
      return;
    }
    if (link && !link.startsWith("/") && !link.startsWith("http")) {
      toast.error(isAr ? "الرابط يجب أن يبدأ بـ / أو http" : "Link must start with / or http");
      return;
    }
    onSubmit({
      type,
      title: title.trim(),
      message: message.trim(),
      link: link.trim(),
    });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isAr ? "إنشاء إشعار جديد" : "Create new notification"}
      size="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Type selector */}
        <div>
          <label className="block text-xs font-semibold text-ink-soft mb-1.5">
            {isAr ? "نوع الإشعار" : "Notification type"} <span className="text-coral-500">*</span>
          </label>
          <div className="grid grid-cols-4 gap-2">
            {TYPE_OPTIONS.map((t) => {
              const meta = TYPE_META[t];
              const Icon = meta.icon;
              const selected = type === t;
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => setType(t)}
                  className={cn(
                    "flex flex-col items-center gap-1 py-2.5 px-1 rounded-xl border-2 transition",
                    selected
                      ? "border-brand-500 bg-brand-50"
                      : "border-brand-50 bg-cream hover:border-brand-200"
                  )}
                >
                  <div
                    className={cn(
                      "w-8 h-8 rounded-lg flex items-center justify-center",
                      meta.bg,
                      meta.color
                    )}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  <span
                    className={cn(
                      "text-[10px] font-semibold text-center",
                      selected ? "text-brand-700" : "text-ink-soft"
                    )}
                  >
                    {isAr ? meta.label : meta.labelEn}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Title */}
        <div>
          <label className="block text-xs font-semibold text-ink-soft mb-1.5">
            {isAr ? "العنوان" : "Title"} <span className="text-coral-500">*</span>
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={isAr ? "عنوان الإشعار..." : "Notification title..."}
            className="form-input !py-2.5 !text-sm"
            maxLength={200}
          />
        </div>

        {/* Message */}
        <div>
          <label className="block text-xs font-semibold text-ink-soft mb-1.5">
            {isAr ? "الرسالة" : "Message"} <span className="text-coral-500">*</span>
          </label>
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder={isAr ? "نص الإشعار..." : "Notification message..."}
            className="form-input !py-2.5 !text-sm min-h-[100px] resize-y"
            maxLength={1000}
          />
        </div>

        {/* Link */}
        <div>
          <label className="block text-xs font-semibold text-ink-soft mb-1.5">
            {isAr ? "رابط (اختياري)" : "Link (optional)"}
          </label>
          <input
            type="text"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder={isAr ? "/admin/notifications أو https://..." : "/admin/notifications or https://..."}
            className="form-input !py-2.5 !text-sm font-mono"
            dir="ltr"
            maxLength={500}
          />
          <p className="text-[10px] text-ink-soft/70 mt-1">
            {isAr ? "سيتم بث الإشعار لجميع المسؤولين (broadcast)" : "Will be broadcast to all admins"}
          </p>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 pt-3 border-t border-brand-100">
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary !py-2.5 !px-5 !text-sm"
          >
            {isAr ? "إلغاء" : "Cancel"}
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="btn-gold !py-2.5 !px-5 !text-sm disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                {isAr ? "جاري الإنشاء..." : "Creating..."}
              </>
            ) : (
              <>
                <Plus className="h-4 w-4" />
                {isAr ? "إنشاء الإشعار" : "Create notification"}
              </>
            )}
          </button>
        </div>
      </form>
    </Modal>
  );
}
