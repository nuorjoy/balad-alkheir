"use client";

import { useState, useMemo } from "react";
import Image from "next/image";
import { useFetch, apiCall } from "@/lib/admin/use-fetch";
import { ErrorState, EmptyState } from "@/components/admin/states";
import { SkeletonList } from "@/components/admin/skeleton";
import { StatCard } from "@/components/shared/stat-card";
import { UploadManager } from "@/components/admin/upload-manager";
import { useAdminLanguage } from "@/lib/admin/admin-language-provider";
import { usePinGuard } from "@/components/admin/pin-dialog";
import type { AdminDictionary, AdminLocale } from "@/lib/admin/i18n";
import { premiumToast } from "@/lib/admin/toast";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import {
  ImagePlus,
  Images,
  Trash2,
  RefreshCw,
  ChevronDown,
  Check,
  ImageOff,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  PROGRAMS,
  type ProgramSlug,
} from "@/lib/programs-data";

// ============================================================
// Program Images Management — Premium UI
// ------------------------------------------------------------
// Allows the admin to upload/replace/remove a custom image for
// each activity of each program (5 programs × 4-6 activities).
// Images are surfaced on the public program pages via
// /api/program-activities.
// ============================================================

interface ProgramActivityImage {
  id: string;
  programSlug: string;
  activityIdx: number;
  imageUrl: string;
}

interface ProgramActivityImagesResponse {
  items: ProgramActivityImage[];
}

const PROGRAM_SLUGS: ProgramSlug[] = [
  "humanitarian-response",
  "womens-empowerment",
  "capacity-building",
  "peaceful-coexistence",
  "entrepreneurship",
];

