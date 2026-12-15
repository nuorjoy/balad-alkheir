"use client";

import { useState, useMemo, useRef } from "react";
import { useFetch, apiCall } from "@/lib/admin/use-fetch";
import { Modal } from "@/components/admin/modal";
import { ErrorState, EmptyState } from "@/components/admin/states";
import { SkeletonList } from "@/components/admin/skeleton";
import { StatCard } from "@/components/shared/stat-card";
import { UploadManager } from "@/components/admin/upload-manager";
import { useUploadStore } from "@/lib/admin/upload-store";
import { useAdminLanguage } from "@/lib/admin/admin-language-provider";
import { usePinGuard } from "@/components/admin/pin-dialog";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import type { AdminDictionary, AdminLocale } from "@/lib/admin/i18n";
import { toast } from "sonner";
import { premiumToast } from "@/lib/admin/toast";
import { invalidateMethodCache } from "@/lib/admin/method-translate";
import {
  Plus,
  Landmark,
  Smartphone,
  CreditCard,
  Copy,
  Check,
  Phone,
  Globe,
  Pencil,
  Trash2,
  Loader2,
  Wallet,
  RefreshCw,
  Eye,
  EyeOff,
  Link as LinkIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { normalizeDonationColor, DEFAULT_DONATION_COLOR } from "@/lib/donation-colors";

// ============================================================
// Donation Accounts Management — Premium UI, bilingual
// with Hide/Show (eye) toggle. Hidden accounts = isActive=false,
// visually dimmed (opacity-50) but still visible to admin.
// ============================================================

type DonationType = "BANK" | "WALLET" | "ONLINE";

interface DonationAccount {
  id: string;
  type: DonationType;
  bankName: string | null;
  bankNameEn: string | null;
  walletName: string | null;
  walletNameEn: string | null;
  accountName: string;
  accountNameEn: string | null;
  accountNumber: string | null;
  iban: string | null;
  phoneNumber: string | null;
  onlineProvider: string | null;
  onlineUrl: string | null;
  iconColor: string | null;
  logo: string | null;
  sortOrder: number;
  isActive: boolean;
  isDeleted: boolean;
  createdAt: string;
}

interface DonationListResponse {
  items: DonationAccount[];
  total: number;
  page: number;
  totalPages: number;
}

interface DonationFormPayload {
  type: DonationType;
  bankName: string;
  bankNameEn: string;
  walletName: string;
  walletNameEn: string;
  accountName: string;
  accountNameEn: string;
  accountNumber: string;
  iban: string;
  phoneNumber: string;
  onlineProvider: string;
  onlineUrl: string;
  iconColor: string;
  logo: string;
  sortOrder: number;
  isActive: boolean;
}

function getTypeLabel(type: DonationType, t: AdminDictionary): string {
  if (type === "BANK") return t.donations.bank;
  if (type === "WALLET") return t.donations.wallet;
  return t.donations.onlinePayment;
}

function TypeIcon({
  type,
  className,
}: {
  type: DonationType;
  className?: string;
}) {
  if (type === "BANK") return <Landmark className={className} />;
  if (type === "WALLET") return <Smartphone className={className} />;
  return <CreditCard className={className} />;
}

// (getTypeBg removed — card accents now use normalizeDonationColor
// from @/lib/donation-colors; only valid hex ever reaches the DOM.)

const COLOR_PRESETS = [
  "#1E6B5C",
  "#2D8B6E",
  "#E89947",
  "#D97F3A",
  "#D45D3E",
  "#B04A30",
  "#0A2A24",
  "#5BA892",
];

export default function DonationsPage() {
  const { t, locale, dir } = useAdminLanguage();
  const clearUploads = useUploadStore((s) => s.clearCompleted);
  const isRtl = dir === "rtl";
  const { requirePin } = usePinGuard();

  const [activeTab, setActiveTab] = useState<DonationType>("BANK");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<DonationAccount | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [actionId, setActionId] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [deleteTarget, setDeleteTarget] = useState<DonationAccount | null>(null);
  const [deleting, setDeleting] = useState(false);

  const { data, loading, error, refetch } = useFetch<DonationListResponse>(
    `/api/admin/donations?limit=100&_=${tick}`
  );

  const accounts = data?.items || [];

  const stats = useMemo(() => {
    const total = accounts.length;
    const active = accounts.filter((a) => a.isActive).length;
    const banks = accounts.filter((a) => a.type === "BANK").length;
    const wallets = accounts.filter((a) => a.type === "WALLET").length;
    const online = accounts.filter((a) => a.type === "ONLINE").length;
    return { total, active, banks, wallets, online };
  }, [accounts]);

  const grouped = useMemo(() => {
    return {
      BANK: accounts.filter((a) => a.type === "BANK"),
      WALLET: accounts.filter((a) => a.type === "WALLET"),
      ONLINE: accounts.filter((a) => a.type === "ONLINE"),
    };
  }, [accounts]);

  // Hide/Show toggle — flips isActive; hidden accounts stay visible but dimmed.
  // PIN-guarded because it changes the public visibility of an account.
  const handleToggleActive = (acc: DonationAccount) => {
    requirePin(async () => {
      setActionId(acc.id);
      const res = await apiCall(`/api/admin/donations/${acc.id}`, "PUT", {
        action: "update",
        isActive: !acc.isActive,
      });
      setActionId(null);
      if (res.success) {
        toast.success(
          acc.isActive
            ? locale === "ar"
              ? "تم إخفاء الحساب"
              : "Account hidden"
            : locale === "ar"
              ? "تم إظهار الحساب"
              : "Account shown"
        );
        refetch();
      } else {
        toast.error(res.error || t.common.errorOccurred);
      }
    });
  };

  const handleDelete = (acc: DonationAccount) => {
    setDeleteTarget(acc);
  };

  // Run the destructive flow (PIN + soft-delete API) for the account
  // currently staged in `deleteTarget`. Called by ConfirmDialog.onConfirm.
  const runDelete = async () => {
    const acc = deleteTarget;
    if (!acc) return;
    requirePin(async () => {
      setDeleting(true);
      setActionId(acc.id);
      const res = await apiCall(`/api/admin/donations/${acc.id}`, "PUT", {
        action: "delete",
      });
      setActionId(null);
      setDeleting(false);
      if (res.success) {
        premiumToast.deleted(t.common.deleteSuccess);
        invalidateMethodCache();
        setDeleteTarget(null);
        refetch();
      } else {
        premiumToast.error(res.error || t.common.errorOccurred);
      }
    });
  };

  const openCreate = () => {
    clearUploads();
    setEditing(null);
    setModalOpen(true);
  };

  const openEdit = (acc: DonationAccount) => {
    clearUploads();
    setEditing(acc);
    setModalOpen(true);
  };

  const copyToClipboard = async (text: string, label: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${t.common.copied} — ${label}`);
    } catch {
      toast.error(
        locale === "ar" ? "فشل النسخ" : "Copy failed"
      );
    }
  };

  // Save (create + edit) — PIN-guarded. Includes EVERY form field so
  // nothing is silently dropped (type, bankName, walletName,
  // onlineProvider, accountName, accountNumber, iban, phoneNumber,
  // onlineUrl, iconColor, logo, sortOrder, isActive). Modal closes +
  // uploads reset + list refetches after success.
  const handleSave = (payload: DonationFormPayload) => {
    requirePin(async () => {
      setSubmitting(true);
      if (editing) {
        const res = await apiCall(
          `/api/admin/donations/${editing.id}`,
          "PUT",
          { action: "update", ...payload }
        );
        setSubmitting(false);
        if (res.success) {
          premiumToast.updated(t.common.saveSuccess);
          invalidateMethodCache();
          setModalOpen(false);
          clearUploads();
          refetch();
        } else {
          premiumToast.error(res.error || t.common.errorOccurred);
        }
      } else {
        const res = await apiCall(
          "/api/admin/donations",
          "POST",
          payload
        );
        setSubmitting(false);
        if (res.success) {
          premiumToast.created(t.common.saveSuccess);
          // CACHE FIX: the proof-method label cache (method-translate)
          // must re-read donation accounts after a rename/create/delete,
          // otherwise the proofs inbox shows STALE bank/wallet names
          // for the whole session.
          invalidateMethodCache();
          setModalOpen(false);
          clearUploads();
          refetch();
        } else {
          toast.error(res.error || t.common.errorOccurred);
        }
      }
    });
  };

  const tabs: {
    val: DonationType;
    label: string;
    icon: typeof Landmark;
  }[] = [
    { val: "BANK", label: t.donations.banks, icon: Landmark },
    { val: "WALLET", label: t.donations.wallets, icon: Smartphone },
    { val: "ONLINE", label: t.donations.online, icon: CreditCard },
  ];

  return (
    <div className="space-y-5" dir={dir}>
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink flex items-center gap-2">
            <span
              className="w-9 h-9 rounded-xl flex items-center justify-center"
              style={{
                background: "linear-gradient(135deg, #E89947, #D97F3A)",
                color: "white",
              }}
            >
              <Wallet className="h-5 w-5" />
            </span>
            {t.donations.title}
          </h1>
          <p className="text-sm text-ink-soft mt-1.5">{t.donations.subtitle}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={refetch}
            className="w-10 h-10 flex items-center justify-center rounded-xl bg-white border border-brand-100 hover:bg-brand-50 transition"
            aria-label={t.common.refresh}
            title={t.common.refresh}
          >
            <RefreshCw className="h-4 w-4 text-brand-600" />
          </button>
          <button onClick={openCreate} className="btn-gold !py-2.5 !px-4 !text-sm">
            <Plus className="h-4 w-4" />
            {t.donations.add}
          </button>
        </div>
      </div>

      {/* Stats — unified Premium StatCards (was a local StatPill) */}
      <div className="stat-stagger grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
        <StatCard
          label={t.donations.total}
          value={stats.total}
          icon={<Wallet className="h-4 w-4" />}
          color="brand"
        />
        <StatCard
          label={t.donations.activeCount}
          value={stats.active}
          icon={<Check className="h-4 w-4" />}
          color="green"
        />
        <StatCard
          label={t.donations.banks}
          value={stats.banks}
          icon={<Landmark className="h-4 w-4" />}
          color="brand"
        />
        <StatCard
          label={t.donations.wallets}
          value={stats.wallets}
          icon={<Smartphone className="h-4 w-4" />}
          color="gold"
        />
        <StatCard
          label={t.donations.online}
          value={stats.online}
          icon={<CreditCard className="h-4 w-4" />}
          color="coral"
        />
      </div>

      {/* Tabs */}
      <div className="bg-white rounded-2xl border border-brand-50 shadow-sm p-2">
        <div className="grid grid-cols-3 gap-1">
          {tabs.map((tab) => {
            const count = grouped[tab.val].length;
            return (
              <button
                key={tab.val}
                onClick={() => setActiveTab(tab.val)}
                className={cn(
                  "flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-sm font-semibold transition",
                  activeTab === tab.val
                    ? "bg-gradient-to-l from-brand-500 to-brand-600 text-white shadow-md"
                    : "text-ink-soft hover:bg-brand-50"
                )}
              >
                <TypeIcon type={tab.val} className="h-4 w-4" />
                <span className="hidden sm:inline">{tab.label}</span>
                <span className="sm:hidden">
                  {getTypeLabel(tab.val, t)}
                </span>
                <span
                  className={cn(
                    "px-1.5 py-0.5 rounded-md text-[10px] font-bold",
                    activeTab === tab.val
                      ? "bg-white/20 text-white"
                      : "bg-cream-dark text-ink-soft"
                  )}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <SkeletonList count={4} />
      ) : error ? (
        <div className="bg-white rounded-2xl border border-brand-50 shadow-sm">
          <ErrorState message={error} onRetry={refetch} />
        </div>
      ) : grouped[activeTab].length === 0 ? (
        <div className="bg-white rounded-2xl border border-brand-50 shadow-sm">
          <EmptyState
            icon={
              activeTab === "BANK"
                ? Landmark
                : activeTab === "WALLET"
                  ? Smartphone
                  : CreditCard
            }
            title={
              locale === "ar"
                ? `لا توجد ${tabs.find((tb) => tb.val === activeTab)!.label}`
                : `No ${tabs.find((tb) => tb.val === activeTab)!.label.toLowerCase()}`
            }
            message={
              locale === "ar"
                ? "ابدأ بإضافة حساب جديد"
                : "Start by adding a new account"
            }
            action={
              <button
                onClick={openCreate}
                className="btn-gold !py-2.5 !px-5 !text-sm"
              >
                <Plus className="h-4 w-4" />
                {t.donations.add}
              </button>
            }
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {grouped[activeTab].map((acc) => (
            <DonationCard
              key={acc.id}
              account={acc}
              busy={actionId === acc.id}
              t={t}
              locale={locale}
              isRtl={isRtl}
              onCopy={copyToClipboard}
              onToggleActive={() => handleToggleActive(acc)}
              onEdit={() => openEdit(acc)}
              onDelete={() => handleDelete(acc)}
            />
          ))}
        </div>
      )}

      {/* Add/Edit Modal */}
      {modalOpen && (
        <DonationModal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          editing={editing}
          submitting={submitting}
          t={t}
          locale={locale}
          onSubmit={handleSave}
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
        title={
          locale === "ar" ? "حذف حساب التبرع" : "Delete Donation Account"
        }
        description={
          deleteTarget ? (
            <span>
              {locale === "ar" ? (
                <>
                  هل أنت متأكد من حذف حساب{" "}
                  <strong className="text-ink">
                    &quot;{deleteTarget.accountName}&quot;
                  </strong>
                  ؟ سيتم نقل الحساب إلى سلة المحذوفات ويمكن استرجاعه لاحقاً.
                </>
              ) : (
                <>
                  Are you sure you want to delete account{" "}
                  <strong className="text-ink">
                    &quot;{deleteTarget.accountName}&quot;
                  </strong>
                  ? It will be moved to the trash bin and can be restored
                  later.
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
// Stat Pill
// ============================================================

// ============================================================
// Donation Card — with Hide/Show eye toggle
// ============================================================

function DonationCard({
  account,
  busy,
  t,
  locale,
  isRtl,
  onCopy,
  onToggleActive,
  onEdit,
  onDelete,
}: {
  account: DonationAccount;
  busy: boolean;
  t: AdminDictionary;
  locale: AdminLocale;
  isRtl: boolean;
  onCopy: (text: string, label: string) => void;
  onToggleActive: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const type = account.type;
  const typeLabel = getTypeLabel(type, t);
  // Always-valid accent color: legacy tokens ("brand"/"gold"/"coral")
  // and empty values resolve to the per-type default — an invalid
  // CSS color can never reach the DOM (INVALID_COLOR fix).
  const accent = normalizeDonationColor(account.iconColor, type);

  const title =
    type === "BANK"
      ? account.bankName || typeLabel
      : type === "WALLET"
        ? account.walletName || typeLabel
        : account.onlineProvider || typeLabel;

  // English counterpart of the title — null when the schema has no
  // English column for the active type (ONLINE provider has no EN field).
  const titleEn =
    type === "BANK"
      ? account.bankNameEn
      : type === "WALLET"
        ? account.walletNameEn
        : null;

  // Locale-aware display: show only the current language's name.
  const displayTitle =
    locale === "ar"
      ? title
      : titleEn || title;
  const displayAccountName =
    locale === "ar"
      ? account.accountName
      : account.accountNameEn || account.accountName;

  return (
    <div
      className={cn(
        "bg-white rounded-2xl border shadow-sm overflow-hidden transition-all hover:shadow-lg hover:-translate-y-0.5 relative",
        account.isActive
          ? "border-brand-50"
          : "border-ink-soft/15 opacity-50 hover:opacity-90"
      )}
    >
      {/* Top accent */}
      <div className="h-1.5" style={{ background: accent }} />

      <div className="p-5">
        {/* Header */}
        <div className="flex items-start gap-3 mb-4">
          {account.logo ? (
            <div
              className="w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0 border border-brand-100 overflow-hidden shadow-md"
              style={{ background: accent }}
            >
              <img
                src={account.logo}
                alt={title}
                className="w-full h-full object-contain"
                loading="lazy"
              />
            </div>
          ) : (
            <div
              className="w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0 text-white shadow-md"
              style={{ background: accent }}
            >
              <TypeIcon type={type} className="h-5 w-5" />
            </div>
          )}
          <div className="flex-1 min-w-0">
            <h3 className="font-bold text-base text-ink truncate" title={displayTitle}>
              {displayTitle}
            </h3>
            <p
              className="text-xs text-ink-soft truncate mt-0.5"
              title={displayAccountName}
            >
              {displayAccountName}
            </p>
          </div>

          {/* Hide/Show eye toggle (calls update isActive) */}
          <button
            onClick={onToggleActive}
            disabled={busy}
            className={cn(
              "w-9 h-9 rounded-lg flex items-center justify-center transition disabled:opacity-50",
              account.isActive
                ? "text-brand-600 hover:bg-brand-50"
                : "text-ink-soft hover:bg-cream-dark"
            )}
            title={
              account.isActive ? t.donations.hideAccount : t.donations.showAccount
            }
            aria-label={
              account.isActive ? t.donations.hideAccount : t.donations.showAccount
            }
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : account.isActive ? (
              <Eye className="h-4 w-4" />
            ) : (
              <EyeOff className="h-4 w-4" />
            )}
          </button>
        </div>

        {/* Details */}
        <div className="space-y-2">
          {/* Account number */}
          {account.accountNumber && (
            <CopyRow
              label={t.donations.fields.accountNumber}
              value={account.accountNumber}
              onCopy={() =>
                onCopy(account.accountNumber!, t.donations.fields.accountNumber)
              }
              isRtl={isRtl}
              t={t}
            />
          )}

          {/* IBAN */}
          {account.iban && (
            <CopyRow
              label={t.donations.fields.iban}
              value={account.iban}
              onCopy={() => onCopy(account.iban!, t.donations.fields.iban)}
              mono
              isRtl={isRtl}
              t={t}
            />
          )}

          {/* Phone */}
          {account.phoneNumber && (
            <div className="flex items-center justify-between gap-2 p-2.5 bg-cream rounded-lg">
              <div className="flex items-center gap-2 min-w-0">
                <Phone className="h-3.5 w-3.5 text-brand-500 flex-shrink-0" />
                <span className="text-[11px] text-ink-soft">
                  {t.donations.fields.phoneNumber}
                </span>
              </div>
              <button
                onClick={() =>
                  onCopy(
                    account.phoneNumber!,
                    t.donations.fields.phoneNumber
                  )
                }
                className="text-sm font-bold text-ink hover:text-brand-600 transition truncate max-w-[160px]"
                dir="ltr"
                title={t.common.copy}
              >
                {account.phoneNumber}
              </button>
            </div>
          )}

          {/* Online URL */}
          {account.onlineUrl && (
            <div className="flex items-center justify-between gap-2 p-2.5 bg-cream rounded-lg">
              <div className="flex items-center gap-2 min-w-0">
                {account.onlineUrl.startsWith("http") ? (
                  <Globe className="h-3.5 w-3.5 text-brand-500 flex-shrink-0" />
                ) : (
                  <LinkIcon className="h-3.5 w-3.5 text-brand-500 flex-shrink-0" />
                )}
                <span className="text-[11px] text-ink-soft">
                  {t.donations.fields.onlineUrl}
                </span>
              </div>
              <a
                href={account.onlineUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-bold text-brand-600 hover:underline truncate max-w-[180px]"
                dir="ltr"
              >
                {account.onlineUrl}
              </a>
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="flex items-center justify-between mt-4 pt-3 border-t border-brand-50">
          <span className="text-[10px] text-ink-soft/70 flex items-center gap-1">
            <span
              className={cn(
                "px-1.5 py-0.5 rounded-md font-bold",
                account.isActive
                  ? "bg-green-100 text-green-700"
                  : "bg-cream-dark text-ink-soft"
              )}
            >
              {typeLabel}
            </span>
            • {t.donations.fields.sortOrder}: {account.sortOrder}
          </span>
          <div className="flex items-center gap-1">
            <button
              onClick={onEdit}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-brand-600 hover:bg-brand-50 transition"
              title={t.common.edit}
            >
              <Pencil className="h-4 w-4" />
            </button>
            <button
              onClick={onDelete}
              disabled={busy}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-coral-500 hover:bg-coral-400/10 transition disabled:opacity-50"
              title={t.common.delete}
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Trash2 className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function CopyRow({
  label,
  value,
  onCopy,
  mono,
  isRtl,
  t,
}: {
  label: string;
  value: string;
  onCopy: () => void;
  mono?: boolean;
  isRtl: boolean;
  t: AdminDictionary;
}) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleCopy = () => {
    onCopy();
    setCopied(true);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="flex items-center justify-between gap-2 p-2.5 bg-cream rounded-lg">
      <div className="flex items-center gap-2 min-w-0">
        <span className="text-[11px] text-ink-soft whitespace-nowrap">
          {label}
        </span>
      </div>
      <div className="flex items-center gap-1.5 min-w-0">
        <span
          className={cn(
            "text-sm font-bold text-ink truncate",
            mono && "font-mono tracking-tight"
          )}
          dir="ltr"
        >
          {value}
        </span>
        <button
          onClick={handleCopy}
          className={cn(
            "copy-btn !w-7 !h-7 !min-w-[28px] transition",
            copied && "copied",
            isRtl && "rtl-flip"
          )}
          aria-label={`${t.common.copy} ${label}`}
        >
          {copied ? (
            <Check className="h-3.5 w-3.5" />
          ) : (
            <Copy className="h-3.5 w-3.5" />
          )}
        </button>
      </div>
    </div>
  );
}

// ============================================================
// Add/Edit Modal
// ============================================================

function DonationModal({
  open,
  onClose,
  editing,
  submitting,
  t,
  locale,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  editing: DonationAccount | null;
  submitting: boolean;
  t: AdminDictionary;
  locale: AdminLocale;
  onSubmit: (payload: DonationFormPayload) => void;
}) {
  // Lazy init from editing prop — no useEffect
  const [formData, setFormData] = useState<DonationFormPayload>({
    type: editing?.type || "BANK",
    bankName: editing?.bankName || "",
    bankNameEn: editing?.bankNameEn || "",
    walletName: editing?.walletName || "",
    walletNameEn: editing?.walletNameEn || "",
    onlineProvider: editing?.onlineProvider || "",
    accountName: editing?.accountName || "",
    accountNameEn: editing?.accountNameEn || "",
    accountNumber: editing?.accountNumber || "",
    iban: editing?.iban || "",
    phoneNumber: editing?.phoneNumber || "",
    onlineUrl: editing?.onlineUrl || "",
    // INVALID_COLOR fix: the form always starts from a VALID hex —
    // legacy tokens ("brand"/"gold"/"coral") and empty values load
    // as the per-type default so the admin sees the real color.
    iconColor: normalizeDonationColor(
      editing?.iconColor,
      editing?.type || "BANK"
    ),
    logo: editing?.logo || "",
    sortOrder: editing?.sortOrder ?? 0,
    isActive: editing?.isActive ?? true,
  });

  // Per-type default color — recomputed live so switching the type
  // card while "Default" is selected updates the visible swatch.
  const typeDefaultColor =
    DEFAULT_DONATION_COLOR[formData.type] || DEFAULT_DONATION_COLOR.BANK;

  const setField = <K extends keyof DonationFormPayload>(
    key: K,
    value: DonationFormPayload[K]
  ) => {
    setFormData((prev) => ({ ...prev, [key]: value }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    // STRICT REQUIRED FIELDS — bilingual completeness: every value an
    // English-speaking donor reads must exist (account name, bank/
    // wallet name per type), in BOTH languages.
    const missing: string[] = [];
    if (!formData.accountName.trim()) missing.push(t.donations.fields.accountName);
    if (!formData.accountNameEn.trim()) missing.push(t.donations.fields.accountNameEn);
    if (formData.type === "BANK" && !formData.bankName.trim())
      missing.push(t.donations.fields.bankName);
    if (formData.type === "BANK" && !formData.bankNameEn.trim())
      missing.push(t.donations.fields.bankNameEn);
    if (formData.type === "WALLET" && !formData.walletName.trim())
      missing.push(t.donations.fields.walletName);
    if (formData.type === "WALLET" && !formData.walletNameEn.trim())
      missing.push(t.donations.fields.walletNameEn);
    if (formData.type === "ONLINE" && !formData.onlineProvider.trim())
      missing.push(t.donations.fields.onlineProvider);
    if (missing.length > 0) {
      toast.error(`${t.common.missingFields}: ${missing.join(" • ")}`, {
        description: t.common.requiredFields,
      });
      return;
    }
    onSubmit({
      ...formData,
      bankName: formData.bankName.trim(),
      bankNameEn: formData.bankNameEn.trim(),
      walletName: formData.walletName.trim(),
      walletNameEn: formData.walletNameEn.trim(),
      accountName: formData.accountName.trim(),
      accountNameEn: formData.accountNameEn.trim(),
      accountNumber: formData.accountNumber.trim(),
      iban: formData.iban.trim(),
      phoneNumber: formData.phoneNumber.trim(),
      onlineProvider: formData.onlineProvider.trim(),
      onlineUrl: formData.onlineUrl.trim(),
      iconColor: formData.iconColor.trim(),
      logo: formData.logo.trim(),
      sortOrder: Number(formData.sortOrder) || 0,
    });
  };

  const typeOptions: {
    val: DonationType;
    label: string;
  }[] = [
    { val: "BANK", label: t.donations.bank },
    { val: "WALLET", label: t.donations.wallet },
    {
      val: "ONLINE",
      label: t.donations.onlinePayment,
    },
  ];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? t.donations.edit : t.donations.add}
      size="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Type selector (3 icon cards) */}
        <div>
          <label className="block text-xs font-semibold text-ink-soft mb-1.5">
            {t.donations.fields.type} <span className="text-coral-500">*</span>
          </label>
          <div className="grid grid-cols-3 gap-2">
            {typeOptions.map((opt) => {
              const selected = formData.type === opt.val;
              return (
                <button
                  key={opt.val}
                  type="button"
                  onClick={() => setField("type", opt.val)}
                  className={cn(
                    "flex flex-col items-center gap-1.5 py-3 px-2 rounded-xl border-2 transition",
                    selected
                      ? "border-brand-500 bg-brand-50 text-brand-700"
                      : "border-brand-50 bg-cream text-ink-soft hover:border-brand-200"
                  )}
                >
                  <TypeIcon type={opt.val} className="h-5 w-5" />
                  <span className="text-[11px] font-semibold">
                    {opt.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Conditional name field — bilingual (Arabic + English) pairs */}
        {formData.type === "BANK" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Arabic bank name (required) */}
            <div>
              <label className="block text-xs font-semibold text-ink-soft mb-1.5">
                {t.donations.fields.bankName}{" "}
                <span className="text-coral-500">*</span>
                <span className="ms-1 inline-flex items-center text-[10px] font-medium px-1.5 py-0.5 rounded bg-brand-50 text-brand-700 align-middle">
                  {t.donations.fields.arabicBadge}
                </span>
              </label>
              <input
                type="text"
                value={formData.bankName}
                onChange={(e) => setField("bankName", e.target.value)}
                placeholder={
                  locale === "ar" ? "مثال: بنك الخرطوم" : "e.g. بنك الخرطوم"
                }
                className="form-input !py-2.5 !text-sm"
                dir="rtl"
                maxLength={200}
              />
            </div>
            {/* English bank name — REQUIRED (bilingual) */}
            <div>
              <label className="block text-xs font-semibold text-ink-soft mb-1.5">
                {t.donations.fields.bankNameEn} <span className="text-coral-500">*</span>
                <span className="ms-1 inline-flex items-center text-[10px] font-medium px-1.5 py-0.5 rounded bg-gold-50 text-gold-700 align-middle">
                  {t.donations.fields.englishBadge}
                </span>
                <span className="text-[10px] text-ink-soft/70 font-normal ms-1">
                  ({t.donations.fields.optional})
                </span>
              </label>
              <input
                type="text"
                required
                value={formData.bankNameEn}
                onChange={(e) => setField("bankNameEn", e.target.value)}
                placeholder="e.g. Bank of Khartoum"
                className="form-input !py-2.5 !text-sm"
                dir="ltr"
                maxLength={200}
              />
            </div>
          </div>
        )}
        {formData.type === "WALLET" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Arabic wallet name (required) */}
            <div>
              <label className="block text-xs font-semibold text-ink-soft mb-1.5">
                {t.donations.fields.walletName}{" "}
                <span className="text-coral-500">*</span>
                <span className="ms-1 inline-flex items-center text-[10px] font-medium px-1.5 py-0.5 rounded bg-brand-50 text-brand-700 align-middle">
                  {t.donations.fields.arabicBadge}
                </span>
              </label>
              <input
                type="text"
                value={formData.walletName}
                onChange={(e) => setField("walletName", e.target.value)}
                placeholder={
                  locale === "ar" ? "مثال: زين كاش" : "e.g. زين كاش"
                }
                className="form-input !py-2.5 !text-sm"
                dir="rtl"
                maxLength={200}
              />
            </div>
            {/* English wallet name — REQUIRED (bilingual) */}
            <div>
              <label className="block text-xs font-semibold text-ink-soft mb-1.5">
                {t.donations.fields.walletNameEn} <span className="text-coral-500">*</span>
                <span className="ms-1 inline-flex items-center text-[10px] font-medium px-1.5 py-0.5 rounded bg-gold-50 text-gold-700 align-middle">
                  {t.donations.fields.englishBadge}
                </span>
                <span className="text-[10px] text-ink-soft/70 font-normal ms-1">
                  ({t.donations.fields.optional})
                </span>
              </label>
              <input
                type="text"
                required
                value={formData.walletNameEn}
                onChange={(e) => setField("walletNameEn", e.target.value)}
                placeholder="e.g. Zain Cash"
                className="form-input !py-2.5 !text-sm"
                dir="ltr"
                maxLength={200}
              />
            </div>
          </div>
        )}
        {formData.type === "ONLINE" && (
          <div>
            <label className="block text-xs font-semibold text-ink-soft mb-1.5">
              {t.donations.fields.onlineProvider}{" "}
              <span className="text-coral-500">*</span>
            </label>
            <input
              type="text"
              value={formData.onlineProvider}
              onChange={(e) => setField("onlineProvider", e.target.value)}
              placeholder="e.g. PayPal / Stripe"
              className="form-input !py-2.5 !text-sm"
              dir="ltr"
              maxLength={100}
            />
          </div>
        )}

        {/* Account name — bilingual pair (Arabic required + English optional) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* Arabic account name (required) */}
          <div>
            <label className="block text-xs font-semibold text-ink-soft mb-1.5">
              {t.donations.fields.accountName}{" "}
              <span className="text-coral-500">*</span>
              <span className="ms-1 inline-flex items-center text-[10px] font-medium px-1.5 py-0.5 rounded bg-brand-50 text-brand-700 align-middle">
                {t.donations.fields.arabicBadge}
              </span>
            </label>
            <input
              type="text"
              value={formData.accountName}
              onChange={(e) => setField("accountName", e.target.value)}
              placeholder={
                locale === "ar"
                  ? "الاسم كما هو في الحساب"
                  : "Account holder name (Arabic)"
              }
              className="form-input !py-2.5 !text-sm"
              dir="rtl"
              maxLength={200}
            />
          </div>
          {/* English account name — REQUIRED (bilingual) */}
          <div>
            <label className="block text-xs font-semibold text-ink-soft mb-1.5">
              {t.donations.fields.accountNameEn} <span className="text-coral-500">*</span>
              <span className="ms-1 inline-flex items-center text-[10px] font-medium px-1.5 py-0.5 rounded bg-gold-50 text-gold-700 align-middle">
                {t.donations.fields.englishBadge}
              </span>
              <span className="text-[10px] text-ink-soft/70 font-normal ms-1">
                ({t.donations.fields.optional})
              </span>
            </label>
            <input
              type="text"
              required
              value={formData.accountNameEn}
              onChange={(e) => setField("accountNameEn", e.target.value)}
              placeholder="Name as registered on the account"
              className="form-input !py-2.5 !text-sm"
              dir="ltr"
              maxLength={200}
            />
          </div>
        </div>

        {/* Account number + IBAN */}
        {formData.type !== "ONLINE" && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink-soft mb-1.5">
                {t.donations.fields.accountNumber}
              </label>
              <input
                type="text"
                value={formData.accountNumber}
                onChange={(e) => setField("accountNumber", e.target.value)}
                placeholder="0000 0000 0000"
                className="form-input !py-2.5 !text-sm"
                dir="ltr"
                maxLength={100}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-soft mb-1.5">
                {t.donations.fields.iban}
              </label>
              <input
                type="text"
                value={formData.iban}
                onChange={(e) => setField("iban", e.target.value)}
                placeholder="SD00 0000 0000..."
                className="form-input !py-2.5 !text-sm font-mono"
                dir="ltr"
                maxLength={100}
              />
            </div>
          </div>
        )}

        {/* Phone (for wallet + bank) */}
        {(formData.type === "WALLET" || formData.type === "BANK") && (
          <div>
            <label className="block text-xs font-semibold text-ink-soft mb-1.5">
              {t.donations.fields.phoneNumber}
            </label>
            <input
              type="tel"
              value={formData.phoneNumber}
              onChange={(e) => setField("phoneNumber", e.target.value)}
              placeholder="+249..."
              className="form-input !py-2.5 !text-sm"
              dir="ltr"
              maxLength={50}
            />
          </div>
        )}

        {/* Online URL */}
        {formData.type === "ONLINE" && (
          <div>
            <label className="block text-xs font-semibold text-ink-soft mb-1.5">
              {t.donations.fields.onlineUrl}
            </label>
            <input
              type="url"
              value={formData.onlineUrl}
              onChange={(e) => setField("onlineUrl", e.target.value)}
              placeholder="https://paypal.me/..."
              className="form-input !py-2.5 !text-sm"
              dir="ltr"
              maxLength={500}
            />
          </div>
        )}

        {/* Icon color */}
        <div>
          <label className="block text-xs font-semibold text-ink-soft mb-1.5">
            {t.donations.fields.iconColor}
          </label>
          <div className="flex items-center gap-2 flex-wrap">
            {COLOR_PRESETS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setField("iconColor", c)}
                className={cn(
                  "w-8 h-8 rounded-lg transition",
                  formData.iconColor === c
                    ? "ring-2 ring-offset-2 ring-brand-500 scale-110"
                    : "hover:scale-110"
                )}
                style={{ backgroundColor: c }}
                aria-label={`color ${c}`}
              />
            ))}
            <button
              type="button"
              onClick={() => setField("iconColor", typeDefaultColor)}
              className={cn(
                "text-[11px] px-2 py-1.5 rounded-lg border flex items-center gap-1.5 transition",
                formData.iconColor === typeDefaultColor
                  ? "border-brand-500 bg-brand-50 text-brand-700"
                  : "border-brand-100 text-ink-soft hover:border-brand-300"
              )}
            >
              <span
                className="w-3 h-3 rounded-sm inline-block"
                style={{ backgroundColor: typeDefaultColor }}
              />
              {locale === "ar" ? "افتراضي" : "Default"}
            </button>
            <span className="text-[10px] text-ink-soft/60 ms-1">
              {locale === "ar"
                ? "إذا لم تختر لوناً يُحدَّد اللون الافتراضي تلقائياً"
                : "Leave unset and the default color is applied automatically"}
            </span>
          </div>
        </div>

        {/* Logo upload (optional) — replaces the default type icon in cards */}
        <div>
          <label className="block text-xs font-semibold text-ink-soft mb-1.5">
            {t.donations.fields.logo}
            <span className="text-[10px] text-ink-soft/70 font-normal ms-1">
              ({t.common.optional})
            </span>
          </label>
          <UploadManager
            category="image"
            accept="image/*"
            maxSize={5 * 1024 * 1024}
            title={
              locale === "ar"
                ? "رفع شعار البنك/المحفظة"
                : "Upload bank / wallet logo"
            }
            onCompleted={(item) => {
              if (item.result) setField("logo", item.result);
            }}
            multiple={false}
          />
          {formData.logo && (
            <div className="mt-2 flex items-center gap-3 p-2.5 bg-cream rounded-lg">
              <div className="w-10 h-10 rounded-lg bg-white border border-brand-100 overflow-hidden flex items-center justify-center flex-shrink-0">
                <img
                  src={formData.logo}
                  alt={t.donations.fields.logo}
                  className="w-full h-full object-contain"
                  loading="lazy"
                />
              </div>
              <div
                className="text-xs text-brand-600 truncate flex-1"
                dir="ltr"
                title={formData.logo}
              >
                {formData.logo}
              </div>
              <button
                type="button"
                onClick={() => setField("logo", "")}
                className="text-xs text-coral-500 hover:text-coral-600 font-semibold"
              >
                {locale === "ar" ? "إزالة" : "Remove"}
              </button>
            </div>
          )}
        </div>

        {/* Sort order + active */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-ink-soft mb-1.5">
              {t.donations.fields.sortOrder}
            </label>
            <input
              type="number"
              value={formData.sortOrder}
              onChange={(e) =>
                setField("sortOrder", Number(e.target.value))
              }
              min={0}
              max={9999}
              className="form-input !py-2.5 !text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink-soft mb-1.5">
              {t.donations.fields.isActive}
            </label>
            <button
              type="button"
              onClick={() => setField("isActive", !formData.isActive)}
              className={cn(
                "w-full flex items-center justify-between gap-2 py-2.5 px-3 rounded-xl border-2 transition",
                formData.isActive
                  ? "border-green-500 bg-green-50 text-green-700"
                  : "border-brand-50 bg-cream text-ink-soft"
              )}
            >
              <span className="text-sm font-semibold flex items-center gap-1.5">
                {formData.isActive ? (
                  <Eye className="h-4 w-4" />
                ) : (
                  <EyeOff className="h-4 w-4" />
                )}
                {formData.isActive ? t.common.active : t.common.inactive}
              </span>
              <span
                className={cn(
                  "w-10 h-5 rounded-full relative transition",
                  formData.isActive ? "bg-green-500" : "bg-ink-soft/30"
                )}
              >
                <span
                  className={cn(
                    "absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all shadow",
                    formData.isActive
                      ? "ltr:left-[22px] rtl:right-[22px]"
                      : "ltr:left-0.5 rtl:right-0.5"
                  )}
                />
              </span>
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 pt-3 border-t border-brand-100">
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary !py-2.5 !px-5 !text-sm"
          >
            {t.common.cancel}
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="btn-primary !py-2.5 !px-5 !text-sm disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                {t.common.loading}
              </>
            ) : editing ? (
              t.common.save
            ) : (
              t.common.add
            )}
          </button>
        </div>
      </form>
    </Modal>
  );
}
