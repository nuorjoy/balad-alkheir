"use client";

import { useMemo, useState } from "react";
import {
  Building2,
  MapPin,
  Plus,
  Pencil,
  Trash2,
  RotateCcw,
  Eye,
  EyeOff,
  RefreshCw,
  Loader2,
  Crown,
  Star,
  Save,
  Globe,
  MapPinned,
} from "lucide-react";
import { useFetch, apiCall } from "@/lib/admin/use-fetch";
import { Modal } from "@/components/admin/modal";
import { ErrorState, EmptyState } from "@/components/admin/states";
import { useAdminLanguage } from "@/lib/admin/admin-language-provider";
import { usePinGuard } from "@/components/admin/pin-dialog";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { premiumToast } from "@/lib/admin/toast";
import { StatCard, StatsGrid } from "@/components/shared/stat-card";
import { cn } from "@/lib/utils";

// ============================================================
// Offices & Branches — manage the headquarters + branch offices
// shown in the site contact section ("مكاتبنا") and the about
// page. Bilingual state/locality, ONE headquarters (the API
// atomically demotes the previous HQ), display order, active
// toggle, soft-delete + restore + PIN-guarded hard delete.
//
// The public /api/offices payload is cache-evicted by every
// mutation here, so edits appear on the live site instantly.
// ============================================================

