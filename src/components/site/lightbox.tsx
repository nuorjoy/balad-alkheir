"use client";

import { useEffect, useState } from "react";
import {
  X,
  ShieldCheck,
  MapPin,
  CalendarDays,
  Images,
  Film,
} from "lucide-react";
import { useLanguage } from "@/components/providers/language-provider";
import { useUIStore } from "@/lib/store/ui-store";
import { isFilenameLike } from "@/components/site/media-gallery";
import { cn } from "@/lib/utils";

// ============================================================
// Premium Protected Lightbox — عارض الوسائط المحمي
// ------------------------------------------------------------
// • Professional double-frame (gold + brand gradient border)
// • Organization watermark (tiled diagonal + corner badge)
// • Download disabled everywhere (no download button, context
//   menu blocked, drag blocked, video native download removed,
//   Ctrl+S / Ctrl+P intercepted while the viewer is open)
// • Full metadata display: category, title, location, date and
//   the item's description in a frosted-glass panel.
// ============================================================

export function Lightbox() {
  const { locale, dir } = useLanguage();
  const { lightboxItem, closeLightbox } = useUIStore();
  const isOpen = lightboxItem !== null;
  const [showControls, setShowControls] = useState(true);

  const isRtl = dir === "rtl";

  // Organization identity (watermark + protection notice)
  const orgName =
    locale === "ar"
      ? "بلد الخير للسلام والتنمية"
      : "Balad Alkheir for Peace & Development";

  // Lock scroll + Escape to close + block save/print shortcuts
  useEffect(() => {
    if (!isOpen) return;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeLightbox();
      // Copyright protection — block Save / Print while viewing
      if (
        (e.ctrlKey || e.metaKey) &&
        ["s", "p"].includes(e.key.toLowerCase())
      ) {
        e.preventDefault();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKey);
    };
  }, [isOpen, closeLightbox]);

  // Auto-hide controls after 3s of no mouse movement
  useEffect(() => {
    if (!isOpen) return;
    let timer: ReturnType<typeof setTimeout>;
    const resetTimer = () => {
      setShowControls(true);
      clearTimeout(timer);
      timer = setTimeout(() => setShowControls(false), 3000);
    };
    window.addEventListener("mousemove", resetTimer);
    window.addEventListener("touchstart", resetTimer);
    resetTimer();
    return () => {
      clearTimeout(timer);
      window.removeEventListener("mousemove", resetTimer);
      window.removeEventListener("touchstart", resetTimer);
    };
  }, [isOpen]);

  if (!lightboxItem) return null;

  // Display the REAL localized title from the API item (Arabic primary,
  // English fallback — or vice-versa). Filename-derived "titles" are
  // suppressed (premium presentation — never expose uploaded file names).
  const rawTitle =
    locale === "ar"
      ? lightboxItem.title || lightboxItem.titleEn || ""
      : lightboxItem.titleEn || lightboxItem.title || "";
  const title = isFilenameLike(rawTitle) ? "" : rawTitle;

  // Localized description (same fallback strategy as the title).
  const rawDescription =
    locale === "ar"
      ? lightboxItem.description || lightboxItem.descriptionEn || ""
      : lightboxItem.descriptionEn || lightboxItem.description || "";
  const description = isFilenameLike(rawDescription) ? "" : rawDescription;

  // Localized location
  const location =
    locale === "ar"
      ? lightboxItem.location || lightboxItem.locationEn || null
      : lightboxItem.locationEn || lightboxItem.location || null;

  const isVideo = lightboxItem.type === "video";
  const dateText = lightboxItem.date
    ? new Date(lightboxItem.date).toLocaleDateString(
        locale === "ar" ? "ar-EG" : "en-US",
        { year: "numeric", month: "long", day: "numeric" }
      )
    : null;

  return (
    <div
      className={cn("lightbox", isOpen && "active")}
      role="dialog"
      aria-modal="true"
      aria-label={title || (locale === "ar" ? "عرض الوسيط" : "Media viewer")}
      onContextMenu={(e) => e.preventDefault()}
      onClick={(e) => {
        if (e.target === e.currentTarget) closeLightbox();
      }}
    >
      {/* Copyright badge — top opposite corner */}
      <div
        className={cn(
          "fixed top-5 z-[210] hidden sm:flex items-center gap-2 rounded-full",
          "bg-white/10 hover:bg-white/15 backdrop-blur-md border border-white/15 px-4 py-2",
          "transition-all duration-300 select-none pointer-events-none",
          showControls ? "opacity-100" : "opacity-0",
          isRtl ? "right-4" : "left-4"
        )}
        dir={isRtl ? "rtl" : "ltr"}
      >
        <ShieldCheck className="h-4 w-4 text-gold-300" />
        <span className="text-[11px] font-bold text-white/85">
          {locale === "ar" ? "وسائط محمية بحقوق المنظمة" : "Protected Media ©"}
        </span>
      </div>

      <div className="lightbox-content">
        {/* ============ Premium framed media ============ */}
        <div
          className={cn(
            "relative rounded-[26px] p-[3px] max-w-full",
            "bg-gradient-to-br from-gold-400/90 via-brand-300/50 to-brand-700/90",
            "shadow-[0_35px_90px_-20px_rgba(0,0,0,0.85)]",
            "transition-transform duration-500",
            isOpen ? "scale-100" : "scale-95"
          )}
        >
          {/* Premium close button — anchored to the media frame itself so
              it always sits right next to the content (never far away at a
              screen corner). Turns distinctively red on hover. */}
          <button
            onClick={closeLightbox}
            aria-label={locale === "ar" ? "إغلاق" : "Close"}
            type="button"
            className={cn(
              "absolute -top-3 z-20 w-11 h-11 flex items-center justify-center rounded-full transition-all duration-300",
              "bg-brand-900/80 hover:bg-coral-500 backdrop-blur-md text-white",
              "border border-white/25 hover:border-coral-400 shadow-[0_8px_24px_rgba(0,0,0,0.5)] hover:scale-110 hover:shadow-[0_10px_28px_rgba(212,93,62,0.55)]",
              "group/close",
              showControls ? "opacity-100" : "opacity-0 pointer-events-none",
              isRtl ? "-left-3" : "-right-3"
            )}
          >
            <X className="h-5 w-5 transition-transform duration-300 group-hover/close:rotate-90" strokeWidth={2.5} />
          </button>

          <div
            className="relative rounded-[23px] overflow-hidden bg-[#061a16] ring-1 ring-white/10"
            onContextMenu={(e) => e.preventDefault()}
            onDragStart={(e) => e.preventDefault()}
          >
            {isVideo ? (
              <video
                controls
                autoPlay
                src={lightboxItem.src}
                controlsList="nodownload noplaybackrate noremoteplayback"
                disablePictureInPicture
                onContextMenu={(e) => e.preventDefault()}
                className="max-w-[88vw] sm:max-w-[80vw] max-h-[68vh] object-contain select-none block"
              >
                <track kind="captions" />
              </video>
            ) : (
              <img
                src={lightboxItem.src}
                alt={title || orgName}
                draggable={false}
                decoding="async"
                onContextMenu={(e) => e.preventDefault()}
                className="max-w-[88vw] sm:max-w-[80vw] max-h-[68vh] w-auto object-contain select-none block pointer-events-none"
                style={{ WebkitUserDrag: "none" } as React.CSSProperties}
              />
            )}

            {/* ---------- Organization watermark (tiled, diagonal) ---------- */}
            <div
              aria-hidden
              className={cn(
                "pointer-events-none absolute inset-0 overflow-hidden select-none",
                isVideo && "mix-blend-soft-light"
              )}
            >
              <div className="absolute -inset-[30%] flex flex-wrap content-center justify-center gap-x-12 gap-y-10 -rotate-[24deg]">
                {Array.from({ length: 12 }).map((_, i) => (
                  <span
                    key={i}
                    className="whitespace-nowrap font-display text-sm sm:text-base font-bold text-white/[0.14] tracking-wide"
                    style={{ textShadow: "0 1px 3px rgba(0,0,0,0.25)" }}
                  >
                    {orgName} ©
                  </span>
                ))}
              </div>
            </div>

            {/* ---------- Corner brand badge ---------- */}
            <div
              className={cn(
                "pointer-events-none absolute bottom-3 z-10 flex items-center gap-2",
                "rounded-full bg-black/50 backdrop-blur-md border border-white/15",
                "px-3 py-1.5 shadow-lg select-none",
                isRtl ? "right-3" : "left-3"
              )}
              dir={isRtl ? "rtl" : "ltr"}
            >
              <img
                src="/logo.jpeg"
                alt=""
                draggable={false}
                decoding="async"
                className="h-6 w-6 rounded-full bg-white/95 object-cover p-[1.5px]"
              />
              <span className="text-[10px] sm:text-xs font-bold text-white/90 tracking-wide">
                © {orgName}
              </span>
            </div>
          </div>
        </div>

        {/* ============ Frosted-glass info panel ============ */}
        {(title || description || location || dateText) && (
          <div
            className={cn(
              "w-full max-w-3xl rounded-2xl px-5 py-4 sm:px-6 sm:py-5",
              "bg-white/[0.07] backdrop-blur-xl border border-white/12",
              "shadow-[0_18px_45px_-15px_rgba(0,0,0,0.6)]",
              "transition-all duration-300",
              showControls
                ? "opacity-100 translate-y-0"
                : "opacity-0 translate-y-3 pointer-events-none"
            )}
            dir={isRtl ? "rtl" : "ltr"}
          >
            {/* Type + title row */}
            <div className="flex flex-col items-center gap-2 text-center">
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] sm:text-xs font-bold",
                  isVideo
                    ? "bg-coral-500/25 text-coral-200 border border-coral-400/30"
                    : "bg-brand-400/25 text-emerald-100 border border-brand-300/30"
                )}
              >
                {isVideo ? (
                  <Film className="h-3 w-3" />
                ) : (
                  <Images className="h-3 w-3" />
                )}
                {isVideo
                  ? locale === "ar"
                    ? "فيديو"
                    : "Video"
                  : locale === "ar"
                    ? "صورة"
                    : "Photo"}
              </span>

              {title && (
                <h3 className="font-display font-bold text-lg sm:text-2xl text-white leading-snug">
                  {title}
                </h3>
              )}

              {/* Meta row */}
              {(location || dateText) && (
                <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-white/70">
                  {location && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5 text-gold-300" />
                      {location}
                    </span>
                  )}
                  {dateText && (
                    <span className="inline-flex items-center gap-1">
                      <CalendarDays className="h-3.5 w-3.5 text-gold-300" />
                      {dateText}
                    </span>
                  )}
                </div>
              )}

              {/* Description — the curated text from the media center */}
              {description && (
                <p className="text-sm sm:text-[15px] leading-relaxed text-white/80 max-w-2xl max-h-28 sm:max-h-32 overflow-y-auto lightbox-scroll pt-1 px-2">
                  {description}
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Click hint when controls hidden */}
      <div
        className={cn(
          "fixed bottom-4 left-1/2 -translate-x-1/2 text-white/40 text-xs transition-opacity duration-300 select-none",
          showControls ? "opacity-0" : "opacity-100"
        )}
      >
        {isRtl ? "اضغط في أي مكان للإغلاق" : "Click anywhere to close"}
      </div>
    </div>
  );
}
