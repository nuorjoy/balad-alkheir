"use client";

import { useState, useMemo, useRef } from "react";
import Image from "next/image";
import { useFetch, apiCall } from "@/lib/admin/use-fetch";
import { Modal } from "@/components/admin/modal";
import { ErrorState, EmptyState } from "@/components/admin/states";
import { SkeletonList } from "@/components/admin/skeleton";
import { StatCard } from "@/components/shared/stat-card";
import { UploadManager } from "@/components/admin/upload-manager";
import { useAdminLanguage } from "@/lib/admin/admin-language-provider";
import { usePinGuard } from "@/components/admin/pin-dialog";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { premiumToast } from "@/lib/admin/toast";
import type { AdminDictionary, AdminLocale } from "@/lib/admin/i18n";
import { toast } from "sonner";
import {
  Plus,
  Layers,
  Pencil,
  Trash2,
  Eye,
  EyeOff,
  Loader2,
  RefreshCw,
  Hash,
  Type,
  ArrowDownUp,
  FileText,
  Search,
  Home,
  Info,
  Target,
  Compass,
  Images,
  Mail,
  ChevronDown,
  AlertTriangle,
  Save,
  Shield,
  Heart,
  Users,
  Handshake,
  HelpCircle,
  HandHeart,
  HeartHandshake,
  ImageUp,
  X,
  Newspaper,
  Megaphone,
  PanelBottom,
} from "lucide-react";
import { cn } from "@/lib/utils";

// ============================================================
// Sections Management — Premium UI, bilingual
// Expandable cards with inline preview + Edit modal (large textareas)
// Notice when standard sections are missing.
// ============================================================

interface Section {
  id: string;
  name: string;
  slug: string;
  titleAr: string;
  titleEn: string;
  contentAr: string | null;
  contentEn: string | null;
  headerImage: string | null;
  isVisible: boolean;
  sortOrder: number;
  isDeleted: boolean;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface SectionListResponse {
  items: Section[];
  total: number;
  page: number;
  totalPages: number;
}

interface SectionFormPayload {
  name: string;
  slug: string;
  titleAr: string;
  titleEn: string;
  contentAr: string;
  contentEn: string;
  headerImage: string;
  isVisible: boolean;
  sortOrder: number;
}

// Standard site sections that should exist in DB (seeded from the live
// website content). Mirrors every section the public site renders.
const STANDARD_SLUGS = [
  "home",
  "about",
  "objectives",
  "methods",
  "gallery",
  "contact",
  "privacy",
  "terms",
  "vision",
  "mission",
  "values",
  "team",
  "partners",
  "faq",
  "volunteer",
  "donate",
  // Site sections added by the content sync (mirror the live site):
  "latest-blog",
  "blog",
  "cta",
  "footer",
  // The 5 dedicated program pages:
  "humanitarian-response",
  "womens-empowerment",
  "capacity-building",
  "peaceful-coexistence",
  "entrepreneurship",
] as const;

function slugify(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^\w\u0600-\u06FF\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 200);
}

// Map slug → lucide icon for visual identity
function SectionIcon({
  slug,
  className,
}: {
  slug: string;
  className?: string;
}) {
  switch (slug) {
    case "home":
      return <Home className={className} />;
    case "about":
      return <Info className={className} />;
    case "objectives":
      return <Target className={className} />;
    case "methods":
      return <Compass className={className} />;
    case "gallery":
      return <Images className={className} />;
    case "contact":
      return <Mail className={className} />;
    case "privacy":
      return <Shield className={className} />;
    case "terms":
      return <FileText className={className} />;
    case "vision":
      return <Eye className={className} />;
    case "mission":
      return <Target className={className} />;
    case "values":
      return <Heart className={className} />;
    case "team":
      return <Users className={className} />;
    case "partners":
      return <Handshake className={className} />;
    case "faq":
      return <HelpCircle className={className} />;
    case "volunteer":
      return <HandHeart className={className} />;
    case "donate":
      return <HeartHandshake className={className} />;
    case "latest-blog":
      return <Newspaper className={className} />;
    case "blog":
      return <Newspaper className={className} />;
    case "cta":
      return <Megaphone className={className} />;
    case "footer":
      return <PanelBottom className={className} />;
    default:
      return <Layers className={className} />;
  }
}