interface OfficeRow {
  id: string;
  label: string | null;
  labelEn: string | null;
  state: string;
  stateEn: string | null;
  locality: string | null;
  localityEn: string | null;
  isHeadquarters: boolean;
  sortOrder: number;
  isActive: boolean;
  isDeleted: boolean;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

// Sudan states — AR||EN preset pairs (label without "ولاية"
// prefix, matching the site's address style: "شمال دارفور").
const SUDAN_STATES: ReadonlyArray<{ ar: string; en: string }> = [
  { ar: "الخرطوم", en: "Khartoum" },
  { ar: "الجزيرة", en: "Gezira" },
  { ar: "نهر النيل", en: "River Nile" },
  { ar: "الشمالية", en: "Northern" },
  { ar: "كسلا", en: "Kassala" },
  { ar: "القضارف", en: "Gedaref" },
  { ar: "البحر الأحمر", en: "Red Sea" },
  { ar: "سنار", en: "Sennar" },
  { ar: "النيل الأبيض", en: "White Nile" },
  { ar: "النيل الأزرق", en: "Blue Nile" },
  { ar: "شمال كردفان", en: "North Kordofan" },
  { ar: "جنوب كردفان", en: "South Kordofan" },
  { ar: "غرب كردفان", en: "West Kordofan" },
  { ar: "شمال دارفور", en: "North Darfur" },
  { ar: "جنوب دارفور", en: "South Darfur" },
  { ar: "غرب دارفور", en: "West Darfur" },
  { ar: "وسط دارفور", en: "Central Darfur" },
  { ar: "شرق دارفور", en: "East Darfur" },
];

function stateValueOf(state: string, stateEn: string): string {
  const s = state.trim();
  const se = stateEn.trim();
  const hit = SUDAN_STATES.find((p) => p.ar === s && p.en === se);
  return hit ? `${hit.ar}||${hit.en}` : "custom";
}

function officeAddressLocalized(
  o: OfficeRow,
  locale: "ar" | "en"
): string {
  const state = locale === "en" && o.stateEn ? o.stateEn : o.state;
  const locality =
    (locale === "en" ? o.localityEn || o.locality : o.locality) || "";
  return locality && state ? `${state} - ${locality}` : locality || state;
}

export default function OfficesPage() {
  const { t, locale } = useAdminLanguage();
  const { requirePin } = usePinGuard();
  const [view, setView] = useState<"live" | "trash">("live");

  const { data, loading, error, refetch } = useFetch<{
    offices: OfficeRow[];
    deletedCount?: number;
  }>(`/api/admin/offices?view=${view}`);

  // ---------- modal state ----------
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<OfficeRow | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // ---------- delete / purge / toggle state ----------
  const [deleteTarget, setDeleteTarget] = useState<OfficeRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [purgeTarget, setPurgeTarget] = useState<OfficeRow | null>(null);
  const [purging, setPurging] = useState(false);
  const [actionId, setActionId] = useState<string | null>(null);

  const offices = useMemo(() => data?.offices ?? [], [data]);

  // REAL deleted count (user round 9): the "المحذوفة" badge is
  // the live number of soft-deleted offices returned by the API
  // (db.office.count where isDeleted) — it updates after every
  // delete / restore / purge via the shared refetch, replacing
  // the previous constant "2" placeholder.
  const deletedCount = data?.deletedCount ?? 0;

  // Stats are view-aware: the API already scopes rows to the active
  // view (live → non-deleted, trash → deleted), so counting the
  // loaded rows directly gives truthful numbers in BOTH views (the
  // previous !isDeleted filter always showed 0/0/0 in the trash
  // view — a misleading "everything is gone" signal).
  const stats = useMemo(
    () => ({
      total: offices.length,
      active: offices.filter((o) => o.isActive).length,
      states: new Set(offices.map((o) => o.state)).size,
    }),
    [offices]
  );

  // ---------- mutations ----------

  /**
   * Extract a field-aware message from a 422/400 Zod validation
   * response (`details: [{ path, message }]`) instead of surfacing
   * the raw English "Validation failed" string — the admin sees
   * WHICH field failed and why, in the panel language.
   */
  const mutationError = (
    res: { success: boolean; data?: unknown; error?: string }
  ): string => {
    const details = (res.data as { details?: { path?: string[]; message?: string }[] } | undefined)
      ?.details;
    if (Array.isArray(details) && details.length > 0) {
      const first = details[0];
      const field = first.path?.join(".") ?? "";
      return `${t.common.validationFailed}${field ? ` — ${field}` : ""}${
        first.message ? `: ${first.message}` : ""
      }`;
    }
    return res.error || t.common.errorOccurred;
  };

  const runSave = async (payload: Record<string, unknown>) => {
    setSubmitting(true);
    try {
      const res = editing
        ? await apiCall(`/api/admin/offices/${editing.id}`, "PATCH", payload, { locale })
        : await apiCall("/api/admin/offices", "POST", payload, { locale });
      if (res.success) {
        premiumToast.success(t.offices.saved);
        setModalOpen(false);
        refetch();
      } else {
        premiumToast.error(mutationError(res));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const runToggleActive = async (o: OfficeRow) => {
    setActionId(o.id);
    try {
      const res = await apiCall(
        `/api/admin/offices/${o.id}`,
        "PATCH",
        { isActive: !o.isActive },
        { locale }
      );
      if (res.success) refetch();
      else premiumToast.error(mutationError(res));
    } finally {
      setActionId(null);
    }
  };

  const runDelete = async (o: OfficeRow) => {
    // Destructive → re-verified PIN (same guard as other deletes).
    requirePin(async () => {
      setDeleting(true);
      setActionId(o.id);
      try {
        const res = await apiCall(`/api/admin/offices/${o.id}`, "DELETE", undefined, {
          locale,
        });
        if (res.success) {
          premiumToast.deleted(t.common.deleteSuccess);
          setDeleteTarget(null);
          refetch();
        } else {
          premiumToast.error(mutationError(res));
        }
      } finally {
        setDeleting(false);
        setActionId(null);
      }
    });
  };

  const runPurge = async (o: OfficeRow) => {
    requirePin(async () => {
      setPurging(true);
      setActionId(o.id);
      try {
        const res = await apiCall(
          `/api/admin/offices/${o.id}?hard=true`,
          "DELETE",
          undefined,
          { locale }
        );
        if (res.success) {
          premiumToast.deleted(t.common.deleteSuccess);
          setPurgeTarget(null);
          refetch();
        } else {
          premiumToast.error(mutationError(res));
        }
      } finally {
        setPurging(false);
        setActionId(null);
      }
    });
  };

  const runRestore = async (o: OfficeRow) => {
    setActionId(o.id);
    try {
      const res = await apiCall(`/api/admin/offices/${o.id}`, "PUT", undefined, {
        locale,
      });
      if (res.success) {
        premiumToast.success(t.offices.restoreSuccess);
        refetch();
      } else {
        premiumToast.error(mutationError(res));
      }
    } finally {
      setActionId(null);
    }
  };

  const openCreate = () => {
    setEditing(null);
    setModalOpen(true);
  };

  const openEdit = (o: OfficeRow) => {
    setEditing(o);
    setModalOpen(true);
  };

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
              <Building2 className="h-5 w-5" />
            </span>
            {t.offices.title}
          </h1>
          <p className="text-sm text-ink-soft mt-1.5">{t.offices.subtitle}</p>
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
          {view === "live" && (
            <button onClick={openCreate} className="btn-primary !py-2.5 !px-4 !text-sm">
              <Plus className="h-4 w-4" />
              {t.offices.add}
            </button>
          )}
        </div>
      </div>

      {/* Stats band */}
      <StatsGrid cols={3}>
        {loading ? (
          Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className="skeleton-box rounded-2xl border border-brand-50 h-[104px]"
              aria-hidden
            />
          ))
        ) : (
          <>
            <StatCard
              label={view === "trash" ? t.offices.viewTrash : t.offices.statTotal}
              value={stats.total}
              icon={view === "trash" ? Trash2 : Building2}
              color={view === "trash" ? "coral" : "brand"}
            />
            <StatCard
              label={t.offices.statActive}
              value={stats.active}
              icon={Eye}
              color="green"
            />
            <StatCard
              label={t.offices.statStates}
              value={stats.states}
              icon={MapPinned}
              color="gold"
            />
          </>
        )}
      </StatsGrid>

      {/* View toggle: Offices | Deleted */}
      <div className="flex items-center gap-2">
        <div className="inline-flex bg-cream rounded-xl p-1 gap-1">
          <button
            onClick={() => setView("live")}
            className={cn(
              "px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5",
              view === "live"
                ? "bg-white text-brand-700 shadow-sm"
                : "text-ink-soft hover:text-ink"
            )}
          >
            <Building2 className="h-3.5 w-3.5" />
            {t.offices.viewOffices}
          </button>
          <button
            onClick={() => setView("trash")}
            className={cn(
              "px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5",
              view === "trash"
                ? "bg-white text-coral-600 shadow-sm"
                : "text-ink-soft hover:text-ink"
            )}
          >
            <Trash2 className="h-3.5 w-3.5" />
            {t.offices.viewTrash}
            {view !== "trash" && (
              /* LIVE deleted count (user round 9): real DB figure —
                 rises on soft-delete, falls on restore/purge. */
              <span
                className="text-[10px] font-bold bg-coral-400/15 text-coral-600 rounded-full px-1.5 min-w-4 tabular-nums"
                title={t.offices.deletedBadgeHint}
              >
                {deletedCount}
              </span>
            )}
          </button>
        </div>
        <p className="text-[10px] text-ink-soft/70 flex items-center gap-1.5">
          <Globe className="h-3 w-3 text-brand-500 flex-shrink-0" />
          {t.offices.liveNote}
        </p>
      </div>

      {/* Content */}
      {loading ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className="skeleton-box rounded-2xl border border-brand-50 h-[110px]"
              aria-hidden
            />
          ))}
        </div>
      ) : error ? (
        <ErrorState message={error} onRetry={refetch} />
      ) : offices.length === 0 ? (
        <EmptyState
          icon={view === "live" ? Building2 : Trash2}
          title={view === "live" ? t.offices.noOffices : t.offices.noTrash}
          message={view === "live" ? t.offices.subtitle : undefined}
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {offices.map((o) => (
            <OfficeCard
              key={o.id}
              office={o}
              locale={locale}
              busy={actionId === o.id}
              trash={view === "trash"}
              onEdit={() => openEdit(o)}
              onToggle={() => runToggleActive(o)}
              onDelete={() => setDeleteTarget(o)}
              onRestore={() => runRestore(o)}
              onPurge={() => setPurgeTarget(o)}
            />
          ))}
        </div>
      )}

      {/* Create / edit modal */}
      {modalOpen && (
        <OfficeModal
          open={modalOpen}
          editing={editing}
          onClose={() => setModalOpen(false)}
          onSubmit={runSave}
          submitting={submitting}
        />
      )}

      {/* Soft-delete confirm */}
      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) void runDelete(deleteTarget);
        }}
        title={t.offices.deleteTitle}
        description={`${deleteTarget ? officeAddressLocalized(deleteTarget, locale) : ""} — ${t.offices.deleteDesc}`}
        confirmLabel={t.common.delete}
        cancelLabel={t.common.cancel}
        variant="danger"
        icon="trash"
        loading={deleting}
      />

      {/* Hard-delete confirm */}
      <ConfirmDialog
        open={!!purgeTarget}
        onClose={() => setPurgeTarget(null)}
        onConfirm={() => {
          if (purgeTarget) void runPurge(purgeTarget);
        }}
        title={t.offices.purgeTitle}
        description={`${purgeTarget ? officeAddressLocalized(purgeTarget, locale) : ""} — ${t.offices.purgeDesc}`}
        confirmLabel={t.offices.purgeTitle}
        cancelLabel={t.common.cancel}
        variant="danger"
        icon="warning"
        loading={purging}
      />
    </div>
  );
}

