"use client";

import { useId, useRef, useState, useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import { useAdminLanguage } from "@/lib/admin/admin-language-provider";
import {
  UploadCloud,
  FileImage,
  FileVideo,
  File as FileIcon,
  X,
  RotateCcw,
  Trash2,
  CheckCircle,
  AlertCircle,
  Loader2,
  HardDrive,
} from "lucide-react";
import {
  useUploadStore,
  type UploadItem,
  type UploadStatus,
  type UploadCategory,
} from "@/lib/admin/upload-store";

// ============================================================
// Format helpers
// ============================================================

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(
    units.length - 1,
    Math.floor(Math.log(bytes) / Math.log(1024))
  );
  const value = bytes / Math.pow(1024, i);
  const decimals = i === 0 ? 0 : value < 10 ? 1 : 0;
  return `${value.toFixed(decimals)} ${units[i]}`;
}

export function formatSpeed(bytesPerSec: number): string {
  if (!bytesPerSec || bytesPerSec <= 0) return "—";
  return `${formatBytes(bytesPerSec)}/s`;
}

export function formatTime(seconds: number): string {
  if (!seconds || seconds <= 0) return "—";
  if (seconds < 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  if (m < 60) return `${m}m ${s}s`;
  const h = Math.floor(m / 60);
  const mm = m % 60;
  return `${h}h ${mm}m`;
}

// ============================================================
// Accepted types formatting
// ------------------------------------------------------------
// Converts a raw `accept` string ("image/jpeg,image/png,image/*,.pdf")
// into a clean, human-friendly list of format labels (JPG, PNG, …).
// Wildcards ("image/*") are reported separately so the UI can show
// a friendly "All image formats" chip instead of a MIME soup.
// ============================================================

interface AcceptSummary {
  /** Friendly format labels, deduplicated & uppercase (e.g. ["JPG","PNG"]) */
  labels: string[];
  /** Wildcard groups detected (e.g. ["image"]) */
  wildcards: string[];
  /** True when any wildcard is present */
  hasWildcard: boolean;
}

const MIME_SUBSTITUTIONS: Record<string, string> = {
  jpeg: "jpg",
  "svg+xml": "svg",
  quicktime: "mov",
  "x-msvideo": "avi",
  "msword": "doc",
  "vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "vnd.ms-excel": "xls",
  "vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "vnd.ms-powerpoint": "ppt",
  "vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
  "plain": "txt",
};

const WILDCARD_LABELS: Record<string, { ar: string; en: string }> = {
  image: { ar: "جميع صيغ الصور", en: "All image formats" },
  video: { ar: "جميع صيغ الفيديو", en: "All video formats" },
  audio: { ar: "جميع صيغ الصوت", en: "All audio formats" },
  application: { ar: "ملفات التطبيقات", en: "Application files" },
  text: { ar: "ملفات نصية", en: "Text files" },
};

export function summarizeAccept(accept: string): AcceptSummary {
  const labels: string[] = [];
  const wildcards: string[] = [];
  const parts = accept
    .split(",")
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);

  for (const part of parts) {
    if (part.startsWith(".")) {
      const label = part.slice(1).toUpperCase();
      if (!labels.includes(label)) labels.push(label);
      continue;
    }
    if (part.includes("/")) {
      const [kind, sub] = part.split("/");
      if (!sub || sub === "*") {
        if (!wildcards.includes(kind)) wildcards.push(kind);
        continue;
      }
      const normalized = MIME_SUBSTITUTIONS[sub] ?? sub;
      const label = normalized.toUpperCase();
      if (!labels.includes(label)) labels.push(label);
    }
  }
  return { labels, wildcards, hasWildcard: wildcards.length > 0 };
}

function wildcardLabel(kind: string, isAr: boolean): string {
  const entry = WILDCARD_LABELS[kind];
  if (!entry) return isAr ? "جميع الملفات" : "All files";
  return isAr ? entry.ar : entry.en;
}

// ============================================================
// Status metadata (bilingual)
// ============================================================

interface StatusMeta {
  label: string;
  badge: string;
  bar: string;
}

