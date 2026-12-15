"use client";

import { useState, useMemo, useEffect, useCallback } from "react";
import { apiCall } from "@/lib/admin/use-fetch";
import { ErrorState, EmptyState } from "@/components/admin/states";
import { SkeletonList } from "@/components/admin/skeleton";
import { useAdminLanguage } from "@/lib/admin/admin-language-provider";
import { usePinGuard } from "@/components/admin/pin-dialog";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { premiumToast } from "@/lib/admin/toast";
import type { AdminDictionary, AdminLocale } from "@/lib/admin/i18n";
import { toast } from "sonner";
import {
  Trash2,
  RotateCcw,
  Loader2,
  RefreshCw,
  Image as ImageIcon,
  Wallet,
  FileText,
  Layers,
  AlertTriangle,
  Calendar,
  AlertCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";

// ============================================================
// Trash / Recycle Bin — Premium bilingual UI
// ------------------------------------------------------------
// Combines soft-deleted items from media, donations, blog, sections.
// Fetches from each endpoint independently — if one fails, the
// others are still shown (graceful partial-failure handling).
// All destructive actions (restore + permanent delete + empty trash)
// are gated behind PIN verification.
// ============================================================

type TrashType = "media" | "donations" | "blog" | "sections";

interface TrashItem {
  id: string;
  /** Composite id "<type>_<entityId>" — used as React key + to recover entityId */
  entityId: string;
  type: TrashType;
  name: string;
  subtitle?: string;
  deletedAt: string;
}

const TYPE_META: Record<
  TrashType,
  { icon: typeof ImageIcon; color: string; endpoint: string }
> = {
  media: {
    icon: ImageIcon,
    color: "bg-brand-50 text-brand-700",
    endpoint: "/api/admin/media",
  },
  donations: {
    icon: Wallet,
    color: "bg-gold-50 text-gold-700",
    endpoint: "/api/admin/donations",
  },
  blog: {
    icon: FileText,
    color: "bg-blue-50 text-blue-700",
    endpoint: "/api/admin/blog",
  },
  sections: {
    icon: Layers,
    color: "bg-coral-400/10 text-coral-600",
    endpoint: "/api/admin/sections",
  },
};

function getTypeLabel(type: TrashType, locale: "ar" | "en"): string {
  const map: Record<TrashType, { ar: string; en: string }> = {
    media: { ar: "الوسائط", en: "Media" },
    donations: { ar: "حسابات التبرع", en: "Donations" },
    blog: { ar: "المدونة", en: "Blog" },
    sections: { ar: "الأقسام", en: "Sections" },
  };
  return locale === "ar" ? map[type].ar : map[type].en;
}

function getShortTypeLabel(type: TrashType, locale: "ar" | "en"): string {
  const map: Record<TrashType, { ar: string; en: string }> = {
    media: { ar: "وسائط", en: "Media" },
    donations: { ar: "تبرعات", en: "Donations" },
    blog: { ar: "مدونة", en: "Blog" },
    sections: { ar: "أقسام", en: "Sections" },
  };
  return locale === "ar" ? map[type].ar : map[type].en;
}

function getItemName(
  type: TrashType,
  item: Record<string, unknown>,
  locale: "ar" | "en"
): { name: string; subtitle?: string } {
  if (type === "media") {
    const name =
      locale === "ar"
        ? String(item.title || item.titleEn || "")
        : String(item.titleEn || item.title || "");
    if (!name) return { name: locale === "ar" ? "وسيلة إعلامية" : "Media item" };
    const sub =
      locale === "ar"
        ? (item.location as string) || (item.locationEn as string)
        : (item.locationEn as string) || (item.location as string);
    return { name, subtitle: sub || undefined };
  }
  if (type === "donations") {
    const name = String(item.accountName || "");
    if (!name) return { name: locale === "ar" ? "حساب تبرع" : "Donation account" };
    const t = String(item.type || "");
    const bank = item.bankName as string;
    const wallet = item.walletName as string;
    const provider = item.onlineProvider as string;
    const sub = bank || wallet || provider || t;
    return { name, subtitle: sub || undefined };
  }
  if (type === "blog") {
    const name =
      locale === "ar"
        ? String(item.titleAr || item.titleEn || "")
        : String(item.titleEn || item.titleAr || "");
    if (!name) return { name: locale === "ar" ? "تدوينة" : "Blog post" };
    // Only the current locale's title is shown — the other language's
    // title is intentionally hidden so the row doesn't read as a
    // duplicate "title + subtitle" with both names.
    return { name };
  }
  // sections
  const name =
    locale === "ar"
      ? String(item.titleAr || item.titleEn || item.name || "")
      : String(item.titleEn || item.titleAr || item.name || "");
  if (!name) return { name: locale === "ar" ? "قسم" : "Section" };
  // `section.name` is the internal UPPER_SNAKE_CASE key (e.g. "HOME"),
  // not a localized title — safe to show as a non-dual subtitle.
  const sub = String(item.name || "");
  return { name, subtitle: sub || undefined };
}

export default function TrashPage() {
  const { t, locale, dir } = useAdminLanguage();
  const { requirePin } = usePinGuard();

  const [tick, setTick] = useState(0);
  const [activeTab, setActiveTab] = useState<"all" | TrashType>("all");
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<TrashItem[]>([]);
  /** Number of endpoints that failed — drives the "partial failed" notice */
  const [failedCount, setFailedCount] = useState(0);
  const [actionId, setActionId] = useState<string | null>(null);
  const [purgeTarget, setPurgeTarget] = useState<TrashItem | null>(null);
  const [emptyOpen, setEmptyOpen] = useState(false);
  const [purging, setPurging] = useState(false);
  const [emptying, setEmptying] = useState(false);

  const fetchTrash = useCallback(async () => {
    setLoading(true);
    setFailedCount(0);
    const entries = Object.entries(TYPE_META) as Array<
      [TrashType, (typeof TYPE_META)[TrashType]]
    >;
    try {
      const results = await Promise.all(
        entries.map(
          async ([key, meta]): Promise<{ items: TrashItem[]; ok: boolean }> => {
            try {
              const res = await fetch(
                `${meta.endpoint}?onlyDeleted=true&limit=100`,
                { cache: "no-store", headers: { Accept: "application/json" } }
              );
              if (!res.ok) return { items: [], ok: false };
              const json = await res.json();
              const dataItems: Array<{
                id: string;
                isDeleted: boolean;
                deletedAt: string | null;
                [k: string]: unknown;
              }> = json.items || [];
              // Only show items that are actually soft-deleted
              const mapped: TrashItem[] = dataItems
                .filter((item) => item.isDeleted === true)
                .map((item) => {
                  const { name, subtitle } = getItemName(
                    key,
                    item as Record<string, unknown>,
                    locale
                  );
                  return {
                    id: `${key}_${item.id}`,
                    entityId: item.id,
                    type: key,
                    name,
                    subtitle,
                    deletedAt: item.deletedAt || new Date().toISOString(),
                  };
                });
              return { items: mapped, ok: true };
            } catch {
              return { items: [], ok: false };
            }
          }
        )
      );

      const all: TrashItem[] = results.flatMap((r) => r.items);
      const failed = results.filter((r) => !r.ok).length;

      // Sort by deletion date (most recent first)
      all.sort(
        (a, b) =>
          new Date(b.deletedAt).getTime() - new Date(a.deletedAt).getTime()
      );
      setItems(all);
      setFailedCount(failed);
    } catch {
      // Top-level catch — unlikely since per-endpoint failures are caught
      setItems([]);
      setFailedCount(entries.length);
    } finally {
      setLoading(false);
    }
  }, [locale]);

  useEffect(() => {
    fetchTrash();
  }, [tick, fetchTrash]);

  const filteredItems = useMemo(() => {
    if (activeTab === "all") return items;
    return items.filter((item) => item.type === activeTab);
  }, [items, activeTab]);

  const counts = useMemo(() => {
    const result: Record<string, number> = { all: items.length };
    for (const key of Object.keys(TYPE_META)) {
      result[key] = items.filter((i) => i.type === key).length;
    }
    return result;
  }, [items]);

  const TABS: { val: "all" | TrashType; label: string }[] = [
    { val: "all", label: t.trash.allCategories },
    { val: "media", label: t.trash.mediaLabel },
    { val: "donations", label: t.trash.donationsLabel },
    { val: "blog", label: t.trash.blogLabel },
    { val: "sections", label: t.trash.sectionsLabel },
  ];

  // ---------- Restore (PIN-guarded) ----------
  const handleRestore = (item: TrashItem) => {
    requirePin(async () => {
      setActionId(item.id);
      const res = await apiCall(
        `/api/admin/${item.type}/${item.entityId}`,
        "PUT",
        { action: "restore" }
      );
      setActionId(null);
      if (res.success) {
        toast.success(
          locale === "ar" ? "تم استرجاع العنصر بنجاح" : "Item restored successfully"
        );
        setTick((tk) => tk + 1);
      } else {
        toast.error(
          res.error || (locale === "ar" ? "فشل الاسترجاع" : "Restore failed")
        );
      }
    });
  };

  // ---------- Permanent delete (PIN-guarded) ----------
  const handlePermanentDelete = (item: TrashItem) => {
    setPurgeTarget(item);
  };

  // Run the destructive flow (PIN + hard DELETE) for the trash item
  // currently staged in `purgeTarget`. Called by ConfirmDialog.onConfirm.
  const runPurge = async () => {
    const item = purgeTarget;
    if (!item) return;
    requirePin(async () => {
      setPurging(true);
      setActionId(item.id);
      const res = await apiCall(
        `/api/admin/${item.type}/${item.entityId}`,
        "DELETE"
      );
      setActionId(null);
      setPurging(false);
      if (res.success) {
        premiumToast.deleted(
          locale === "ar" ? "تم الحذف النهائي" : "Permanently deleted"
        );
        setPurgeTarget(null);
        setTick((tk) => tk + 1);
      } else {
        premiumToast.error(
          res.error ||
            (locale === "ar" ? "فشل الحذف النهائي" : "Permanent delete failed")
        );
      }
    });
  };

  // ---------- Empty trash (PIN-guarded) ----------
  const handleEmptyTrash = () => {
    if (items.length === 0) {
      premiumToast.info(
        locale === "ar" ? "سلة المحذوفات فارغة بالفعل" : "Trash is already empty"
      );
      return;
    }
    setEmptyOpen(true);
  };

  // Run the empty-trash flow (PIN + batch DELETE) — staged by the
  // `emptyOpen` flag. Called by ConfirmDialog.onConfirm.
  const runEmptyTrash = async () => {
    requirePin(async () => {
      setEmptying(true);
      let success = 0;
      let failed = 0;
      for (const item of items) {
        const res = await apiCall(
          `/api/admin/${item.type}/${item.entityId}`,
          "DELETE"
        );
        if (res.success) success++;
        else failed++;
      }
      setEmptying(false);
      if (failed === 0) {
        premiumToast.success(
          locale === "ar"
            ? `تم إفراغ سلة المحذوفات (${success} عنصر)`
            : `Trash emptied (${success} item${success === 1 ? "" : "s"})`
        );
        setEmptyOpen(false);
      } else {
        premiumToast.warning(
          locale === "ar"
            ? `تم حذف ${success} عنصر، فشل ${failed} عنصر`
            : `Deleted ${success}, failed ${failed}`
        );
      }
      setTick((tk) => tk + 1);
    });
  };

  // All endpoints failed → hard error state
  const hardError = !loading && failedCount === Object.keys(TYPE_META).length;

  return (
    <div className="space-y-6" dir={dir}>
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink flex items-center gap-2">
            <span
              className="w-9 h-9 rounded-xl flex items-center justify-center"
              style={{
                background: "linear-gradient(135deg, #D45D3E, #B04A30)",
                color: "white",
              }}
            >
              <Trash2 className="h-5 w-5" />
            </span>
            {t.trash.title}
          </h1>
          <p className="text-sm text-ink-soft mt-1.5">
            {t.trash.subtitle} — {t.trash.itemCount(items.length)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setTick((tk) => tk + 1)}
            className="w-10 h-10 flex items-center justify-center rounded-xl bg-white border border-brand-100 hover:bg-brand-50 transition"
            aria-label={t.common.refresh}
            title={t.common.refresh}
          >
            <RefreshCw className="h-4 w-4 text-brand-600" />
          </button>
          <button
            onClick={handleEmptyTrash}
            disabled={items.length === 0}
            className="btn-secondary !py-2.5 !px-4 !text-sm disabled:opacity-50"
            style={{ color: "#D45D3E" }}
          >
            <Trash2 className="h-4 w-4" />
            {t.trash.emptyTrash}
          </button>
        </div>
      </div>

      {/* Warning banner */}
      {items.length > 0 && (
        <div
          className="rounded-2xl p-4 flex items-start gap-3 border"
          style={{
            background: "rgba(212, 93, 62, 0.08)",
            borderColor: "rgba(212, 93, 62, 0.2)",
          }}
        >
          <AlertTriangle className="h-5 w-5 text-coral-500 flex-shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-bold text-coral-600 mb-0.5">
              {t.trash.warning}
            </p>
            <p className="text-xs text-ink-soft">{t.trash.warningHint}</p>
          </div>
        </div>
      )}

      {/* Partial-failure notice (some endpoints failed but others OK) */}
      {!loading && !hardError && failedCount > 0 && (
        <div className="rounded-2xl p-3 flex items-start gap-3 border border-gold-200 bg-gold-50">
          <AlertCircle className="h-4 w-4 text-gold-600 flex-shrink-0 mt-0.5" />
          <p className="text-xs text-ink-soft">{t.trash.partialFailed}</p>
        </div>
      )}

      {/* Tabs — horizontal scroll on mobile (so full labels stay tappable),
          full-width grid on desktop */}
      <div className="bg-white rounded-2xl border border-brand-50 shadow-sm p-2">
        <div className="flex gap-1 overflow-x-auto admin-scrollbar sm:grid sm:grid-cols-5 sm:overflow-visible">
          {TABS.map((tab) => (
            <button
              key={tab.val}
              onClick={() => setActiveTab(tab.val)}
              className={cn(
                "flex items-center justify-center gap-1.5 py-2.5 px-3 sm:px-2 rounded-xl text-xs font-semibold transition whitespace-nowrap flex-shrink-0 sm:w-auto",
                activeTab === tab.val
                  ? "bg-gradient-to-l from-coral-400 to-coral-500 text-white shadow-md"
                  : "text-ink-soft hover:bg-cream"
              )}
            >
              <span>{tab.label}</span>
              <span
                className={cn(
                  "px-1.5 py-0.5 rounded-md text-[10px] font-bold",
                  activeTab === tab.val
                    ? "bg-white/20 text-white"
                    : "bg-cream-dark text-ink-soft"
                )}
              >
                {counts[tab.val] || 0}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <SkeletonList count={5} />
      ) : hardError ? (
        <div className="bg-white rounded-2xl border border-brand-50 shadow-sm">
          <ErrorState
            message={t.trash.loadFailed}
            onRetry={() => setTick((tk) => tk + 1)}
          />
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="bg-white rounded-2xl border border-brand-50 shadow-sm">
          <EmptyState
            icon={Trash2}
            title={t.trash.empty}
            message={
              activeTab === "all"
                ? undefined
                : locale === "ar"
                  ? `لا توجد عناصر محذوفة في فئة "${TABS.find(
                      (tb) => tb.val === activeTab
                    )?.label}"`
                  : `No deleted items in "${TABS.find(
                      (tb) => tb.val === activeTab
                    )?.label}"`
            }
          />
        </div>
      ) : (
        <div className="space-y-3">
          {filteredItems.map((item) => (
            <TrashItemRow
              key={item.id}
              item={item}
              busy={actionId === item.id}
              onRestore={() => handleRestore(item)}
              onPermanentDelete={() => handlePermanentDelete(item)}
              t={t}
              locale={locale}
              dir={dir}
            />
          ))}
        </div>
      )}

      {/* Premium confirm — permanent delete a single item */}
      <ConfirmDialog
        open={purgeTarget !== null}
        onClose={() => {
          if (!purging) setPurgeTarget(null);
        }}
        onConfirm={runPurge}
        variant="danger"
        icon="warning"
        loading={purging}
        title={locale === "ar" ? "حذف نهائي" : "Permanently Delete"}
        description={
          purgeTarget ? (
            <span>
              {locale === "ar" ? (
                <>
                  هل أنت متأكد من الحذف النهائي لـ{" "}
                  <strong className="text-ink">
                    &quot;{purgeTarget.name}&quot;
                  </strong>
                  ؟ لا يمكن التراجع عن هذا الإجراء إطلاقاً.
                </>
              ) : (
                <>
                  Are you sure you want to permanently delete{" "}
                  <strong className="text-ink">
                    &quot;{purgeTarget.name}&quot;
                  </strong>
                  ? This action cannot be undone.
                </>
              )}
            </span>
          ) : null
        }
        confirmLabel={locale === "ar" ? "حذف نهائي" : "Permanently delete"}
        cancelLabel={t.common.cancel}
      />

      {/* Premium confirm — empty entire trash */}
      <ConfirmDialog
        open={emptyOpen}
        onClose={() => {
          if (!emptying) setEmptyOpen(false);
        }}
        onConfirm={runEmptyTrash}
        variant="danger"
        icon="warning"
        loading={emptying}
        title={locale === "ar" ? "إفراغ سلة المحذوفات" : "Empty Trash"}
        description={
          <span>
            {locale === "ar" ? (
              <>
                هل أنت متأكد من إفراغ سلة المحذوفات؟ سيتم حذف{" "}
                <strong className="text-ink">{items.length} عنصر</strong>{" "}
                نهائياً ولا يمكن التراجع عن هذا الإجراء.
              </>
            ) : (
              <>
                Empty the trash?{" "}
                <strong className="text-ink">{items.length} item(s)</strong>{" "}
                will be permanently deleted. This cannot be undone.
              </>
            )}
          </span>
        }
        confirmLabel={locale === "ar" ? "إفراغ السلة" : "Empty trash"}
        cancelLabel={t.common.cancel}
      />
    </div>
  );
}

// ============================================================
// Trash Item Row
// ============================================================

function TrashItemRow({
  item,
  busy,
  onRestore,
  onPermanentDelete,
  t,
  locale,
  dir,
}: {
  item: TrashItem;
  busy: boolean;
  onRestore: () => void;
  onPermanentDelete: () => void;
  t: AdminDictionary;
  locale: AdminLocale;
  dir: "rtl" | "ltr";
}) {
  const meta = TYPE_META[item.type];
  const Icon = meta.icon;
  const deletedDate = new Date(item.deletedAt);
  const dateLocale = locale === "ar" ? "ar-EG" : "en-US";

  if (Number.isNaN(deletedDate.getTime())) {
    // Defensive — shouldn't happen since we default to now() in fetcher
    return null;
  }

  return (
    <div className="bg-white rounded-2xl border border-brand-50 shadow-sm overflow-hidden transition-all hover:shadow-md">
      <div className="p-4 md:p-5">
        <div className="flex items-start gap-3 flex-wrap md:flex-nowrap">
          {/* Type icon */}
          <div
            className={cn(
              "w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0",
              meta.color
            )}
          >
            <Icon className="h-5 w-5" />
          </div>

          {/* Main content */}
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap mb-1">
              <h3 className="font-bold text-base text-ink truncate">
                {item.name}
              </h3>
              <span
                className={cn(
                  "px-2 py-0.5 rounded-md text-[10px] font-bold",
                  meta.color
                )}
              >
                {getTypeLabel(item.type, locale)}
              </span>
            </div>
            {item.subtitle && (
              <p className="text-xs text-ink-soft mb-1 truncate">
                {item.subtitle}
              </p>
            )}
            <div
              className="flex items-center gap-1 text-[11px] text-ink-soft"
              dir={dir}
            >
              <Calendar className="h-3 w-3" />
              <span>{t.trash.deletedAt}:</span>
              <span dir="ltr">
                {deletedDate.toLocaleString(dateLocale, {
                  year: "numeric",
                  month: "short",
                  day: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </span>
            </div>
          </div>

          {/* Actions */}
          <div className="flex items-center gap-1.5 flex-shrink-0">
            <button
              onClick={onRestore}
              disabled={busy}
              className="flex items-center gap-1.5 py-2 px-3 rounded-lg bg-brand-50 text-brand-700 hover:bg-brand-100 text-xs font-bold transition disabled:opacity-50"
              title={t.trash.restore}
            >
              {busy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RotateCcw className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">{t.trash.restore}</span>
            </button>
            <button
              onClick={onPermanentDelete}
              disabled={busy}
              className="w-9 h-9 rounded-lg flex items-center justify-center text-coral-500 hover:bg-coral-400/10 transition disabled:opacity-50"
              title={t.trash.permanentDelete}
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