function getSectionIconColor(slug: string): string {
  switch (slug) {
    case "home":
      return "from-brand-500 to-brand-600";
    case "about":
      return "from-gold-400 to-gold-500";
    case "objectives":
      return "from-coral-400 to-coral-500";
    case "methods":
      return "from-blue-500 to-blue-600";
    case "gallery":
      return "from-green-500 to-green-600";
    case "contact":
      return "from-purple-500 to-purple-600";
    case "privacy":
      return "from-slate-500 to-slate-600";
    case "terms":
      return "from-indigo-500 to-indigo-600";
    case "vision":
      return "from-cyan-500 to-cyan-600";
    case "mission":
      return "from-emerald-500 to-emerald-600";
    case "values":
      return "from-rose-500 to-rose-600";
    case "team":
      return "from-teal-500 to-teal-600";
    case "partners":
      return "from-amber-500 to-amber-600";
    case "faq":
      return "from-violet-500 to-violet-600";
    case "volunteer":
      return "from-pink-500 to-pink-600";
    case "donate":
      return "from-red-500 to-red-600";
    case "latest-blog":
      return "from-amber-500 to-orange-500";
    case "blog":
      return "from-orange-500 to-amber-600";
    case "cta":
      return "from-coral-400 to-gold-500";
    case "footer":
      return "from-slate-600 to-slate-800";
    default:
      return "from-brand-500 to-brand-600";
  }
}