const STATUS_CONFIG: Record<AdminLocaleKey, Record<UploadStatus, StatusMeta>> = {
  ar: {
    queued: {
      label: "في الانتظار",
      badge: "bg-gray-100 text-gray-600 dark:bg-white/10 dark:text-gray-300",
      bar: "linear-gradient(90deg, #c6e0d9 0%, #8fc4b6 100%)",
    },
    uploading: {
      label: "جاري الرفع",
      badge: "bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300",
      bar: "linear-gradient(90deg, var(--brand-500) 0%, var(--brand-400) 100%)",
    },
    processing: {
      label: "معالجة",
      badge: "bg-gold-100 text-gold-600 dark:bg-gold-400/15 dark:text-gold-300",
      bar: "linear-gradient(90deg, var(--gold-400) 0%, var(--gold-500) 100%)",
    },
    completed: {
      label: "مكتمل",
      badge: "bg-brand-50 text-brand-600 dark:bg-brand-400/15 dark:text-brand-300",
      bar: "linear-gradient(90deg, var(--brand-500) 0%, var(--brand-400) 100%)",
    },
    failed: {
      label: "فشل",
      badge: "bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300",
      bar: "linear-gradient(90deg, #D45D3E 0%, #b04a30 100%)",
    },
    cancelled: {
      label: "ملغى",
      badge: "bg-gray-100 text-gray-500 dark:bg-white/10 dark:text-gray-400",
      bar: "linear-gradient(90deg, #c6e0d9 0%, #8fc4b6 100%)",
    },
  },
  en: {
    queued: {
      label: "Queued",
      badge: "bg-gray-100 text-gray-600 dark:bg-white/10 dark:text-gray-300",
      bar: "linear-gradient(90deg, #c6e0d9 0%, #8fc4b6 100%)",
    },
    uploading: {
      label: "Uploading",
      badge: "bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300",
      bar: "linear-gradient(90deg, var(--brand-500) 0%, var(--brand-400) 100%)",
    },
    processing: {
      label: "Processing",
      badge: "bg-gold-100 text-gold-600 dark:bg-gold-400/15 dark:text-gold-300",
      bar: "linear-gradient(90deg, var(--gold-400) 0%, var(--gold-500) 100%)",
    },
    completed: {
      label: "Completed",
      badge: "bg-brand-50 text-brand-600 dark:bg-brand-400/15 dark:text-brand-300",
      bar: "linear-gradient(90deg, var(--brand-500) 0%, var(--brand-400) 100%)",
    },
    failed: {
      label: "Failed",
      badge: "bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300",
      bar: "linear-gradient(90deg, #D45D3E 0%, #b04a30 100%)",
    },
    cancelled: {
      label: "Cancelled",
      badge: "bg-gray-100 text-gray-500 dark:bg-white/10 dark:text-gray-400",
      bar: "linear-gradient(90deg, #c6e0d9 0%, #8fc4b6 100%)",
    },
  },
};

type AdminLocaleKey = "ar" | "en";

function FileIconFor({ mimeType }: { mimeType: string }) {
  if (mimeType.startsWith("image/"))
    return <FileImage className="h-5 w-5 text-brand-500" />;
  if (mimeType.startsWith("video/"))
    return <FileVideo className="h-5 w-5 text-gold-400" />;
  return <FileIcon className="h-5 w-5 text-ink-soft" />;
}

// ============================================================
// UploadManager — premium drag & drop upload zone + queue UI
// ============================================================

export interface UploadManagerProps {
  accept?: string;
  maxSize?: number;
  category?: UploadCategory;
  onCompleted?: (item: UploadItem) => void;
  multiple?: boolean;
  title?: string;
}