export default function ProgramImagesPage() {
  const { t, locale, dir } = useAdminLanguage();
  const isAr = locale === "ar";
  const { requirePin } = usePinGuard();

  const [selectedSlug, setSelectedSlug] = useState<ProgramSlug>(
    PROGRAM_SLUGS[0],
  );
  const [slugPickerOpen, setSlugPickerOpen] = useState(false);
  const [tick, setTick] = useState(0);

  const queryParams = useMemo(
    () => `?_=${tick}`,
    [tick],
  );

  const { data, loading, error, refetch } =
    useFetch<ProgramActivityImagesResponse>(
      `/api/admin/program-activities${queryParams}`,
    );

  const allImages = useMemo(() => data?.items || [], [data]);

  // Images for the currently-selected program
  const programImages = useMemo(() => {
    const map = new Map<number, ProgramActivityImage>();
    for (const img of allImages) {
      if (img.programSlug === selectedSlug) {
        map.set(img.activityIdx, img);
      }
    }
    return map;
  }, [allImages, selectedSlug]);

  const programData = PROGRAMS[selectedSlug];
  const activities = programData.activities;

  const stats = useMemo(() => {
    const total = allImages.length;
    const forCurrent = programImages.size;
    const coverage = activities.length
      ? Math.round((forCurrent / activities.length) * 100)
      : 0;
    return { total, forCurrent, coverage };
  }, [allImages, programImages, activities.length]);

  const handleUpload = (
    activityIdx: number,
    imageUrl: string,
  ) => {
    requirePin(async () => {
      const res = await apiCall("/api/admin/program-activities", "POST", {
        programSlug: selectedSlug,
        activityIdx,
        imageUrl,
      });
      if (res.success) {
        premiumToast.success(t.programImages.imageUploaded);
        setTick((tk) => tk + 1);
        refetch();
      } else {
        premiumToast.error(res.error || t.programImages.uploadFailed);
      }
    });
  };

  const [removeTarget, setRemoveTarget] = useState<ProgramActivityImage | null>(null);
  const [removing, setRemoving] = useState(false);

  const handleRemove = (img: ProgramActivityImage) => {
    setRemoveTarget(img);
  };

  const confirmRemove = () => {
    if (!removeTarget) return;
    const img = removeTarget;
    requirePin(async () => {
      setRemoving(true);
      const res = await apiCall(
        `/api/admin/program-activities/${img.id}`,
        "DELETE",
      );
      setRemoving(false);
      if (res.success) {
        premiumToast.deleted(t.programImages.imageRemoved);
        setRemoveTarget(null);
        setTick((tk) => tk + 1);
        refetch();
      } else {
        premiumToast.error(res.error || t.programImages.removeFailed);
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
                background: "linear-gradient(135deg, #1E6B5C, #2d8b6e)",
                color: "white",
              }}
            >
              <Images className="h-5 w-5" />
            </span>
            {t.programImages.title}
          </h1>
          <p className="text-sm text-ink-soft mt-1.5">
            {t.programImages.subtitle}
          </p>
        </div>
        <button
          onClick={refetch}
          className="w-10 h-10 flex items-center justify-center rounded-xl bg-white border border-brand-100 hover:bg-brand-50 transition"
          aria-label={t.common.refresh}
          title={t.common.refresh}
        >
          <RefreshCw className="h-4 w-4 text-brand-600" />
        </button>
      </div>

      {/* Stats — unified Premium StatCards (was a local StatPill) */}
      <div className="stat-stagger grid grid-cols-3 gap-3">
        <StatCard
          label={locale === "ar" ? "إجمالي الصور" : "Total images"}
          value={stats.total}
          icon={<Images className="h-4 w-4" />}
          color="brand"
        />
        <StatCard
          label={locale === "ar" ? "للبرنامج الحالي" : "For current"}
          value={stats.forCurrent}
          icon={<ImagePlus className="h-4 w-4" />}
          color="gold"
        />
        <StatCard
          label={locale === "ar" ? "نسبة التغطية" : "Coverage"}
          value={`${stats.coverage}%`}
          icon={<Sparkles className="h-4 w-4" />}
          color="green"
        />
      </div>

      {/* Program selector */}
      <div className="bg-white rounded-2xl border border-brand-50 shadow-sm p-4">
        <label className="block text-xs font-semibold text-ink-soft mb-2">
          {t.programImages.selectProgram}
        </label>
        <div className="relative">
          <button
            type="button"
            onClick={() => setSlugPickerOpen((o) => !o)}
            className="w-full flex items-center justify-between gap-2 px-4 py-2.5 rounded-xl border-2 border-brand-100 bg-cream/40 hover:bg-brand-50/40 transition text-start"
          >
            <span className="flex items-center gap-3">
              <span
                className="w-9 h-9 rounded-lg flex items-center justify-center text-white font-bold text-sm flex-shrink-0"
                style={{
                  background: "linear-gradient(135deg, #1E6B5C, #2d8b6e)",
                }}
              >
                {PROGRAM_SLUGS.indexOf(selectedSlug) + 1}
              </span>
              <span className="min-w-0">
                <span className="block font-bold text-ink text-sm">
                  {locale === "ar" ? programData.titleAr : programData.titleEn}
                </span>
                <span className="block text-[11px] text-ink-soft" dir="ltr">
                  {selectedSlug}
                </span>
              </span>
            </span>
            <ChevronDown
              className={cn(
                "h-4 w-4 text-ink-soft transition-transform",
                slugPickerOpen && "rotate-180",
              )}
            />
          </button>
          {slugPickerOpen && (
            <div className="absolute z-20 mt-2 w-full bg-white rounded-xl border border-brand-100 shadow-premium overflow-hidden max-h-80 overflow-y-auto">
              {PROGRAM_SLUGS.map((slug) => {
                const p = PROGRAMS[slug];
                const isActive = slug === selectedSlug;
                return (
                  <button
                    key={slug}
                    type="button"
                    onClick={() => {
                      setSelectedSlug(slug);
                      setSlugPickerOpen(false);
                    }}
                    className={cn(
                      "w-full flex items-center gap-3 px-4 py-3 text-start transition",
                      isActive
                        ? "bg-brand-50 text-brand-700"
                        : "hover:bg-cream text-ink",
                    )}
                  >
                    <span
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-white font-bold text-xs flex-shrink-0"
                      style={{
                        background: isActive
                          ? "linear-gradient(135deg, #1E6B5C, #2d8b6e)"
                          : "#94a3b8",
                      }}
                    >
                      {PROGRAM_SLUGS.indexOf(slug) + 1}
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block font-bold text-sm">
                        {locale === "ar" ? p.titleAr : p.titleEn}
                      </span>
                      <span className="block text-[11px] text-ink-soft" dir="ltr">
                        {slug}
                      </span>
                    </span>
                    {isActive && <Check className="h-4 w-4 text-brand-600" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Activities grid */}
      {loading ? (
        <SkeletonList count={3} />
      ) : error ? (
        <div className="bg-white rounded-2xl border border-brand-50 shadow-sm">
          <ErrorState message={error} onRetry={refetch} />
        </div>
      ) : activities.length === 0 ? (
        <div className="bg-white rounded-2xl border border-brand-50 shadow-sm">
          <EmptyState
            icon={Images}
            title={t.programImages.noActivities}
            message=""
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {activities.map((act, idx) => {
            const img = programImages.get(idx);
            const title = locale === "ar" ? act.titleAr : act.titleEn;
            const desc = locale === "ar" ? act.descAr : act.descEn;
            const num = String(idx + 1).padStart(2, "0");
            return (
              <ActivityCard
                key={idx}
                num={num}
                title={title}
                desc={desc}
                imageUrl={img?.imageUrl}
                onUpload={(url) => handleUpload(idx, url)}
                onRemove={() => img && handleRemove(img)}
                t={t}
                locale={locale}
              />
            );
          })}
        </div>
      )}

      {/* Click-away handler for the slug picker */}
      {slugPickerOpen && (
        <div
          className="fixed inset-0 z-10"
          onClick={() => setSlugPickerOpen(false)}
          aria-hidden
        />
      )}

      {/* Premium confirm dialog for image removal */}
      <ConfirmDialog
        open={!!removeTarget}
        onClose={() => !removing && setRemoveTarget(null)}
        onConfirm={confirmRemove}
        loading={removing}
        variant="danger"
        icon="trash"
        title={isAr ? "حذف الصورة" : "Delete Image"}
        description={
          isAr
            ? "هل أنت متأكد من حذف هذه الصورة؟ لا يمكن التراجع عن هذا الإجراء."
            : "Are you sure you want to delete this image? This action cannot be undone."
        }
        confirmLabel={isAr ? "نعم، احذف" : "Yes, delete"}
        cancelLabel={isAr ? "إلغاء" : "Cancel"}
      />
    </div>
  );
}

// ============================================================
// Activity Card — premium card with image preview, overlay,
// upload button (UploadManager), and remove button.
// ============================================================

function ActivityCard({
  num,
  title,
  desc,
  imageUrl,
  onUpload,
  onRemove,
  t,
  locale: _locale,
}: {
  num: string;
  title: string;
  desc: string;
  imageUrl?: string;
  onUpload: (url: string) => void;
  onRemove: () => void;
  t: AdminDictionary;
  locale: AdminLocale;
}) {
  return (
    <div className="group bg-white rounded-2xl border border-brand-50 shadow-sm overflow-hidden hover:shadow-premium transition-all duration-300 flex flex-col">
      {/* Image area */}
      <div className="relative aspect-[4/3] bg-gradient-to-br from-brand-50 to-cream overflow-hidden">
        {imageUrl ? (
          <>
            <Image
              src={imageUrl}
              alt={title}
              fill
              unoptimized
              sizes="(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 33vw"
              className="object-cover transition-transform duration-500 group-hover:scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent pointer-events-none" />
            {/* Number badge */}
            <span className="absolute top-3 ltr:left-3 rtl:right-3 w-9 h-9 rounded-xl bg-white/90 backdrop-blur text-brand-700 font-bold text-xs flex items-center justify-center shadow-md">
              {num}
            </span>
            {/* Remove button */}
            <button
              type="button"
              onClick={onRemove}
              className="absolute top-3 ltr:right-3 rtl:left-3 w-9 h-9 rounded-xl bg-coral-500/90 hover:bg-coral-500 backdrop-blur text-white flex items-center justify-center shadow-md transition-colors"
              title={t.programImages.remove}
            >
              <Trash2 className="h-4 w-4" />
            </button>
            {/* Title overlay */}
            <div className="absolute bottom-0 inset-x-0 p-4">
              <h3 className="font-bold text-white text-sm md:text-base leading-tight drop-shadow-md">
                {title}
              </h3>
            </div>
          </>
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4">
            <span className="absolute top-3 ltr:left-3 rtl:right-3 w-9 h-9 rounded-xl bg-white/90 backdrop-blur text-brand-700 font-bold text-xs flex items-center justify-center shadow-md">
              {num}
            </span>
            <div className="w-14 h-14 rounded-2xl bg-white/70 flex items-center justify-center">
              <ImageOff className="h-7 w-7 text-brand-400" />
            </div>
            <p className="text-xs text-ink-soft text-center font-medium">
              {t.programImages.noImage}
            </p>
          </div>
        )}
      </div>

      {/* Body */}
      <div className="p-4 flex-1 flex flex-col gap-3">
        {!imageUrl && (
          <div>
            <h3 className="font-bold text-ink text-sm mb-1">{title}</h3>
            <p className="text-xs text-ink-soft line-clamp-2 leading-relaxed">
              {desc}
            </p>
          </div>
        )}

        <p className="text-[11px] text-ink-soft/80 leading-relaxed">
          {t.programImages.hint}
        </p>

        {/* Upload control — clean accept list, hint shown by UploadManager */}
        <div className="mt-auto">
          <UploadManager
            category="image"
            accept="image/*"
            maxSize={10 * 1024 * 1024}
            multiple={false}
            onCompleted={(item) => {
              if (item.result) {
                onUpload(item.result);
              }
            }}
            title={
              imageUrl ? t.programImages.replace : t.programImages.upload
            }
          />
        </div>
      </div>
    </div>
  );
}