function formatDate(dateStr: string, locale: AdminLocale): string {
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString(locale === "ar" ? "ar-EG" : "en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export default function SectionsPage() {
  const { t, locale, dir } = useAdminLanguage();
  const isRtl = dir === "rtl";
  const { requirePin } = usePinGuard();

  const [tick, setTick] = useState(0);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [searchTick, setSearchTick] = useState(0);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Section | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [actionId, setActionId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Section | null>(null);
  const [deleting, setDeleting] = useState(false);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const queryParams = useMemo(() => {
    const params = new URLSearchParams();
    if (debouncedSearch) params.set("search", debouncedSearch);
    params.set("limit", "100");
    params.set("_", String(tick));
    return params.toString();
  }, [debouncedSearch, tick, searchTick]);

  const { data, loading, error, refetch } = useFetch<SectionListResponse>(
    `/api/admin/sections?${queryParams}`
  );

  const sections = data?.items || [];

  const stats = useMemo(() => {
    const total = sections.length;
    const visible = sections.filter((s) => s.isVisible).length;
    const hidden = sections.filter((s) => !s.isVisible).length;
    return { total, visible, hidden };
  }, [sections]);

  // Detect missing standard sections
  const missingStandard = useMemo(() => {
    const presentSlugs = new Set(sections.map((s) => s.slug));
    return STANDARD_SLUGS.filter((slug) => !presentSlugs.has(slug));
  }, [sections]);

  const onSearchChange = (val: string) => {
    setSearch(val);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      setDebouncedSearch(val);
      setTick((tk) => tk + 1);
      setSearchTick((tk) => tk + 1);
    }, 350);
  };

  const handleToggleVisible = (section: Section) => {
    requirePin(async () => {
      setActionId(section.id);
      const res = await apiCall(`/api/admin/sections/${section.id}`, "PUT", {
        action: "update",
        isVisible: !section.isVisible,
      });
      setActionId(null);
      if (res.success) {
        toast.success(
          section.isVisible
            ? locale === "ar"
              ? `تم إخفاء "${section.name}" — سيختفي من الموقع خلال دقيقة تقريباً`
              : `"${section.name}" hidden — it disappears from the site within about a minute`
            : locale === "ar"
              ? `تم إظهار "${section.name}" — سيظهر في الموقع خلال دقيقة تقريباً`
              : `"${section.name}" shown — it appears on the site within about a minute`,
          { description: locale === "ar" ? "التغيير ينعكس على الموقع المباشر تلقائياً" : "The change is reflected on the live site automatically" }
        );
        refetch();
      } else {
        toast.error(res.error || t.common.errorOccurred);
      }
    });
  };

  const handleDelete = (section: Section) => {
    setDeleteTarget(section);
  };

  // Run the destructive flow (PIN + soft-delete API) for the section
  // currently staged in `deleteTarget`. Called by ConfirmDialog.onConfirm.
  const runDelete = async () => {
    const section = deleteTarget;
    if (!section) return;
    requirePin(async () => {
      setDeleting(true);
      setActionId(section.id);
      const res = await apiCall(`/api/admin/sections/${section.id}`, "PUT", {
        action: "delete",
      });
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

  const openCreate = () => {
    setEditing(null);
    setModalOpen(true);
  };

  const openEdit = (section: Section) => {
    setEditing(section);
    setModalOpen(true);
  };

  const handleSubmit = (payload: SectionFormPayload) => {
    if (!payload.name.trim()) {
      toast.error(
        locale === "ar"
          ? "الرجاء إدخال اسم القسم"
          : "Section name is required"
      );
      return;
    }
    if (!payload.titleAr.trim() || !payload.titleEn.trim()) {
      toast.error(
        locale === "ar"
          ? "الرجاء إدخال العنوان بالعربية والإنجليزية"
          : "Title in both languages is required"
      );
      return;
    }
    requirePin(async () => {
      setSubmitting(true);
      if (editing) {
        const res = await apiCall(
          `/api/admin/sections/${editing.id}`,
          "PUT",
          { action: "update", ...payload }
        );
        setSubmitting(false);
        if (res.success) {
          toast.success(t.common.saveSuccess);
          setModalOpen(false);
          refetch();
        } else {
          toast.error(res.error || t.common.errorOccurred);
        }
      } else {
        const res = await apiCall("/api/admin/sections", "POST", payload);
        setSubmitting(false);
        if (res.success) {
          toast.success(t.common.saveSuccess);
          setModalOpen(false);
          refetch();
        } else {
          toast.error(res.error || t.common.errorOccurred);
        }
      }
    });
  };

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
              <Layers className="h-5 w-5" />
            </span>
            {t.sections.title}
          </h1>
          <p className="text-sm text-ink-soft mt-1.5">
            {t.sections.subtitle} — {data?.total ?? 0}{" "}
            {locale === "ar" ? "قسم" : "sections"}
          </p>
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
          <button
            onClick={openCreate}
            className="btn-primary !py-2.5 !px-4 !text-sm"
          >
            <Plus className="h-4 w-4" />
            {t.sections.add}
          </button>
        </div>
      </div>

      {/* Stats — unified Premium StatCards (was a local StatPill) */}
      <div className="stat-stagger grid grid-cols-3 gap-3">
        <StatCard
          label={locale === "ar" ? "إجمالي الأقسام" : "Total"}
          value={stats.total}
          icon={<Layers className="h-4 w-4" />}
          color="brand"
        />
        <StatCard
          label={locale === "ar" ? "ظاهر" : "Visible"}
          value={stats.visible}
          icon={<Eye className="h-4 w-4" />}
          color="green"
        />
        <StatCard
          label={locale === "ar" ? "مخفي" : "Hidden"}
          value={stats.hidden}
          icon={<EyeOff className="h-4 w-4" />}
          color="gold"
        />
      </div>

      {/* Missing standard sections notice */}
      {!loading && !error && missingStandard.length > 0 && (
        <div className="bg-gold-50 border-2 border-gold-200 rounded-2xl p-4 flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-gold-100 flex items-center justify-center flex-shrink-0">
            <AlertTriangle className="h-5 w-5 text-gold-600" />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="text-sm font-bold text-ink mb-1">
              {locale === "ar"
                ? "بعض الأقسام الأساسية مفقودة"
                : "Some standard sections are missing"}
            </h3>
            <p className="text-xs text-ink-soft mb-2">
              {locale === "ar"
                ? "الأقسام التالية مفقودة من قاعدة البيانات:"
                : "The following sections are missing from the database:"}
            </p>
            <div className="flex items-center gap-2 flex-wrap">
              {missingStandard.map((slug) => {
                return (
                  <span
                    key={slug}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-gold-200 text-[11px] font-bold text-ink"
                  >
                    <SectionIcon slug={slug} className="h-3 w-3 text-gold-600" />
                    <span dir="ltr">{slug}</span>
                  </span>
                );
              })}
            </div>
            <p className="text-[10px] text-ink-soft mt-2">
              {locale === "ar"
                ? "يمكنك إضافتها يدوياً عبر زر \"إضافة قسم\""
                : "You can add them manually via the \"Add Section\" button"}
            </p>
          </div>
        </div>
      )}

      {/* Search */}
      <div className="bg-white rounded-2xl border border-brand-50 shadow-sm p-4">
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
            placeholder={
              locale === "ar"
                ? "ابحث باسم القسم، العنوان، الرابط..."
                : "Search by name, title, slug..."
            }
            className={cn(
              "form-input !py-2.5 !text-sm",
              isRtl ? "!pr-10" : "!pl-10"
            )}
            dir="auto"
          />
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <SkeletonList count={4} />
      ) : error ? (
        <div className="bg-white rounded-2xl border border-brand-50 shadow-sm">
          <ErrorState message={error} onRetry={refetch} />
        </div>
      ) : sections.length === 0 ? (
        <div className="bg-white rounded-2xl border border-brand-50 shadow-sm">
          <EmptyState
            icon={Layers}
            title={
              locale === "ar" ? "لا توجد أقسام" : "No sections found"
            }
            message={
              locale === "ar"
                ? "ابدأ بإضافة قسم جديد للموقع"
                : "Start by adding a new section to the site"
            }
            action={
              <button
                onClick={openCreate}
                className="btn-primary !py-2.5 !px-5 !text-sm"
              >
                <Plus className="h-4 w-4" />
                {t.sections.add}
              </button>
            }
          />
        </div>
      ) : (
        <div className="space-y-3">
          {sections.map((section) => (
            <SectionRow
              key={section.id}
              section={section}
              busy={actionId === section.id}
              expanded={expandedId === section.id}
              onToggleExpand={() =>
                setExpandedId(
                  expandedId === section.id ? null : section.id
                )
              }
              t={t}
              locale={locale}
              onToggleVisible={() => handleToggleVisible(section)}
              onEdit={() => openEdit(section)}
              onDelete={() => handleDelete(section)}
            />
          ))}
        </div>
      )}

      {/* Add/Edit Modal */}
      {modalOpen && (
        <SectionModal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          editing={editing}
          submitting={submitting}
          t={t}
          locale={locale}
          onSubmit={handleSubmit}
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
        title={locale === "ar" ? "حذف القسم" : "Delete Section"}
        description={
          deleteTarget ? (
            <span>
              {locale === "ar" ? (
                <>
                  هل أنت متأكد من حذف قسم{" "}
                  <strong className="text-ink">
                    &quot;{deleteTarget.name}&quot;
                  </strong>
                  ؟ سيتم نقل القسم إلى سلة المحذوفات ويمكن استرجاعه لاحقاً.
                </>
              ) : (
                <>
                  Are you sure you want to delete section{" "}
                  <strong className="text-ink">
                    &quot;{deleteTarget.name}&quot;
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
// Section Row — expandable card with title + content preview
// ============================================================

function SectionRow({
  section,
  busy,
  expanded,
  onToggleExpand,
  t,
  locale,
  onToggleVisible,
  onEdit,
  onDelete,
}: {
  section: Section;
  busy: boolean;
  expanded: boolean;
  onToggleExpand: () => void;
  t: AdminDictionary;
  locale: AdminLocale;
  onToggleVisible: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const updatedDate = new Date(section.updatedAt);
  const iconColor = getSectionIconColor(section.slug);
  // Only show the CURRENT locale's title in the list. The other
  // language's title is intentionally hidden so the card doesn't
  // display both titles side-by-side (a previous UX issue). Both
  // titles remain editable in the modal form + visible in the
  // expanded bilingual preview pane below.
  const primaryTitle = locale === "ar" ? section.titleAr : section.titleEn;
  const primaryContent =
    locale === "ar" ? section.contentAr : section.contentEn;
  const isStandard = (STANDARD_SLUGS as readonly string[]).includes(
    section.slug
  );

  return (
    <div
      className={cn(
        "bg-white rounded-2xl border shadow-sm overflow-hidden transition-all hover:shadow-md",
        section.isVisible ? "border-brand-50" : "border-ink-soft/15 opacity-95"
      )}
    >
      <div className="p-4 md:p-5">
        <div className="flex items-start gap-3 flex-wrap md:flex-nowrap">
          {/* Section icon */}
          <div
            className={cn(
              "w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0 bg-gradient-to-br text-white shadow-md",
              iconColor
            )}
          >
            <SectionIcon slug={section.slug} className="h-5 w-5" />
          </div>

          {/* Main content (clickable to expand) */}
          <button
            onClick={onToggleExpand}
            className="flex-1 min-w-0 text-start"
            type="button"
          >
            <div className="flex items-center gap-2 flex-wrap mb-1">
              <h3 className="font-bold text-base text-ink">
                {primaryTitle || section.name}
              </h3>
              <span
                className={cn(
                  "px-2 py-0.5 rounded-md text-[10px] font-bold flex items-center gap-1",
                  section.isVisible
                    ? "bg-green-100 text-green-700"
                    : "bg-cream-dark text-ink-soft"
                )}
              >
                {section.isVisible ? (
                  <Eye className="h-3 w-3" />
                ) : (
                  <EyeOff className="h-3 w-3" />
                )}
                {section.isVisible
                  ? locale === "ar"
                    ? "ظاهر"
                    : "Visible"
                  : locale === "ar"
                    ? "مخفي"
                    : "Hidden"}
              </span>
              {isStandard && (
                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-brand-50 text-brand-700 flex items-center gap-1">
                  <Layers className="h-3 w-3" />
                  {locale === "ar" ? "أساسي" : "Standard"}
                </span>
              )}
              <ChevronDown
                className={cn(
                  "h-4 w-4 text-ink-soft transition-transform",
                  expanded && "rotate-180"
                )}
              />
            </div>
            <div className="flex items-center gap-3 flex-wrap text-[11px] text-ink-soft">
              <span className="flex items-center gap-1">
                <Type className="h-3 w-3" />
                {section.name}
              </span>
              <span className="flex items-center gap-1" dir="ltr">
                <Hash className="h-3 w-3" />
                {section.slug}
              </span>
              {primaryContent && (
                <span className="flex items-center gap-1">
                  <FileText className="h-3 w-3" />
                  {locale === "ar" ? "له محتوى" : "Has content"}
                </span>
              )}
              <span className="flex items-center gap-1">
                <ArrowDownUp className="h-3 w-3" />
                {section.sortOrder}
              </span>
              <span className="flex items-center gap-1">
                <RefreshCw className="h-3 w-3" />
                {formatDate(section.updatedAt, locale)}
              </span>
            </div>
          </button>

          {/* Actions */}
          <div className="flex items-center gap-1.5 flex-shrink-0">
            {/* Premium Hide/Show pill — instantly toggles the section's
                visibility on the LIVE site (reflects within ~1 minute). */}
            <button
              onClick={onToggleVisible}
              disabled={busy}
              className={cn(
                "h-9 px-3 rounded-lg flex items-center gap-1.5 text-xs font-bold transition disabled:opacity-50 border",
                section.isVisible
                  ? "text-gold-700 bg-gold-50 border-gold-200 hover:bg-gold-100"
                  : "text-green-700 bg-green-50 border-green-200 hover:bg-green-100"
              )}
              title={
                section.isVisible
                  ? locale === "ar"
                    ? "إخفاء القسم من الموقع المباشر"
                    : "Hide this section from the live site"
                  : locale === "ar"
                    ? "إظهار القسم في الموقع المباشر"
                    : "Show this section on the live site"
              }
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : section.isVisible ? (
                <>
                  <EyeOff className="h-4 w-4" />
                  <span className="hidden sm:inline">
                    {locale === "ar" ? "إخفاء" : "Hide"}
                  </span>
                </>
              ) : (
                <>
                  <Eye className="h-4 w-4" />
                  <span className="hidden sm:inline">
                    {locale === "ar" ? "إظهار" : "Show"}
                  </span>
                </>
              )}
            </button>
            <button
              onClick={onEdit}
              className="w-9 h-9 rounded-lg flex items-center justify-center text-brand-600 hover:bg-brand-50 transition"
              title={t.common.edit}
            >
              <Pencil className="h-4 w-4" />
            </button>
            <button
              onClick={onDelete}
              disabled={busy}
              className="w-9 h-9 rounded-lg flex items-center justify-center text-coral-500 hover:bg-coral-400/10 transition disabled:opacity-50"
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

        {/* Expanded content preview */}
        {expanded && (
          <div className="mt-4 pt-4 border-t border-brand-50 grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* AR content */}
            <div className="bg-cream rounded-xl p-3">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[10px] font-bold text-ink-soft flex items-center gap-1">
                  <Type className="h-3 w-3" />
                  {t.sections.fields.titleAr}
                </span>
                <span className="text-[10px] text-ink-soft/70" dir="rtl">
                  عربي
                </span>
              </div>
              <p className="text-sm font-bold text-ink mb-2" dir="rtl">
                {section.titleAr || "—"}
              </p>
              <span className="text-[10px] font-bold text-ink-soft flex items-center gap-1 mb-1">
                <FileText className="h-3 w-3" />
                {t.sections.fields.contentAr}
              </span>
              <p
                className="text-xs text-ink-soft whitespace-pre-wrap leading-relaxed"
                dir="rtl"
              >
                {section.contentAr || "—"}
              </p>
            </div>

            {/* EN content */}
            <div className="bg-cream rounded-xl p-3">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[10px] font-bold text-ink-soft flex items-center gap-1">
                  <Type className="h-3 w-3" />
                  {t.sections.fields.titleEn}
                </span>
                <span className="text-[10px] text-ink-soft/70" dir="ltr">
                  EN
                </span>
              </div>
              <p className="text-sm font-bold text-ink mb-2" dir="ltr">
                {section.titleEn || "—"}
              </p>
              <span className="text-[10px] font-bold text-ink-soft flex items-center gap-1 mb-1">
                <FileText className="h-3 w-3" />
                {t.sections.fields.contentEn}
              </span>
              <p
                className="text-xs text-ink-soft whitespace-pre-wrap leading-relaxed"
                dir="ltr"
              >
                {section.contentEn || "—"}
              </p>
            </div>

            {/* Header image preview (if set) */}
            {section.headerImage && (
              <div className="md:col-span-2 bg-cream rounded-xl p-3">
                <span className="text-[10px] font-bold text-ink-soft flex items-center gap-1 mb-2">
                  <ImageUp className="h-3 w-3" />
                  {t.sections.fields.headerImage}
                </span>
                <div className="relative w-full h-32 rounded-lg overflow-hidden border border-brand-100 bg-white">
                  <Image
                    src={section.headerImage}
                    alt={t.sections.fields.headerImage}
                    fill
                    unoptimized
                    className="object-cover"
                  />
                </div>
              </div>
            )}

            {/* Edit button */}
            <div className="md:col-span-2 flex justify-end">
              <button
                onClick={onEdit}
                className="btn-primary !py-2 !px-4 !text-xs"
              >
                <Pencil className="h-3.5 w-3.5" />
                {t.sections.edit}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================
// Add/Edit Modal — with large textareas (min-height 200px)
// ============================================================

function SectionModal({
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
  editing: Section | null;
  submitting: boolean;
  t: AdminDictionary;
  locale: AdminLocale;
  onSubmit: (payload: SectionFormPayload) => void;
}) {
  // Lazy init from editing prop — no useEffect
  const [formData, setFormData] = useState<SectionFormPayload>({
    name: editing?.name || "",
    slug: editing?.slug || "",
    titleAr: editing?.titleAr || "",
    titleEn: editing?.titleEn || "",
    contentAr: editing?.contentAr || "",
    contentEn: editing?.contentEn || "",
    headerImage: editing?.headerImage || "",
    isVisible: editing?.isVisible ?? true,
    sortOrder: editing?.sortOrder ?? 0,
  });

  // Track whether slug was manually touched (for auto-generate behavior)
  const [slugTouched, setSlugTouched] = useState(!!editing?.slug);

  const setField = <K extends keyof SectionFormPayload>(
    key: K,
    value: SectionFormPayload[K]
  ) => {
    setFormData((prev) => ({ ...prev, [key]: value }));
  };

  const handleNameChange = (val: string) => {
    setField("name", val);
    if (!slugTouched) {
      setField("slug", slugify(val));
    }
  };

  const handleSlugChange = (val: string) => {
    setField("slug", slugify(val));
    setSlugTouched(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      toast.error(
        locale === "ar"
          ? "الرجاء إدخال اسم القسم"
          : "Section name is required"
      );
      return;
    }
    if (!formData.titleAr.trim()) {
      toast.error(
        locale === "ar"
          ? "الرجاء إدخال العنوان بالعربية"
          : "Arabic title is required"
      );
      return;
    }
    if (!formData.titleEn.trim()) {
      toast.error(
        locale === "ar"
          ? "الرجاء إدخال العنوان بالإنجليزية"
          : "English title is required"
      );
      return;
    }
    // STRICT: content REQUIRED in both languages — the live site renders
    // from these; a missing language shows a half-empty section.
    if (!formData.contentAr.trim()) {
      toast.error(
        locale === "ar"
          ? "الرجاء إدخال المحتوى بالعربية"
          : "Arabic content is required"
      );
      return;
    }
    if (!formData.contentEn.trim()) {
      toast.error(
        locale === "ar"
          ? "الرجاء إدخال المحتوى بالإنجليزية"
          : "English content is required"
      );
      return;
    }
    onSubmit({
      ...formData,
      name: formData.name.trim(),
      slug: formData.slug.trim(),
      titleAr: formData.titleAr.trim(),
      titleEn: formData.titleEn.trim(),
      contentAr: formData.contentAr.trim(),
      contentEn: formData.contentEn.trim(),
      headerImage: formData.headerImage.trim(),
      sortOrder: Number(formData.sortOrder) || 0,
    });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? t.sections.edit : t.sections.add}
      size="xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Name + Slug */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-ink-soft mb-1.5">
              {t.sections.fields.name}{" "}
              <span className="text-coral-500">*</span>
            </label>
            <input
              type="text"
              value={formData.name}
              onChange={(e) => handleNameChange(e.target.value)}
              placeholder={locale === "ar" ? "مثال: about" : "e.g. about"}
              className="form-input !py-2.5 !text-sm"
              dir="auto"
              maxLength={200}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink-soft mb-1.5">
              {t.sections.fields.slug}
            </label>
            <input
              type="text"
              value={formData.slug}
              onChange={(e) => handleSlugChange(e.target.value)}
              placeholder={
                locale === "ar"
                  ? "يُنشأ تلقائياً من الاسم"
                  : "Auto-generated from name"
              }
              className="form-input !py-2.5 !text-sm font-mono"
              dir="ltr"
              maxLength={200}
            />
            <p className="text-[10px] text-ink-soft/70 mt-1">
              {locale === "ar"
                ? "يُنشأ تلقائياً من اسم القسم، يمكن تعديله يدوياً"
                : "Auto-generated from the section name, editable manually"}
            </p>
          </div>
        </div>

        {/* Titles */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-ink-soft mb-1.5">
              {t.sections.fields.titleAr}{" "}
              <span className="text-coral-500">*</span>
            </label>
            <input
              type="text"
              value={formData.titleAr}
              onChange={(e) => setField("titleAr", e.target.value)}
              placeholder={
                locale === "ar" ? "عنوان القسم بالعربية" : "Section title in Arabic"
              }
              className="form-input !py-2.5 !text-sm"
              dir="rtl"
              maxLength={300}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink-soft mb-1.5">
              {t.sections.fields.titleEn}{" "}
              <span className="text-coral-500">*</span>
            </label>
            <input
              type="text"
              value={formData.titleEn}
              onChange={(e) => setField("titleEn", e.target.value)}
              placeholder="Section title in English"
              className="form-input !py-2.5 !text-sm"
              dir="ltr"
              maxLength={300}
            />
          </div>
        </div>

        {/* Live-site content format guide — the public site parses
            these conventions when rendering admin-edited content. */}
        <div className="p-4 bg-gradient-to-br from-brand-50 to-gold-50/50 rounded-2xl border border-brand-100">
          <div className="flex items-center gap-2 mb-2">
            <HelpCircle className="h-4 w-4 text-brand-500 flex-shrink-0" />
            <h4 className="text-xs font-bold text-brand-700">
              {locale === "ar"
                ? "صيغة المحتوى المعروضة في الموقع"
                : "Content format rendered on the site"}
            </h4>
          </div>
          <ul className="text-[11px] text-ink-soft space-y-1 leading-relaxed">
            <li>
              <code className="px-1.5 py-0.5 rounded bg-white/80 text-brand-600 font-semibold" dir="ltr">
                tag: قيمة
              </code>{" "}
              {locale === "ar"
                ? "— حقل مُسمّى (مثل tag / subtitle / p1) يظهر في موضعه بالقسم."
                : "— a named field (tag / subtitle / p1 …) shown in its place in the section."}
            </li>
            <li>
              <code className="px-1.5 py-0.5 rounded bg-white/80 text-brand-600 font-semibold" dir="ltr">
                عنوان | وصف
              </code>{" "}
              {locale === "ar"
                ? "— عنصر قائمة (بطاقة) في أقسام الأهداف والمنهجية."
                : "— a list item (card) in the objectives / methods grids."}
            </li>
            <li>
              <code className="px-1.5 py-0.5 rounded bg-white/80 text-brand-600 font-semibold" dir="ltr">
                • قيمة: وصف
              </code>{" "}
              {locale === "ar"
                ? "— بطاقة قيمة في قسم القيم. أسطر (س:/ج:) تُعرض كأسئلة شائعة."
                : "— a value card in the Values section. (Q:/A:) lines render as FAQ items."}
            </li>
            <li>
              {locale === "ar"
                ? "أي سطر حر يظهر كفقرة نصية. زر (إخفاء) يُزيل القسم من الموقع المباشر وزر (إظهار) يعيده — بدون أي تعديل على الكود."
                : "Any free line renders as a paragraph. The Hide button removes the section from the live site and Show brings it back — no code changes."}
            </li>
          </ul>

          {/* Policy-specific guidance (privacy / terms) */}
          {(formData.slug === "privacy" || formData.slug === "terms") && (
            <div className="mt-3 p-3 bg-white/70 rounded-xl border border-gold-200">
              <div className="flex items-center gap-1.5 mb-1.5">
                <Shield className="h-3.5 w-3.5 text-gold-600 flex-shrink-0" />
                <h5 className="text-[11px] font-bold text-gold-700">
                  {locale === "ar"
                    ? "صيغة صفحات السياسات (خصوصية/شروط)"
                    : "Policy pages format (privacy / terms)"}
                </h5>
              </div>
              <ul className="text-[10px] text-ink-soft space-y-1 leading-relaxed">
                <li dir="ltr">
                  <code className="px-1 py-0.5 rounded bg-white/80 text-gold-600 font-semibold">
                    lastUpdated / email / whatsapp / address
                  </code>
                  {locale === "ar"
                    ? " — حقول أعلى المحتوى: التاريخ + بيانات التواصل التي تظهر في بطاقة «تواصل معنا» أسفل الصفحة (عدّلها متى شئت)."
                    : " — top fields: the date + contact info shown in the Contact card at the bottom of the page (edit any time)."}
                </li>
                <li dir="ltr">
                  <code className="px-1 py-0.5 rounded bg-white/80 text-gold-600 font-semibold">
                    intro: …
                  </code>
                  {locale === "ar"
                    ? " — فقرة المقدمة المميزة."
                    : " — the highlighted intro paragraph."}
                </li>
                <li dir="ltr">
                  <code className="px-1 py-0.5 rounded bg-white/80 text-gold-600 font-semibold">
                    ## عنوان القسم
                  </code>
                  {locale === "ar"
                    ? " — يبدأ قسماً مرقّماً؛ الأسطر بعده هي المتن (سطر فارغ = فقرة جديدة، الأسطر المتتالية تحافظ على التعداد)."
                    : " — starts a numbered section; the lines after it are the body (blank line = new paragraph, consecutive lines keep bullet lists)."}
                </li>
              </ul>
            </div>
          )}
        </div>

        {/* Content AR (large textarea) */}
        <div>
          <label className="block text-xs font-semibold text-ink-soft mb-1.5">
            {t.sections.fields.contentAr}
          </label>
          <textarea
            value={formData.contentAr}
            onChange={(e) => setField("contentAr", e.target.value)}
            placeholder={
              locale === "ar"
                ? "محتوى القسم بالعربية..."
                : "Section content in Arabic..."
            }
            className="form-input !py-2.5 !text-sm resize-y"
            style={{ minHeight: "220px" }}
            maxLength={20000}
            dir="rtl"
          />
          <div className="flex items-center justify-between text-[10px] text-ink-soft/70 mt-1">
            <span>
              {locale === "ar"
                ? "يدعم نص متعدد الأسطر • الحد 20,000 حرف"
                : "Multi-line text • Limit 20,000 chars"}
            </span>
            <span dir="ltr">{formData.contentAr.length} / 20000</span>
          </div>
        </div>

        {/* Content EN (large textarea) */}
        <div>
          <label className="block text-xs font-semibold text-ink-soft mb-1.5">
            {t.sections.fields.contentEn}
          </label>
          <textarea
            value={formData.contentEn}
            onChange={(e) => setField("contentEn", e.target.value)}
            placeholder="Section content in English..."
            className="form-input !py-2.5 !text-sm resize-y"
            style={{ minHeight: "220px" }}
            maxLength={20000}
            dir="ltr"
          />
          <div className="flex items-center justify-between text-[10px] text-ink-soft/70 mt-1">
            <span>
              {locale === "ar"
                ? "يدعم نص متعدد الأسطر • الحد 20,000 حرف"
                : "Multi-line text • Limit 20,000 chars"}
            </span>
            <span dir="ltr">{formData.contentEn.length} / 20000</span>
          </div>
        </div>

        {/* Header Image — upload via UploadManager */}
        <div className="p-4 bg-cream rounded-2xl">
          <div className="flex items-center gap-4 mb-3 flex-wrap">
            <div className="flex-shrink-0">
              {formData.headerImage ? (
                <Image
                  src={formData.headerImage}
                  alt={t.sections.fields.headerImage}
                  width={96}
                  height={64}
                  unoptimized
                  className="w-24 h-16 rounded-xl object-cover border-2 border-white shadow-md"
                />
              ) : (
                <div className="w-24 h-16 rounded-xl bg-white border-2 border-dashed border-brand-200 flex items-center justify-center">
                  <ImageUp className="h-6 w-6 text-brand-300" />
                </div>
              )}
            </div>
            <div className="flex-1 min-w-[200px]">
              <div className="flex items-center justify-between gap-2 mb-1">
                <h4 className="text-sm font-bold text-ink">
                  {t.sections.fields.headerImage}
                </h4>
                {formData.headerImage && (
                  <button
                    type="button"
                    onClick={() => setField("headerImage", "")}
                    className="text-xs text-coral-500 hover:underline inline-flex items-center gap-1"
                  >
                    <X className="h-3 w-3" />
                    {locale === "ar" ? "إزالة" : "Remove"}
                  </button>
                )}
              </div>
              <p className="text-[11px] text-ink-soft">
                {locale === "ar"
                  ? "صورة الهيدر/الهيرو لصفحة البرنامج (اختياري — يستخدم الافتراضي إذا لم تُحدد)"
                  : "Header/hero image for the program page (optional — falls back to default if not set)"}
              </p>
            </div>
          </div>

          <UploadManager
            category="image"
            accept="image/jpeg,image/jpg,image/png,image/webp,image/gif,image/bmp,image/svg+xml,image/avif,image/*"
            maxSize={10 * 1024 * 1024}
            onCompleted={(item) => {
              if (item.result) {
                setField("headerImage", item.result);
                toast.success(
                  locale === "ar"
                    ? "تم رفع صورة الهيدر"
                    : "Header image uploaded",
                );
              }
            }}
            multiple={false}
            title={t.sections.fields.headerImage}
          />

          {formData.headerImage && (
            <div
              className="text-xs text-brand-600 truncate p-2 bg-brand-50/40 rounded-md mt-2"
              dir="ltr"
              title={formData.headerImage}
            >
              {formData.headerImage}
            </div>
          )}
        </div>

        {/* Sort + Visible */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-ink-soft mb-1.5">
              {t.sections.fields.sortOrder}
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
              {t.sections.fields.isVisible}
            </label>
            <button
              type="button"
              onClick={() => setField("isVisible", !formData.isVisible)}
              className={cn(
                "w-full flex items-center justify-between gap-2 py-2.5 px-3 rounded-xl border-2 transition",
                formData.isVisible
                  ? "border-green-500 bg-green-50 text-green-700"
                  : "border-brand-50 bg-cream text-ink-soft"
              )}
            >
              <span className="text-sm font-semibold flex items-center gap-1.5">
                {formData.isVisible ? (
                  <Eye className="h-4 w-4" />
                ) : (
                  <EyeOff className="h-4 w-4" />
                )}
                {formData.isVisible
                  ? locale === "ar"
                    ? "ظاهر"
                    : "Visible"
                  : locale === "ar"
                    ? "مخفي"
                    : "Hidden"}
              </span>
              <span
                className={cn(
                  "w-10 h-5 rounded-full relative transition",
                  formData.isVisible ? "bg-green-500" : "bg-ink-soft/30"
                )}
              >
                <span
                  className={cn(
                    "absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all shadow",
                    formData.isVisible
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
            ) : (
              <>
                <Save className="h-4 w-4" />
                {editing ? t.common.save : t.common.add}
              </>
            )}
          </button>
        </div>
      </form>
    </Modal>
  );
}