export function UploadManager({
  accept,
  maxSize,
  category = "file",
  onCompleted,
  multiple = true,
  title,
}: UploadManagerProps) {
  const { locale } = useAdminLanguage();
  const isAr = locale === "ar";
  // Each UploadManager instance gets a unique stable ID so it only shows
  // the upload items that were added THROUGH it — not items from other
  // uploaders on the same page.
  const instanceId = useId();
  // Read the full items array once (stable reference via useShallow so
  // Zustand doesn't loop). Then filter by instanceId in useMemo — the
  // filter result is memoized so it only changes when `items` actually
  // changes, not on every render.
  const allItems = useUploadStore(useShallow((s) => s.items));
  const items = useMemo(
    () =>
      allItems.filter(
        (it) => !it.instanceId || it.instanceId === instanceId
      ),
    [allItems, instanceId]
  );
  const addFiles = useUploadStore((s) => s.addFiles);
  const cancelUpload = useUploadStore((s) => s.cancelUpload);
  const retryUpload = useUploadStore((s) => s.retryUpload);
  const removeItem = useUploadStore((s) => s.removeItem);
  const clearCompleted = useUploadStore((s) => s.clearCompleted);

  const inputRef = useRef<HTMLInputElement>(null);
  // isDragging only set inside drag event handlers — never in an effect
  const [isDragging, setIsDragging] = useState(false);

  const handleFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = multiple
      ? Array.from(fileList)
      : [fileList[0]];
    addFiles(files, { accept, maxSize, category, onCompleted }, instanceId);
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    handleFiles(e.dataTransfer.files);
  };

  const onDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (!isDragging) setIsDragging(true);
  };

  const onDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    const related = e.relatedTarget as Node | null;
    if (related && e.currentTarget.contains(related)) return;
    setIsDragging(false);
  };

  const openPicker = () => inputRef.current?.click();

  const onInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    handleFiles(e.target.files);
    // Allow re-selecting the same file later
    e.target.value = "";
  };

  // ---- Premium accepted-format chips + size hint -----------------
  // Raw MIME strings ("image/jpeg,image/jpg,...") are converted into
  // clean, deduplicated format chips (JPG · PNG · WebP …). When a
  // wildcard is present (image/*) a single friendly chip replaces the
  // entire list — no more technical MIME soup.
  const acceptSummary = accept ? summarizeAccept(accept) : null;
  const formatChips: string[] = [];
  if (acceptSummary) {
    if (acceptSummary.hasWildcard) {
      // Wildcard chip replaces the specific labels (they're redundant)
      for (const w of acceptSummary.wildcards) {
        formatChips.push(wildcardLabel(w, isAr));
      }
    } else {
      formatChips.push(...acceptSummary.labels);
    }
  } else if (category === "image") {
    formatChips.push(wildcardLabel("image", isAr));
  } else if (category === "video") {
    formatChips.push(wildcardLabel("video", isAr));
  }

  // Size hint: prefer the explicit maxSize, else category defaults.
  const effectiveMax =
    maxSize ??
    (category === "image" || category === "file" ? 5 * 1024 * 1024 : undefined);

  const hasClearable = items.some(
    (it) => it.status === "completed" || it.status === "cancelled"
  );

  return (
    <div className="space-y-3">
      {(title || hasClearable) && (
        <div className="flex items-center justify-between gap-3">
          {title && (
            <h3 className="text-sm font-bold text-ink font-display">
              {title}
            </h3>
          )}
          {hasClearable && (
            <button
              type="button"
              onClick={clearCompleted}
              className="text-xs font-medium text-ink-soft hover:text-coral-500 transition-colors"
            >
              {isAr ? "مسح المكتملة" : "Clear completed"}
            </button>
          )}
        </div>
      )}

      {/* Drop zone */}
      <div
        role="button"
        tabIndex={0}
        onClick={openPicker}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            openPicker();
          }
        }}
        onDrop={onDrop}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        className={`relative w-full rounded-2xl border-2 border-dashed p-8 text-center cursor-pointer transition-all duration-300 outline-none
          ${
            isDragging
              ? "border-brand-400 bg-brand-50/60 scale-[1.01] shadow-premium"
              : "border-brand-100 bg-cream/40 hover:border-brand-300 hover:bg-brand-50/30 focus-visible:border-brand-400"
          }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          multiple={multiple}
          onChange={onInputChange}
          className="hidden"
        />
        <div className="flex flex-col items-center gap-2.5 pointer-events-none">
          <div
            className={`w-14 h-14 rounded-2xl flex items-center justify-center transition-all duration-300
              ${
                isDragging
                  ? "bg-brand-500 text-white scale-110 shadow-lg"
                  : "bg-brand-50 text-brand-500"
              }`}
          >
            <UploadCloud className="h-7 w-7" />
          </div>
          <p className="text-sm font-bold text-ink">
            {isAr ? "اسحب الملفات هنا أو" : "Drag files here or"}{" "}
            <span className="text-brand-500 underline decoration-dotted underline-offset-2">
              {isAr ? "تصفح" : "browse"}
            </span>
          </p>

          {/* Format chips + max size — premium presentation */}
          {(formatChips.length > 0 || effectiveMax) && (
            <div className="flex flex-wrap items-center justify-center gap-1.5 max-w-md">
              {formatChips.map((chip) => (
                <span
                  key={chip}
                  className="px-2.5 py-1 rounded-full bg-white/80 border border-brand-100 text-[10px] font-bold text-brand-600 tracking-wide"
                >
                  {chip}
                </span>
              ))}
              {effectiveMax && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-gold-50 border border-gold-200/60 text-[10px] font-bold text-gold-600">
                  <HardDrive className="h-3 w-3" />
                  {isAr ? "حتى" : "Max"} {formatBytes(effectiveMax)}
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Queue list */}
      {items.length > 0 && (
        <div className="space-y-2">
          {items.map((item) => (
            <UploadRow
              key={item.id}
              item={item}
              locale={locale}
              onCancel={cancelUpload}
              onRetry={retryUpload}
              onRemove={removeItem}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ============================================================
// UploadRow — single queue item
// ============================================================

function UploadRow({
  item,
  locale,
  onCancel,
  onRetry,
  onRemove,
}: {
  item: UploadItem;
  locale: AdminLocaleKey;
  onCancel: (id: string) => void;
  onRetry: (id: string) => void;
  onRemove: (id: string) => void;
}) {
  const isAr = locale === "ar";
  const meta = STATUS_CONFIG[locale][item.status];
  const showProgress =
    item.status === "uploading" ||
    item.status === "processing" ||
    item.status === "queued";

  return (
    <div className="group bg-white rounded-xl border border-brand-50 p-3 shadow-sm transition-all duration-200 hover:shadow-md hover:border-brand-100">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-lg bg-cream flex items-center justify-center flex-shrink-0 border border-brand-50">
          <FileIconFor mimeType={item.mimeType} />
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-0.5">
            <p className="text-sm font-bold text-ink truncate" title={item.filename}>
              {item.filename}
            </p>
            <span
              className={`inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full font-bold whitespace-nowrap ${meta.badge}`}
            >
              {(item.status === "uploading" ||
                item.status === "processing") && (
                <Loader2 className="h-3 w-3 animate-spin" />
              )}
              {item.status === "completed" && (
                <CheckCircle className="h-3 w-3" />
              )}
              {item.status === "failed" && (
                <AlertCircle className="h-3 w-3" />
              )}
              {meta.label}
            </span>
          </div>

          <div className="flex items-center gap-2 text-xs text-ink-soft flex-wrap">
            <span className="font-medium" dir="ltr">
              {formatBytes(item.size)}
            </span>
            {item.status === "uploading" && item.speed > 0 && (
              <>
                <span className="opacity-40">•</span>
                <span dir="ltr">{formatSpeed(item.speed)}</span>
                <span className="opacity-40">•</span>
                <span>
                  {formatTime(item.eta)} {isAr ? "متبقي" : "left"}
                </span>
              </>
            )}
            {item.status === "processing" && (
              <>
                <span className="opacity-40">•</span>
                <span className="text-gold-600">
                  {isAr ? "جاري المعالجة..." : "Processing…"}
                </span>
              </>
            )}
            {item.status === "failed" && item.error && (
              <>
                <span className="opacity-40">•</span>
                <span className="text-coral-500 truncate max-w-[180px]">
                  {item.error}
                </span>
              </>
            )}
            {item.status === "completed" && item.result && (
              <>
                <span className="opacity-40">•</span>
                <span className="text-brand-500 truncate max-w-[180px]" dir="ltr">
                  {item.result}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Action buttons */}
        <div className="flex items-center gap-1 flex-shrink-0">
          {item.status === "uploading" && (
            <button
              type="button"
              onClick={() => onCancel(item.id)}
              title={isAr ? "إلغاء" : "Cancel"}
              className="w-8 h-8 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-600 flex items-center justify-center transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          )}
          {item.status === "failed" && (
            <button
              type="button"
              onClick={() => onRetry(item.id)}
              title={isAr ? "إعادة المحاولة" : "Retry"}
              className="w-8 h-8 rounded-lg bg-brand-50 hover:bg-brand-100 text-brand-600 flex items-center justify-center transition-colors"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          )}
          {(item.status === "completed" ||
            item.status === "cancelled" ||
            item.status === "failed") && (
            <button
              type="button"
              onClick={() => onRemove(item.id)}
              title={isAr ? "إزالة" : "Remove"}
              className="w-8 h-8 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 flex items-center justify-center transition-colors"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Progress bar */}
      {showProgress && (
        <div className="mt-2.5">
          <div className="flex items-center justify-between text-[10px] text-ink-soft mb-1">
            <span className="font-bold" dir="ltr">
              {item.progress}%
            </span>
            <span>
              {item.status === "queued"
                ? isAr
                  ? "بانتظار البدء"
                  : "Waiting to start"
                : item.status === "processing"
                  ? isAr
                    ? "جاري المعالجة"
                    : "Processing"
                  : isAr
                    ? "جاري الرفع"
                    : "Uploading"}
            </span>
          </div>
          <div className="h-1.5 bg-cream-dark rounded-full overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-200 ease-out"
              style={{
                width: `${item.progress}%`,
                background: meta.bar,
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}

export default UploadManager;