// ============================================================
// OfficeCard — one office in the grid
// ============================================================
function OfficeCard({
  office,
  locale,
  busy,
  trash,
  onEdit,
  onToggle,
  onDelete,
  onRestore,
  onPurge,
}: {
  office: OfficeRow;
  locale: "ar" | "en";
  busy: boolean;
  trash: boolean;
  onEdit: () => void;
  onToggle: () => void;
  onDelete: () => void;
  onRestore: () => void;
  onPurge: () => void;
}) {
  const { t } = useAdminLanguage();
  const isHQ = office.isHeadquarters;

  return (
    <div
      className={cn(
        "group relative bg-white rounded-2xl border p-4 shadow-sm transition-all hover:shadow-lg",
        isHQ
          ? "border-gold-300/80 shadow-[0_2px_14px_-6px_rgba(201,150,46,0.5)]"
          : "border-brand-50 hover:border-brand-200"
      )}
    >
      <div className="flex items-start gap-3">
        {/* Icon medallion */}
        <div
          className={cn(
            "w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 text-white shadow-md",
            isHQ
              ? "bg-gradient-to-br from-gold-400 to-gold-500 shadow-gold-600/30"
              : office.isActive
                ? "bg-gradient-to-br from-[#2D8B6E] to-[#1E6B5C] shadow-brand-600/30"
                : "bg-gradient-to-br from-slate-300 to-slate-400 shadow-slate-400/30"
          )}
        >
          {isHQ ? <MapPin className="h-5 w-5" /> : <Building2 className="h-5 w-5" />}
        </div>

        {/* Info */}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="font-bold text-ink text-sm truncate">
              {office.label || office.labelEn
                ? locale === "ar"
                  ? office.label || office.labelEn
                  : office.labelEn || office.label
                : isHQ
                  ? t.offices.headquartersBadge
                  : locale === "ar"
                    ? "مكتب فرعي"
                    : "Branch office"}
            </span>
            {isHQ && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-gold-700 bg-gold-50 border border-gold-200 rounded-full px-2 py-0.5">
                <Crown className="h-3 w-3" />
                {t.offices.headquartersBadge}
              </span>
            )}
            {!office.isActive && !trash && (
              <span className="text-[10px] font-bold text-ink-soft bg-cream border border-brand-100 rounded-full px-2 py-0.5">
                {t.offices.inactive}
              </span>
            )}
          </div>
          <div className="text-ink-soft text-sm mt-1 truncate">
            {officeAddressLocalized(office, locale)}
          </div>
          <div className="text-[10px] text-ink-soft/70 mt-1 flex items-center gap-2 tabular-nums">
            <span>
              {t.offices.order}: {office.sortOrder}
            </span>
            <span className="w-1 h-1 rounded-full bg-ink-soft/30" />
            <span dir="ltr" className="truncate">
              {locale === "en"
                ? office.stateEn || office.state
                : office.state}
            </span>
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-1 flex-shrink-0">
          {busy ? (
            <Loader2 className="h-4 w-4 animate-spin text-brand-500" />
          ) : trash ? (
            <>
              <button
                onClick={onRestore}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-brand-600 hover:bg-brand-50 transition"
                title={t.offices.restore}
                aria-label={t.offices.restore}
              >
                <RotateCcw className="h-4 w-4" />
              </button>
              <button
                onClick={onPurge}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-coral-600 hover:bg-coral-400/10 transition"
                title={t.offices.purgeTitle}
                aria-label={t.offices.purgeTitle}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </>
          ) : (
            <>
              <button
                onClick={onToggle}
                className={cn(
                  "w-8 h-8 rounded-lg flex items-center justify-center transition",
                  office.isActive
                    ? "text-brand-600 hover:bg-brand-50"
                    : "text-ink-soft hover:bg-cream"
                )}
                title={office.isActive ? t.offices.inactive : t.offices.fields.isActive}
                aria-label={office.isActive ? t.offices.inactive : t.offices.fields.isActive}
              >
                {office.isActive ? (
                  <Eye className="h-4 w-4" />
                ) : (
                  <EyeOff className="h-4 w-4" />
                )}
              </button>
              <button
                onClick={onEdit}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-brand-600 hover:bg-brand-50 transition"
                title={t.offices.edit}
                aria-label={t.offices.edit}
              >
                <Pencil className="h-4 w-4" />
              </button>
              <button
                onClick={onDelete}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-coral-600 hover:bg-coral-400/10 transition"
                title={t.offices.deleteTitle}
                aria-label={t.offices.deleteTitle}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ============================================================
// OfficeModal — create / edit form
// ============================================================
interface FormState {
  label: string;
  labelEn: string;
  state: string;
  stateEn: string;
  locality: string;
  localityEn: string;
  isHeadquarters: boolean;
  sortOrder: string;
  isActive: boolean;
}

function OfficeModal({
  open,
  editing,
  onClose,
  onSubmit,
  submitting,
}: {
  open: boolean;
  editing: OfficeRow | null;
  onClose: () => void;
  onSubmit: (payload: Record<string, unknown>) => void;
  submitting: boolean;
}) {
  const { t, locale, dir } = useAdminLanguage();
  const isRtl = dir === "rtl";

  const [form, setForm] = useState<FormState>(() => ({
    label: editing?.label || "",
    labelEn: editing?.labelEn || "",
    state: editing?.state || "",
    stateEn: editing?.stateEn || "",
    locality: editing?.locality || "",
    localityEn: editing?.localityEn || "",
    isHeadquarters: editing?.isHeadquarters || false,
    sortOrder: String(editing?.sortOrder ?? 0),
    isActive: editing ? editing.isActive : true,
  }));
  const [formError, setFormError] = useState<string | null>(null);

  const setField = <K extends keyof FormState>(k: K, v: FormState[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  const applyStatePreset = (value: string) => {
    if (value === "custom") return;
    const [ar, en] = value.split("||");
    setForm((f) => ({ ...f, state: ar, stateEn: en }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (form.state.trim().length < 2) {
      setFormError(t.offices.fields.state);
      return;
    }
    onSubmit({
      label: form.label.trim(),
      labelEn: form.labelEn.trim(),
      state: form.state.trim(),
      stateEn: form.stateEn.trim(),
      locality: form.locality.trim(),
      localityEn: form.localityEn.trim(),
      isHeadquarters: form.isHeadquarters,
      sortOrder: Math.max(0, Math.min(999, parseInt(form.sortOrder, 10) || 0)),
      isActive: form.isActive,
    });
  };

  return (
    <Modal
      open={open}
      onClose={submitting ? () => undefined : onClose}
      title={editing ? t.offices.edit : t.offices.add}
      size="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Sudan state preset */}
        <div>
          <label className="flex items-center gap-1.5 text-xs font-semibold text-ink-soft mb-1.5">
            <MapPinned className="h-3.5 w-3.5 text-brand-500" />
            {t.offices.statePresetsLabel}
          </label>
          <div className="relative">
            <select
              value={stateValueOf(form.state, form.stateEn)}
              onChange={(e) => applyStatePreset(e.target.value)}
              className="form-input !py-2.5 !text-sm appearance-none pe-8"
              dir={isRtl ? "rtl" : "ltr"}
            >
              <option value="custom">{t.offices.statePresetCustom}</option>
              {SUDAN_STATES.map((s) => (
                <option key={s.ar} value={`${s.ar}||${s.en}`}>
                  {locale === "ar" ? s.ar : s.en}
                </option>
              ))}
            </select>
          </div>
          <p className="text-[10px] text-ink-soft/70 mt-1">
            {t.offices.statePresetsHint}
          </p>
        </div>

        {/* State AR / EN */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="flex items-center gap-1 text-xs font-semibold text-ink-soft mb-1.5">
              <span className="text-[9px] font-bold text-brand-700 bg-brand-50 border border-brand-100 rounded px-1">
                AR
              </span>
              {t.offices.fields.state} <span className="text-coral-500">*</span>
            </label>
            <input
              type="text"
              value={form.state}
              onChange={(e) => setField("state", e.target.value)}
              className="form-input !py-2.5 !text-sm"
              dir="rtl"
              maxLength={80}
              placeholder="شمال دارفور"
              required
            />
          </div>
          <div>
            <label className="flex items-center gap-1 text-xs font-semibold text-ink-soft mb-1.5">
              <span className="text-[9px] font-bold text-blue-700 bg-blue-50 border border-blue-100 rounded px-1">
                EN
              </span>
              {t.offices.fields.stateEn}
            </label>
            <input
              type="text"
              value={form.stateEn}
              onChange={(e) => setField("stateEn", e.target.value)}
              className="form-input !py-2.5 !text-sm"
              dir="ltr"
              maxLength={80}
              placeholder="North Darfur"
            />
          </div>
        </div>

        {/* Locality AR / EN */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="flex items-center gap-1 text-xs font-semibold text-ink-soft mb-1.5">
              <span className="text-[9px] font-bold text-brand-700 bg-brand-50 border border-brand-100 rounded px-1">
                AR
              </span>
              {t.offices.fields.locality}
            </label>
            <input
              type="text"
              value={form.locality}
              onChange={(e) => setField("locality", e.target.value)}
              className="form-input !py-2.5 !text-sm"
              dir="rtl"
              maxLength={80}
              placeholder="دائرة طويلة"
            />
          </div>
          <div>
            <label className="flex items-center gap-1 text-xs font-semibold text-ink-soft mb-1.5">
              <span className="text-[9px] font-bold text-blue-700 bg-blue-50 border border-blue-100 rounded px-1">
                EN
              </span>
              {t.offices.fields.localityEn}
            </label>
            <input
              type="text"
              value={form.localityEn}
              onChange={(e) => setField("localityEn", e.target.value)}
              className="form-input !py-2.5 !text-sm"
              dir="ltr"
              maxLength={80}
              placeholder="Daira Tawila"
            />
          </div>
        </div>

        {/* Custom label AR / EN */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="flex items-center gap-1 text-xs font-semibold text-ink-soft mb-1.5">
              <span className="text-[9px] font-bold text-brand-700 bg-brand-50 border border-brand-100 rounded px-1">
                AR
              </span>
              {t.offices.fields.label}
            </label>
            <input
              type="text"
              value={form.label}
              onChange={(e) => setField("label", e.target.value)}
              className="form-input !py-2.5 !text-sm"
              dir="rtl"
              maxLength={80}
            />
          </div>
          <div>
            <label className="flex items-center gap-1 text-xs font-semibold text-ink-soft mb-1.5">
              <span className="text-[9px] font-bold text-blue-700 bg-blue-50 border border-blue-100 rounded px-1">
                EN
              </span>
              {t.offices.fields.labelEn}
            </label>
            <input
              type="text"
              value={form.labelEn}
              onChange={(e) => setField("labelEn", e.target.value)}
              className="form-input !py-2.5 !text-sm"
              dir="ltr"
              maxLength={80}
            />
          </div>
        </div>

        {/* HQ + order + active */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-semibold text-ink-soft mb-1.5 block">
              {t.offices.fields.sortOrder}
            </label>
            <input
              type="number"
              min={0}
              max={999}
              value={form.sortOrder}
              onChange={(e) => setField("sortOrder", e.target.value)}
              className="form-input !py-2.5 !text-sm"
              dir="ltr"
            />
          </div>
          <div className="flex flex-col gap-2 justify-center">
            <button
              type="button"
              role="switch"
              aria-checked={form.isHeadquarters}
              onClick={() => setField("isHeadquarters", !form.isHeadquarters)}
              className={cn(
                "flex items-center gap-2.5 px-3 py-2 rounded-xl border-2 transition text-start",
                form.isHeadquarters
                  ? "border-gold-300 bg-gold-50"
                  : "border-brand-100 bg-cream/40 hover:bg-brand-50/40"
              )}
            >
              <span
                className={cn(
                  "w-4 h-4 rounded-full flex items-center justify-center flex-shrink-0 transition",
                  form.isHeadquarters
                    ? "bg-gradient-to-br from-gold-400 to-gold-500 text-white"
                    : "bg-white border border-brand-200"
                )}
              >
                {form.isHeadquarters && <Star className="h-2.5 w-2.5" />}
              </span>
              <span className="text-xs font-bold text-ink">
                {t.offices.fields.isHeadquarters}
              </span>
            </button>
            <button
              type="button"
              role="switch"
              aria-checked={form.isActive}
              onClick={() => setField("isActive", !form.isActive)}
              className={cn(
                "flex items-center gap-2.5 px-3 py-2 rounded-xl border-2 transition text-start",
                form.isActive
                  ? "border-brand-300 bg-brand-50"
                  : "border-brand-100 bg-cream/40 hover:bg-brand-50/40"
              )}
            >
              <span
                className={cn(
                  "w-4 h-4 rounded-full flex items-center justify-center flex-shrink-0 transition",
                  form.isActive
                    ? "bg-gradient-to-br from-[#2D8B6E] to-[#1E6B5C] text-white"
                    : "bg-white border border-brand-200"
                )}
              >
                {form.isActive && <Eye className="h-2.5 w-2.5" />}
              </span>
              <span className="text-xs font-bold text-ink">
                {t.offices.fields.isActive}
              </span>
            </button>
          </div>
        </div>

        {form.isHeadquarters && (
          <p className="text-[10px] text-gold-700 bg-gold-50 border border-gold-200/60 rounded-lg px-3 py-2 flex items-center gap-1.5">
            <Crown className="h-3 w-3 flex-shrink-0" />
            {t.offices.hqHint}
          </p>
        )}

        {formError && (
          <p className="text-xs font-bold text-coral-600 bg-coral-400/10 rounded-xl px-3 py-2">
            {formError}
          </p>
        )}

        {/* Footer */}
        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="flex-1 py-2.5 px-4 rounded-xl bg-cream hover:bg-cream-dark text-ink font-bold text-sm transition disabled:opacity-50"
          >
            {t.common.cancel}
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="flex-1 py-2.5 px-4 rounded-xl text-white font-bold text-sm transition disabled:opacity-60 flex items-center justify-center gap-2 btn-primary"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                {t.common.loading}
              </>
            ) : (
              <>
                <Save className="h-4 w-4" />
                {t.common.save}
              </>
            )}
          </button>
        </div>
      </form>
    </Modal>
  );
}
